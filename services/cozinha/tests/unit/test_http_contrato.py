"""ASGI em memória: valida a fronteira HTTP sem portas, banco ou broker."""

import json
import time
import unittest
from unittest.mock import patch
from uuid import UUID

import jwt

from app.config import Configuracao
from app.domain.preparo import alterar
from app.main import criar_app
from tests.cenarios import evento_inicial


class HttpContratoTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.config = Configuracao("postgresql://ficticio", "amqp://ficticio",
                                   "jwt-ficticio-exclusivo-testes-32-bytes",
                                   "interno-ficticio-exclusivo-testes-32-bytes")
        self.inicial = evento_inicial(loteId=UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"))
        self.repo_patch = patch("app.main.RepositorioPreparo")
        self.publicador_patch = patch("app.main.Publicador")
        self.repo = self.repo_patch.start().return_value
        self.publicador = self.publicador_patch.start().return_value
        self.addCleanup(self.repo_patch.stop)
        self.addCleanup(self.publicador_patch.stop)
        self.repo.alterar.return_value = alterar(self.inicial.snapshot(), "iniciar")[0]
        self.publicador.publicar_lote.return_value = True
        self.app = criar_app(self.config)

    async def requisitar(self, path, method="POST", sub=None, interno=False, body=b""):
        token = jwt.encode({"sub": str(self.inicial.garcomId) if sub is None else sub,
                            "role": "cozinha", "exp": int(time.time()) + 600},
                           self.config.jwt_secret, algorithm="HS256")
        headers = [(b"authorization", ("Bearer " + token).encode())]
        if interno:
            headers.append((b"x-internal-service-token", self.config.internal_service_token.encode()))
        scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
                 "method": method, "scheme": "http", "path": path, "raw_path": path.encode(),
                 "query_string": b"", "headers": headers, "server": ("test", 80), "client": ("test", 1)}
        mensagens = []

        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}

        async def send(message):
            mensagens.append(message)

        # Sem lifespan: os trabalhadores não iniciam, mas roteamento/dependências são reais.
        await self.app(scope, receive, send)
        status = next(message["status"] for message in mensagens if message["type"] == "http.response.start")
        resposta = b"".join(message.get("body", b"") for message in mensagens if message["type"] == "http.response.body")
        return status, json.loads(resposta)

    async def test_uuid_nao_canonico_retorna_400_sem_mutar(self):
        for valor in (str(self.inicial.loteId).upper(), self.inicial.loteId.hex,
                      "{" + str(self.inicial.loteId) + "}"):
            with self.subTest(valor=valor):
                status, erro = await self.requisitar(f"/api/cozinha/lotes/{valor}/iniciar")
                self.assertEqual((status, erro["error"]["code"]), (400, "VALIDATION_ERROR"))
        for lote_id, item_id in ((self.inicial.loteId.hex, str(self.inicial.itens[0].id)),
                                 (str(self.inicial.loteId), self.inicial.itens[0].id.hex)):
            status, erro = await self.requisitar(f"/interno/lotes/{lote_id}/itens/{item_id}", "DELETE", interno=True)
            self.assertEqual((status, erro["error"]["code"]), (400, "VALIDATION_ERROR"))
        self.repo.alterar.assert_not_called()
        self.publicador.publicar_lote.assert_not_called()

    async def test_uuid_canonico_preserva_operacao_normal(self):
        status, snapshot = await self.requisitar(f"/api/cozinha/lotes/{self.inicial.loteId}/iniciar")
        self.assertEqual((status, snapshot["status"], snapshot["versao"]), (200, "em_preparacao", 1))
        self.repo.alterar.assert_called_once_with(self.inicial.loteId, "iniciar", None)

    async def test_claim_sub_invalido_retorna_401_sem_mutar(self):
        for sub in ([], {}, 123, True, "invalido"):
            with self.subTest(sub=sub):
                status, erro = await self.requisitar(f"/api/cozinha/lotes/{self.inicial.loteId}/iniciar", sub=sub)
                self.assertEqual((status, erro["error"]["code"]), (401, "UNAUTHORIZED"))
        self.repo.alterar.assert_not_called()

    async def test_corpo_indevido_e_metodo_invalido(self):
        status, erro = await self.requisitar(f"/api/cozinha/lotes/{self.inicial.loteId}/iniciar", body=b"{")
        self.assertEqual((status, erro["error"]["code"]), (400, "VALIDATION_ERROR"))
        status, erro = await self.requisitar("/api/cozinha/lotes")
        self.assertEqual((status, erro["error"]["code"]), (405, "METHOD_NOT_ALLOWED"))
        self.repo.alterar.assert_not_called()
