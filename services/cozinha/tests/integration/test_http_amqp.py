"""HTTP/AMQP reais. Exige PostgreSQL e RabbitMQ exclusivos e descartáveis."""

import json
import logging
import os
import socket
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from threading import Thread
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

import jwt
import pika
import psycopg
import uvicorn
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.config import Configuracao
from app.infrastructure.mensageria import (
    BINDINGS, EXCHANGE, Publicador, conectar, declarar_topologia,
)
from app.infrastructure.repositorio import RepositorioPreparo
from app.main import criar_app
from tests.cenarios import evento_inicial

DSN = os.environ.get("COZINHA_TEST_DATABASE_URL")
AMQP = os.environ.get("COZINHA_TEST_AMQP_URL")
JWT_TESTE = "jwt-ficticio-exclusivo-teste-p2-32-bytes"
INTERNO_TESTE = "interno-ficticio-exclusivo-teste-p2-32-bytes"
logging.getLogger("pika").setLevel(logging.CRITICAL)


def esperar(condicao, timeout=12):
    limite = time.monotonic() + timeout
    while time.monotonic() < limite:
        resultado = condicao()
        if resultado:
            return resultado
        time.sleep(0.05)
    raise AssertionError("Condição não atendida dentro do limite.")


@contextmanager
def servidor(config):
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    sock.listen(128)
    porta = sock.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(criar_app(config), log_level="critical", access_log=False))
    thread = Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    try:
        esperar(lambda: server.started)
        yield f"http://127.0.0.1:{porta}"
    finally:
        server.should_exit = True
        thread.join(timeout=20)
        sock.close()
        if thread.is_alive():
            raise AssertionError("Servidor não encerrou seus trabalhadores.")


