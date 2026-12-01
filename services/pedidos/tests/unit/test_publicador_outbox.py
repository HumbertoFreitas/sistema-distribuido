import json
import unittest
from contextlib import contextmanager
from uuid import UUID, uuid4

from app.infrastructure.messaging.publisher import (
    BINDINGS,
    EXCHANGE,
    LoopOutbox,
    PublicadorPedidos,
    declarar_topologia,
)


class FakeChannel:
    def __init__(self, falhar_ao_publicar: bool = False) -> None:
        self.exchanges = []
        self.queues = []
        self.bindings = []
        self.confirmed = False
        self.publicacoes = []
        self.falhar_ao_publicar = falhar_ao_publicar

    def exchange_declare(self, **kwargs):
        self.exchanges.append(kwargs)

    def queue_declare(self, **kwargs):
        self.queues.append(kwargs)

    def queue_bind(self, **kwargs):
        self.bindings.append(kwargs)

    def confirm_delivery(self):
        self.confirmed = True

    def basic_publish(self, **kwargs):
        if self.falhar_ao_publicar:
            raise OSError("Broker indisponível")
        self.publicacoes.append(kwargs)


class FakeConnection:
    def __init__(self, channel: FakeChannel) -> None:
        self._channel = channel

    def channel(self):
        return self._channel


class FakeRepoOutbox:
    def __init__(self) -> None:
        self.eventos = []
        self.publicados = []

    def adicionar(self, lote_id: UUID, event_id: UUID) -> None:
        self.eventos.append(
            {
                "event_id": event_id,
                "lote_id": lote_id,
                "tipo": "pedido.criado",
                "payload": {
                    "eventId": str(event_id),
                    "tipo": "pedido.criado",
                    "loteId": str(lote_id),
                    "versao": 0,
                    "status": "aguardando_preparacao",
                },
                "publicado_em": None,
            }
        )

    def listar_eventos_pendentes(self, lote_id: UUID | None = None):
        return [
            e
            for e in self.eventos
            if e["publicado_em"] is None and (lote_id is None or e["lote_id"] == lote_id)
        ]

    def marcar_evento_publicado(self, event_id: UUID) -> None:
        for e in self.eventos:
            if e["event_id"] == event_id:
                e["publicado_em"] = "2026-12-01T15:00:00Z"
                self.publicados.append(event_id)


class PublicadorOutboxTest(unittest.TestCase):
    def test_declarar_topologia_completa(self):
        canal = FakeChannel()
        declarar_topologia(canal)
        self.assertEqual(
            canal.exchanges,
            [{"exchange": EXCHANGE, "exchange_type": "topic", "durable": True}],
        )
        self.assertEqual(
            [q["queue"] for q in canal.queues],
            list(BINDINGS.keys()),
        )
        self.assertTrue(all(q["durable"] for q in canal.queues))
        self.assertEqual(len(canal.bindings), 5)

    def test_publicar_lote_com_confirm_e_mandatory(self):
        repo = FakeRepoOutbox()
        lote_id = uuid4()
        event_id = uuid4()
        repo.adicionar(lote_id, event_id)
        canal = FakeChannel()

        @contextmanager
        def connector(_url):
            yield FakeConnection(canal)

        pub = PublicadorPedidos(
            repo,
            "amqp://u:p@h/",
            connector=connector,
            properties_factory=lambda eid, tipo: {"message_id": str(eid), "type": tipo, "delivery_mode": 2},
        )
        self.assertTrue(pub.publicar_lote(lote_id))
        self.assertTrue(canal.confirmed)
        self.assertEqual(len(canal.publicacoes), 1)
        msg = canal.publicacoes[0]
        self.assertEqual(msg["exchange"], EXCHANGE)
        self.assertEqual(msg["routing_key"], "pedido.criado")
        self.assertTrue(msg["mandatory"])
        self.assertEqual(json.loads(msg["body"].decode("utf-8"))["eventId"], str(event_id))
        self.assertEqual(repo.publicados, [event_id])

    def test_falha_mantem_pendente_e_retomar_preserva_event_id(self):
        repo = FakeRepoOutbox()
        lote_id = uuid4()
        event_id = uuid4()
        repo.adicionar(lote_id, event_id)
        canal = FakeChannel(falhar_ao_publicar=True)

        @contextmanager
        def connector(_url):
            yield FakeConnection(canal)

        pub = PublicadorPedidos(
            repo,
            "amqp://u:p@h/",
            connector=connector,
            properties_factory=lambda eid, tipo: {"message_id": str(eid)},
        )
        self.assertFalse(pub.publicar_lote(lote_id))
        self.assertEqual(repo.publicados, [])
        self.assertEqual(len(repo.listar_eventos_pendentes(lote_id)), 1)

        canal.falhar_ao_publicar = False
        pub.retomar()
        self.assertEqual(repo.publicados, [event_id])
        self.assertEqual(repo.listar_eventos_pendentes(), [])

    def test_loop_outbox_inicia_e_para_limpamente(self):
        repo = FakeRepoOutbox()
        lote_id = uuid4()
        event_id = uuid4()
        repo.adicionar(lote_id, event_id)
        canal = FakeChannel()

        @contextmanager
        def connector(_url):
            yield FakeConnection(canal)

        pub = PublicadorPedidos(
            repo,
            "amqp://u:p@h/",
            connector=connector,
            properties_factory=lambda eid, tipo: {"message_id": str(eid)},
        )
        loop = LoopOutbox(pub, intervalo_segundos=0.05)
        loop.iniciar()
        loop.parar(timeout=2.0)
        self.assertEqual(repo.publicados, [event_id])
