import json
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from uuid import UUID, uuid4

from app.domain.errors import ErroDependenciaIndisponivel, ErroNaoEncontrado, ErroValidacao
from app.infrastructure.messaging.consumer import (
    FILA_STATUS,
    ConsumidorStatus,
    processar_mensagem_status,
    validar_envelope_status,
)

LOTE_ID = UUID("33333333-3333-4333-8333-333333333333")
PEDIDO_ID = UUID("11111111-1111-4111-8111-111111111111")
GARCOM_ID = UUID("22222222-2222-4222-8222-222222222222")
ITEM_ID = UUID("44444444-4444-4444-8444-444444444444")


def _envelope_bytes(**overrides) -> bytes:
    dados = {
        "eventId": str(uuid4()),
        "tipo": "pedido.pronto",
        "ocorridoEm": "2026-12-01T15:05:00Z",
        "pedidoId": str(PEDIDO_ID),
        "loteId": str(LOTE_ID),
        "mesaNumero": 1,
        "garcomId": str(GARCOM_ID),
        "versao": 2,
        "status": "pronto",
        "criadoEm": "2026-12-01T15:00:00Z",
        "itens": [
            {"id": str(ITEM_ID), "nomeProduto": "Suco", "quantidade": 2, "removido": False}
        ],
    }
    dados.update(overrides)
    return json.dumps(dados).encode("utf-8")


class FakeRepoConsumidor:
    def __init__(self, retorno=True, erro=None) -> None:
        self.retorno = retorno
        self.erro = erro
        self.chamadas = []

    def aplicar_snapshot_cozinha(self, lote_id: UUID, snapshot: dict[str, object]) -> bool:
        self.chamadas.append((lote_id, snapshot))
        if self.erro is not None:
            raise self.erro
        return self.retorno


class FakeChannelConsumidor:
    def __init__(self, entregas) -> None:
        self.entregas = entregas
        self.acks = []
        self.rejeicoes = []
        self.qos = None
        self.cancelado = False

    def exchange_declare(self, **_kwargs):
        pass

    def queue_declare(self, **_kwargs):
        pass

    def queue_bind(self, **_kwargs):
        pass

    def basic_qos(self, prefetch_count: int):
        self.qos = prefetch_count

    def consume(self, queue: str, inactivity_timeout: float, auto_ack: bool):
        assert queue == FILA_STATUS and auto_ack is False
        for metodo, props, body in self.entregas:
            yield metodo, props, body

    def basic_ack(self, delivery_tag: int):
        self.acks.append(delivery_tag)

    def basic_reject(self, delivery_tag: int, requeue: bool):
        self.rejeicoes.append((delivery_tag, requeue))

    def cancel(self):
        self.cancelado = True


class ConsumidorStatusTest(unittest.TestCase):
    def test_valida_e_processa_eventos_suportados(self):
        repo = FakeRepoConsumidor(retorno=True)
        for rk, st, v in (
            ("pedido.em_preparacao", "em_preparacao", 1),
            ("pedido.pronto", "pronto", 2),
            ("pedido.itens_atualizados", "aguardando_preparacao", 1),
            ("pedido.itens_atualizados", "cancelado", 2),
        ):
            res = processar_mensagem_status(
                repo, rk, _envelope_bytes(tipo=rk, status=st, versao=v)
            )
            self.assertEqual(res, "aplicado")

        repo_antigo = FakeRepoConsumidor(retorno=False)
        self.assertEqual(
            processar_mensagem_status(repo_antigo, "pedido.pronto", _envelope_bytes()),
            "ignorado",
        )

    def test_rejeita_envelope_invalido(self):
        for rk, body in (
            ("pedido.desconhecido", _envelope_bytes()),
            ("pedido.pronto", b"{invalido"),
            ("pedido.pronto", _envelope_bytes(tipo="pedido.em_preparacao")),
            ("pedido.pronto", _envelope_bytes(status="em_preparacao")),
            ("pedido.pronto", _envelope_bytes(versao=0)),
            ("pedido.pronto", _envelope_bytes(campoExtra=1)),
        ):
            with self.assertRaises(ErroValidacao):
                validar_envelope_status(rk, body)

    def test_ack_apos_commit_e_reject_sem_requeue_para_invalidas(self):
        entregas = [
            (SimpleNamespace(routing_key="pedido.pronto", delivery_tag=10), None, _envelope_bytes()),
            (SimpleNamespace(routing_key="pedido.pronto", delivery_tag=11), None, b"nao-json"),
            (
                SimpleNamespace(routing_key="pedido.pronto", delivery_tag=12),
                None,
                _envelope_bytes(versao=0),
            ),
        ]
        canal = FakeChannelConsumidor(entregas)
        repo = FakeRepoConsumidor(retorno=True)

        @contextmanager
        def connector(_url):
            yield SimpleNamespace(channel=lambda: canal)

        consumidor = ConsumidorStatus(repo, "amqp://u:p@h/", connector=connector)
        consumidor.consumir_uma_conexao()

        self.assertEqual(canal.qos, 1)
        self.assertEqual(canal.acks, [10])
        self.assertEqual(canal.rejeicoes, [(11, False), (12, False)])
        self.assertTrue(canal.cancelado)

    def test_erro_nao_encontrado_rejeita_sem_requeue_e_transitorio_propaga(self):
        canal_404 = FakeChannelConsumidor(
            [(SimpleNamespace(routing_key="pedido.pronto", delivery_tag=20), None, _envelope_bytes())]
        )

        @contextmanager
        def conn_404(_url):
            yield SimpleNamespace(channel=lambda: canal_404)

        ConsumidorStatus(
            FakeRepoConsumidor(erro=ErroNaoEncontrado("Lote inexistente")),
            "amqp://u:p@h/",
            connector=conn_404,
        ).consumir_uma_conexao()
        self.assertEqual(canal_404.acks, [])
        self.assertEqual(canal_404.rejeicoes, [(20, False)])

        canal_503 = FakeChannelConsumidor(
            [(SimpleNamespace(routing_key="pedido.pronto", delivery_tag=30), None, _envelope_bytes())]
        )

        @contextmanager
        def conn_503(_url):
            yield SimpleNamespace(channel=lambda: canal_503)

        with self.assertRaises(ErroDependenciaIndisponivel):
            ConsumidorStatus(
                FakeRepoConsumidor(erro=ErroDependenciaIndisponivel("Banco fora")),
                "amqp://u:p@h/",
                connector=conn_503,
            ).consumir_uma_conexao()
        self.assertEqual(canal_503.acks, [])
        self.assertEqual(canal_503.rejeicoes, [])
