"""Conexões Pika pertencem à thread que as criou; nenhuma transação SQL usa AMQP."""

import json
import logging
from collections import defaultdict
from collections.abc import Callable
from contextlib import contextmanager
from threading import Event, Lock, Thread
from uuid import UUID

from app.domain.errors import ErroDominio

logger = logging.getLogger("pedidos.amqp")

EXCHANGE = "restaurante.eventos"
BINDINGS = {
    "cozinha.pedidos": ("pedido.criado",),
    "pedidos.status": ("pedido.em_preparacao", "pedido.pronto", "pedido.itens_atualizados"),
    "notificacoes.prontos": ("pedido.pronto",),
}


def declarar_topologia(channel) -> None:
    """Declara idempotentemente exchange topic durável, filas duráveis e bindings."""
    channel.exchange_declare(exchange=EXCHANGE, exchange_type="topic", durable=True)
    for fila, chaves in BINDINGS.items():
        channel.queue_declare(queue=fila, durable=True)
        for chave in chaves:
            channel.queue_bind(queue=fila, exchange=EXCHANGE, routing_key=chave)


@contextmanager
def conectar(url: str):
    """Abre e fecha conexão AMQP bloqueante com timeouts curtos para falhas rápidas."""
    import pika

    params = pika.URLParameters(url)
    params.connection_attempts = 1
    params.socket_timeout = 3
    params.stack_timeout = 5
    params.blocked_connection_timeout = 3
    params.heartbeat = 6
    conn = pika.BlockingConnection(params)
    try:
        yield conn
    finally:
        if conn.is_open:
            conn.close()


def _excecoes_amqp() -> tuple[type[BaseException], ...]:
    try:
        import pika.exceptions

        return (pika.exceptions.AMQPError, OSError, ErroDominio)
    except ModuleNotFoundError:
        return (OSError, ErroDominio)


def _propriedades_persistentes(event_id: UUID, tipo: str):
    import pika

    return pika.BasicProperties(
        content_type="application/json",
        delivery_mode=2,
        message_id=str(event_id),
        type=tipo,
    )


class PublicadorPedidos:
    """Publicador outbox de `pedido.criado` com publisher confirms e mandatory=True."""

    def __init__(
        self,
        repositorio,
        amqp_url: str,
        connector: Callable[[str], object] | None = None,
        properties_factory: Callable[[UUID, str], object] | None = None,
    ) -> None:
        self._repo = repositorio
        self._url = amqp_url
        self._connector = connector or conectar
        self._properties_factory = properties_factory or _propriedades_persistentes
        self._registro = Lock()
        self._locks: dict[UUID, Lock] = defaultdict(Lock)

    def publicar_lote(self, lote_id: UUID) -> bool:
        with self._registro:
            lock = self._locks[lote_id]
        with lock:
            try:
                eventos = self._repo.listar_eventos_pendentes(lote_id)
                if not eventos:
                    return True
                with self._connector(self._url) as conn:
                    channel = conn.channel()
                    declarar_topologia(channel)
                    channel.confirm_delivery()
                    for evento in eventos:
                        event_id = evento["event_id"]
                        tipo = evento["tipo"]
                        payload = evento["payload"]
                        corpo = (
                            payload.encode("utf-8")
                            if isinstance(payload, str)
                            else json.dumps(payload).encode("utf-8")
                        )
                        channel.basic_publish(
                            exchange=EXCHANGE,
                            routing_key=tipo,
                            body=corpo,
                            mandatory=True,
                            properties=self._properties_factory(event_id, tipo),
                        )
                        self._repo.marcar_evento_publicado(event_id)
                        logger.info("publicado loteId=%s eventId=%s tipo=%s", lote_id, event_id, tipo)
                return True
            except _excecoes_amqp() as erro:
                logger.warning("publicacao_pendente loteId=%s motivo=%s", lote_id, type(erro).__name__)
                return False

    def retomar(self) -> None:
        pendentes = self._repo.listar_eventos_pendentes()
        for lote_id in dict.fromkeys(evento["lote_id"] for evento in pendentes):
            self.publicar_lote(lote_id)


class LoopOutbox:
    """Loop periódico por processo para retomar publicações pendentes na outbox."""

    def __init__(self, publicador: PublicadorPedidos, intervalo_segundos: float = 2.0) -> None:
        self._publicador = publicador
        self._intervalo_segundos = intervalo_segundos
        self._parada = Event()
        self._thread: Thread | None = None

    def iniciar(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._parada.clear()
        self._thread = Thread(target=self._executar, name="pedidos-outbox", daemon=True)
        self._thread.start()

    def parar(self, timeout: float = 15.0) -> None:
        self._parada.set()
        if self._thread is not None:
            self._thread.join(timeout=timeout)
            self._thread = None

    def _executar(self) -> None:
        while not self._parada.is_set():
            try:
                self._publicador.retomar()
            except Exception as erro:
                logger.warning("retomada_outbox_indisponivel motivo=%s", type(erro).__name__)
            self._parada.wait(self._intervalo_segundos)
