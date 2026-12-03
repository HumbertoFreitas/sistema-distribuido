"""Conexões Pika pertencem à thread que as criou; nenhuma transação SQL usa AMQP."""

import logging
from collections import defaultdict
from contextlib import contextmanager
from threading import Event, Lock, Thread
from uuid import UUID

import pika
import psycopg

from app.domain.preparo import EventoPreparo
from app.infrastructure.repositorio import RepositorioPreparo

logger = logging.getLogger("cozinha.amqp")
EXCHANGE = "restaurante.eventos"
BINDINGS = {
    "cozinha.pedidos": ("pedido.criado",),
    "pedidos.status": ("pedido.em_preparacao", "pedido.pronto", "pedido.itens_atualizados"),
    "notificacoes.prontos": ("pedido.pronto",),
}


def declarar_topologia(channel):
    channel.exchange_declare(exchange=EXCHANGE, exchange_type="topic", durable=True)
    for fila, chaves in BINDINGS.items():
        channel.queue_declare(queue=fila, durable=True)
        for chave in chaves:
            channel.queue_bind(queue=fila, exchange=EXCHANGE, routing_key=chave)


@contextmanager
def conectar(url: str):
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


class Publicador:
    def __init__(self, repo: RepositorioPreparo, url: str):
        self.repo = repo
        self.url = url
        self._registro = Lock()
        self._locks: dict[UUID, Lock] = defaultdict(Lock)

    def publicar_lote(self, lote_id: UUID) -> bool:
        with self._registro:
            lock = self._locks[lote_id]
        with lock:
            try:
                eventos = self.repo.pendentes(lote_id)
                if not eventos:
                    return True
                with conectar(self.url) as conn:
                    channel = conn.channel()
                    declarar_topologia(channel)
                    channel.confirm_delivery()
                    for evento in eventos:
                        channel.basic_publish(
                            exchange=EXCHANGE, routing_key=evento.tipo,
                            body=evento.model_dump_json().encode("utf-8"), mandatory=True,
                            properties=pika.BasicProperties(
                                content_type="application/json", delivery_mode=2,
                                message_id=str(evento.eventId), type=evento.tipo,
                            ),
                        )
                        self.repo.marcar_publicado(evento.eventId)
                        logger.info("publicado pedidoId=%s loteId=%s eventId=%s tipo=%s versao=%s",
                                    evento.pedidoId, lote_id, evento.eventId, evento.tipo, evento.versao)
                return True
            except (pika.exceptions.AMQPError, OSError, psycopg.Error) as erro:
                # Exceções de drivers podem conter DSNs; registrar somente a classe.
                logger.warning("publicacao_pendente loteId=%s motivo=%s", lote_id, type(erro).__name__)
                return False

    def retomar(self):
        for lote_id in dict.fromkeys(e.loteId for e in self.repo.pendentes()):
            self.publicar_lote(lote_id)


class Trabalhadores:
    def __init__(self, repo: RepositorioPreparo, publicador: Publicador):
        self.repo = repo
        self.publicador = publicador
        self.parada = Event()
        self.preparado = Event()
        self._threads: list[Thread] = []

    def iniciar(self):
        for alvo in (self._manter, self._consumir):
            thread = Thread(target=alvo, name=f"cozinha-{alvo.__name__}", daemon=True)
            self._threads.append(thread)
            thread.start()

    def parar(self):
        self.parada.set()
        for thread in self._threads:
            thread.join(timeout=15)

    def _manter(self):
        while not self.parada.is_set():
            try:
                if not self.preparado.is_set():
                    self.repo.migrar()
                    self.preparado.set()
                self.publicador.retomar()
            except (psycopg.Error, OSError) as erro:
                logger.warning("retomada_indisponivel motivo=%s", type(erro).__name__)
            self.parada.wait(2)

    def _consumir(self):
        while not self.parada.is_set():
            if not self.preparado.wait(timeout=0.5):
                continue
            try:
                with conectar(self.publicador.url) as conn:
                    channel = conn.channel()
                    declarar_topologia(channel)
                    channel.basic_qos(prefetch_count=1)
                    for metodo, _, body in channel.consume(
                        "cozinha.pedidos", inactivity_timeout=0.5, auto_ack=False
                    ):
                        if self.parada.is_set():
                            break
                        if metodo is None:
                            continue
                        try:
                            evento = EventoPreparo.model_validate_json(body)
                            if metodo.routing_key != "pedido.criado" or evento.tipo != metodo.routing_key:
                                raise ValueError("Tipo incompatível com routing key.")
                            self.repo.receber(evento)
                        except (ValueError, psycopg.IntegrityError) as erro:
                            logger.warning("mensagem_rejeitada motivo=%s", type(erro).__name__)
                            channel.basic_reject(metodo.delivery_tag, requeue=False)
                        else:
                            channel.basic_ack(metodo.delivery_tag)
                            logger.info("recebido pedidoId=%s loteId=%s eventId=%s tipo=%s versao=%s",
                                        evento.pedidoId, evento.loteId, evento.eventId,
                                        evento.tipo, evento.versao)
                    channel.cancel()
            except (pika.exceptions.AMQPError, OSError, psycopg.Error) as erro:
                # Fechar a conexão reencaminha não confirmadas; esperar evita hot loop.
                logger.warning("consumo_indisponivel motivo=%s", type(erro).__name__)
                self.parada.wait(2)