@unittest.skipUnless(DSN and AMQP, "Defina DSN PostgreSQL e COZINHA_TEST_AMQP_URL descartáveis.")
class HttpAmqpTests(unittest.TestCase):
    def setUp(self):
        self.schema = "teste_p2_" + uuid4().hex
        with psycopg.connect(DSN) as conn:
            conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        self.addCleanup(self.limpar_schema)
        self.dsn = make_conninfo(DSN, options=f"-c search_path={self.schema}")
        self.repo = RepositorioPreparo(self.dsn)
        self.repo.migrar()
        with conectar(AMQP) as conn:
            channel = conn.channel()
            declarar_topologia(channel)
            for fila in BINDINGS:
                channel.queue_purge(fila)
        self.config = Configuracao(self.dsn, AMQP, JWT_TESTE, INTERNO_TESTE)
        self.token = self.jwt()

    def limpar_schema(self):
        with psycopg.connect(DSN) as conn:
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(self.schema)))

    @staticmethod
    def jwt(**mudancas):
        claims = {"sub": str(uuid4()), "role": "cozinha", "exp": int(time.time()) + 600}
        claims.update(mudancas)
        return jwt.encode(claims, JWT_TESTE, algorithm="HS256")

    def http(self, base, path, method="GET", token=None, data=None, headers=None):
        cabecalhos = {"Authorization": f"Bearer {self.token if token is None else token}"}
        cabecalhos.update(headers or {})
        request = Request(base + path, method=method, data=data, headers=cabecalhos)
        try:
            response = urlopen(request, timeout=15)
        except HTTPError as erro:
            response = erro
        with response:
            return response.status, json.loads(response.read())

    def enviar(self, evento=None, body=None):
        with conectar(AMQP) as conn:
            channel = conn.channel()
            declarar_topologia(channel)
            channel.confirm_delivery()
            channel.basic_publish(
                EXCHANGE, "pedido.criado", body or evento.model_dump_json().encode(),
                properties=pika.BasicProperties(delivery_mode=2, content_type="application/json"),
                mandatory=True,
            )

    @staticmethod
    def mensagens(fila):
        with conectar(AMQP) as conn:
            channel = conn.channel()
            resultado = []
            while True:
                metodo, _, body = channel.basic_get(fila, auto_ack=False)
                if metodo is None:
                    return resultado
                resultado.append(json.loads(body))
                channel.basic_ack(metodo.delivery_tag)

    def test_jwt_perfis_e_erros_http(self):
        with servidor(self.config) as base:
            self.assertEqual(self.http(base, "/health", token="")[0], 200)
            self.assertEqual(self.http(base, "/ready", token="")[0], 200)
            self.assertEqual(self.http(base, "/api/cozinha/lotes", token="")[0], 401)
            for role in ("garcom", "gerente"):
                self.assertEqual(self.http(base, "/api/cozinha/lotes", token=self.jwt(role=role))[0], 403)
            invalidos = [self.jwt(exp=1), self.jwt(exp=True), self.jwt(role="admin"),
                         self.jwt(sub="invalido"), self.jwt(sub=None), self.jwt(exp="9999999999"),
                         jwt.encode({"sub": str(uuid4()), "role": "cozinha"}, JWT_TESTE),
                         jwt.encode({"sub": str(uuid4()), "role": "cozinha", "exp": int(time.time()) + 600},
                                    JWT_TESTE, algorithm="HS384"),
                         jwt.encode({"sub": str(uuid4()), "role": "cozinha", "exp": int(time.time()) + 600},
                                    "outro-segredo-ficticio-exclusivo-testes-32"),
                         "nao-um-jwt"]
            for token in invalidos:
                self.assertEqual(self.http(base, "/api/cozinha/lotes", token=token)[0], 401)
            status, fila = self.http(base, "/api/cozinha/lotes")
            self.assertEqual((status, fila), (200, []))
            status, erro = self.http(base, "/api/cozinha/lotes/invalido/iniciar", "POST")
            self.assertEqual((status, erro["error"]["code"]), (400, "VALIDATION_ERROR"))
            self.assertEqual(self.http(base, "/api/cozinha/lotes", "POST")[0], 405)
            self.assertEqual(self.http(base, "/api/inexistente")[0], 404)

    def test_fluxo_amqp_http_duplicata_e_dois_consumidores(self):
        evento = evento_inicial()
        with servidor(self.config) as base:
            self.enviar(evento)
            esperar(lambda: len(self.repo.listar()) == 1)
            path = f"/api/cozinha/lotes/{evento.loteId}"
            self.assertEqual(self.http(base, path + "/finalizar", "POST")[0], 409)
            self.assertEqual(self.http(base, path + "/iniciar", "POST", data=b'{')[0], 400)
            status, iniciado = self.http(base, path + "/iniciar", "POST")
            self.assertEqual((status, iniciado["status"], iniciado["versao"]), (200, "em_preparacao", 1))
            self.enviar(evento)
            self.assertEqual(self.http(base, path + "/finalizar", "POST")[0], 200)
            self.assertEqual(self.http(base, path + "/finalizar", "POST")[1]["versao"], 2)
            self.assertEqual(self.http(base, path + "/iniciar", "POST")[1]["versao"], 2)
            pedidos = self.mensagens("pedidos.status")
            notificacoes = self.mensagens("notificacoes.prontos")
            self.assertEqual([e["tipo"] for e in pedidos], ["pedido.em_preparacao", "pedido.pronto"])
            self.assertEqual([e["eventId"] for e in notificacoes], [pedidos[1]["eventId"]])
            self.assertEqual(self.repo.pendentes(), [])
            self.assertEqual(len(self.repo.listar()), 1)
            self.assertEqual(self.repo.listar()[0].status, "pronto")

    def test_retirada_interna_autenticada_e_cancelamento(self):
        evento = evento_inicial()
        self.repo.receber(evento)
        with servidor(self.config) as base:
            item_id = evento.itens[0].id
            path = f"/interno/lotes/{evento.loteId}/itens/{item_id}"
            self.assertEqual(self.http(base, path, "DELETE")[0], 401)
            headers = {"X-Internal-Service-Token": INTERNO_TESTE}
            status, retirado = self.http(base, path, "DELETE", headers=headers)
            self.assertEqual((status, retirado["versao"]), (200, 1))
            self.assertEqual(self.http(base, path, "DELETE", headers=headers)[1]["versao"], 1)
            outro_path = f"/interno/lotes/{evento.loteId}/itens/{evento.itens[1].id}"
            cancelado = self.http(base, outro_path, "DELETE", headers=headers)[1]
            self.assertEqual(cancelado["status"], "cancelado")
            self.assertEqual(self.http(base, "/api/cozinha/lotes")[1], [])
            self.assertEqual(self.http(base, f"/api/cozinha/lotes/{evento.loteId}/iniciar", "POST")[0], 409)
            desconhecido = f"/interno/lotes/{uuid4()}/itens/{uuid4()}"
            self.assertEqual(self.http(base, desconhecido, "DELETE", headers=headers)[0], 409)

    def test_indisponibilidade_commit_503_e_retry_no_reinicio(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            porta_fechada = sock.getsockname()[1]
        indisponivel = Configuracao(self.dsn, f"amqp://teste:teste@127.0.0.1:{porta_fechada}/%2F",
                                   JWT_TESTE, INTERNO_TESTE)
        evento = evento_inicial()
        self.repo.receber(evento)
        with servidor(indisponivel) as base:
            path = f"/api/cozinha/lotes/{evento.loteId}/iniciar"
            status, erro = self.http(base, path, "POST")
            self.assertEqual((status, erro["error"]["code"]), (503, "DEPENDENCY_UNAVAILABLE"))
            self.assertIn("gravada", erro["error"]["message"])
            pendente = self.repo.pendentes()[0]
            self.assertEqual(self.http(base, path, "POST")[0], 503)
            self.assertEqual(self.repo.pendentes(), [pendente])
            self.assertEqual(self.http(base, "/ready")[0], 200)
            self.assertEqual(self.http(base, "/api/cozinha/lotes")[1][0]["versao"], 1)
        with servidor(self.config):
            esperar(lambda: not self.repo.pendentes())
        recebido = self.mensagens("pedidos.status")
        self.assertEqual([e["eventId"] for e in recebido], [str(pendente.eventId)])

    def test_mensagem_invalida_nao_trava_consumidor(self):
        with servidor(self.config):
            self.enviar(body=b'{"nao":"um evento"}')
            self.enviar(body=b'nao-json')
            evento = evento_inicial()
            self.enviar(evento)
            esperar(lambda: len(self.repo.listar()) == 1)
            self.assertEqual(self.repo.listar()[0].loteId, evento.loteId)
            with conectar(AMQP) as conn:
                self.assertEqual(conn.channel().queue_declare("cozinha.pedidos", passive=True).method.message_count, 0)

    def test_confirm_sem_rota_mantem_evento_e_publicacao_concorrente_serializa(self):
        evento = evento_inicial()
        self.repo.receber(evento)
        self.repo.alterar(evento.loteId, "iniciar")
        pendente = self.repo.pendentes()[0]
        publicador = Publicador(self.repo, AMQP)

        def remover_rota(channel):
            declarar_topologia(channel)
            channel.queue_unbind(queue="pedidos.status", exchange=EXCHANGE, routing_key="pedido.em_preparacao")

        with patch("app.infrastructure.mensageria.declarar_topologia", side_effect=remover_rota):
            self.assertFalse(publicador.publicar_lote(evento.loteId))
        self.assertEqual(self.repo.pendentes(), [pendente])
        with ThreadPoolExecutor(max_workers=2) as executor:
            self.assertEqual(list(executor.map(publicador.publicar_lote, [evento.loteId] * 2)), [True, True])
        self.assertEqual(self.repo.pendentes(), [])
        self.assertEqual(len(self.mensagens("pedidos.status")), 1)


if __name__ == "__main__":
    unittest.main()
