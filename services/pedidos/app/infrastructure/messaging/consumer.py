"""Consumidor AMQP da fila `pedidos.status` com ACK pós-commit e rejeição sem requeue de inválidos."""

import json
import logging
from collections.abc import Callable
from threading import Event, Thread

from app.domain.errors import (
    ErroDependenciaIndisponivel,
    ErroNaoEncontrado,
    ErroValidacao,
)
from app.domain.models import (
    MAX_INT32,
    parse_utc,
    parse_uuid_canonico,
)
from app.infrastructure.messaging.publisher import (
    conectar,
    declarar_topologia,
)

logger = logging.getLogger("pedidos.amqp.consumidor")

FILA_STATUS = "pedidos.status"

TIPOS_CONSUMIDOS: dict[str, tuple[str, ...]] = {
    "pedido.em_preparacao": ("em_preparacao",),
    "pedido.pronto": ("pronto",),
    "pedido.itens_atualizados": ("aguardando_preparacao", "cancelado"),
}

_CHAVES_ENVELOPE = frozenset(
    {
        "eventId",
        "tipo",
        "ocorridoEm",
        "pedidoId",
        "loteId",
        "mesaNumero",
        "garcomId",
        "versao",
        "status",
        "criadoEm",
        "itens",
    }
)


def _excecoes_transitorias() -> tuple[type[BaseException], ...]:
    try:
        import pika.exceptions

        return (pika.exceptions.AMQPError, OSError, ErroDependenciaIndisponivel)
    except ModuleNotFoundError:
        return (OSError, ErroDependenciaIndisponivel)


def validar_envelope_status(routing_key: str, body: bytes) -> dict[str, object]:
    """Valida envelope AMQP recebido em `pedidos.status` conforme §5 e §7.2."""
    if routing_key not in TIPOS_CONSUMIDOS:
        raise ErroValidacao("Routing key não suportada pela fila pedidos.status.")
    try:
        dados = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise ErroValidacao("Payload AMQP não é JSON UTF-8 válido.") from None

    if not isinstance(dados, dict) or set(dados.keys()) != _CHAVES_ENVELOPE:
        raise ErroValidacao("Envelope AMQP possui campos ausentes ou desconhecidos.")

    parse_uuid_canonico(dados["eventId"], "eventId")
    parse_utc(dados["ocorridoEm"], "ocorridoEm")

    tipo = dados["tipo"]
    if tipo != routing_key:
        raise ErroValidacao("Campo tipo diverge da routing key.")

    status = dados["status"]
    if type(status) is not str or status not in TIPOS_CONSUMIDOS[tipo]:
        raise ErroValidacao("Status incompatível com o tipo do evento.")

    versao = dados["versao"]
    if type(versao) is not int or versao < 1 or versao > MAX_INT32:
        raise ErroValidacao("Eventos de preparo da cozinha exigem versão >= 1.")

    return dados


def processar_mensagem_status(repositorio, routing_key: str, body: bytes) -> str:
    """Valida e aplica snapshot de evento de preparo no repositório.

    Retorna 'aplicado' se a projeção avançou, ou 'ignorado' se versão antiga/igual.
    Lança ErroValidacao/ErroNaoEncontrado para mensagens inválidas (rejeitar sem requeue)
    e ErroDependenciaIndisponivel para falhas transitórias (reentrega controlada).
    """
    dados = validar_envelope_status(routing_key, body)
    lote_id = parse_uuid_canonico(dados["loteId"], "loteId")
    aplicado = repositorio.aplicar_snapshot_cozinha(lote_id, dados)
    return "aplicado" if aplicado else "ignorado"


class ConsumidorStatus:
    """Thread dedicada de consumo da fila `pedidos.status`."""

    def __init__(
        self,
        repositorio,
        amqp_url: str,
        connector: Callable[[str], object] | None = None,
        intervalo_reconexao: float = 2.0,
    ) -> None:
        self._repo = repositorio
        self._url = amqp_url
        self._connector = connector or conectar
        self._intervalo_reconexao = intervalo_reconexao
        self._parada = Event()
        self._thread: Thread | None = None

    def iniciar(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._parada.clear()
        self._thread = Thread(target=self._executar, name="pedidos-consumidor", daemon=True)
        self._thread.start()

    def parar(self, timeout: float = 15.0) -> None:
        self._parada.set()
        if self._thread is not None:
            self._thread.join(timeout=timeout)
            self._thread = None

    def consumir_uma_conexao(self) -> None:
        """Consome mensagens de uma conexão até parada ou falha transitória."""
        with self._connector(self._url) as conn:
            channel = conn.channel()
            declarar_topologia(channel)
            channel.basic_qos(prefetch_count=1)
            for metodo, _props, body in channel.consume(
                FILA_STATUS, inactivity_timeout=0.5, auto_ack=False
            ):
                if self._parada.is_set():
                    break
                if metodo is None:
                    continue
                try:
                    resultado = processar_mensagem_status(self._repo, metodo.routing_key, body)
                except (ErroValidacao, ErroNaoEncontrado) as erro:
                    logger.warning(
                        "mensagem_rejeitada routing_key=%s motivo=%s",
                        metodo.routing_key,
                        type(erro).__name__,
                    )
                    channel.basic_reject(metodo.delivery_tag, requeue=False)
                else:
                    channel.basic_ack(metodo.delivery_tag)
                    logger.info(
                        "evento_processado routing_key=%s resultado=%s",
                        metodo.routing_key,
                        resultado,
                    )
            channel.cancel()

    def _executar(self) -> None:
        while not self._parada.is_set():
            try:
                self.consumir_uma_conexao()
            except _excecoes_transitorias() as erro:
                logger.warning("consumo_indisponivel motivo=%s", type(erro).__name__)
                self._parada.wait(self._intervalo_reconexao)
            except Exception as erro:
                logger.error("erro_inesperado_consumidor motivo=%s", type(erro).__name__)
                self._parada.wait(self._intervalo_reconexao)
