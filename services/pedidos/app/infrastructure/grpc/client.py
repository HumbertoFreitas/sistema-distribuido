import logging
from dataclasses import dataclass
from typing import Protocol
from uuid import UUID

from app.domain.errors import (
    ErroDependenciaIndisponivel,
    ErroDominio,
    ErroNaoEncontrado,
    ErroProdutoIndisponivel,
    ErroValidacao,
)
from app.domain.models import MAX_SAFE_INT, parse_uuid_canonico

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ProdutoValidado:
    """Snapshot de produto validado via gRPC de Cardápio."""

    produto_id: UUID
    nome: str
    preco_centavos: int
    disponivel: bool


class ValidadorCardapio(Protocol):
    """Porta de validação de produto no serviço de Cardápio."""

    def validar_produto(self, produto_id: UUID) -> ProdutoValidado:
        ...


def validar_resposta_produto(
    produto_id_solicitado: UUID,
    produto_id_resp: object,
    nome_resp: object,
    preco_centavos_resp: object,
    disponivel_resp: object,
) -> ProdutoValidado:
    """Valida integridade da resposta gRPC conforme §4.3 do contrato."""
    try:
        id_validado = parse_uuid_canonico(produto_id_resp, "produto_id")
    except ErroValidacao:
        raise ErroDependenciaIndisponivel(
            "Resposta inconsistente do serviço de cardápio."
        ) from None

    if id_validado != produto_id_solicitado:
        raise ErroDependenciaIndisponivel("Resposta inconsistente do serviço de cardápio.")
    if type(nome_resp) is not str or not nome_resp.strip():
        raise ErroDependenciaIndisponivel("Resposta inconsistente do serviço de cardápio.")
    if type(preco_centavos_resp) is not int or preco_centavos_resp < 0 or preco_centavos_resp > MAX_SAFE_INT:
        raise ErroDependenciaIndisponivel("Resposta inconsistente do serviço de cardápio.")
    if type(disponivel_resp) is not bool:
        raise ErroDependenciaIndisponivel("Resposta inconsistente do serviço de cardápio.")

    if not disponivel_resp:
        raise ErroProdutoIndisponivel("Produto indisponível no cardápio.")

    return ProdutoValidado(
        produto_id=produto_id_solicitado,
        nome=nome_resp.strip(),
        preco_centavos=preco_centavos_resp,
        disponivel=True,
    )


def mapear_erro_grpc(codigo_nome: str) -> ErroDominio:
    """Mapeia StatusCode gRPC de Cardápio para erro HTTP de domínio."""
    if codigo_nome == "INVALID_ARGUMENT":
        return ErroValidacao("Identificador de produto inválido.")
    if codigo_nome == "NOT_FOUND":
        return ErroNaoEncontrado("Produto não encontrado no cardápio.")
    return ErroDependenciaIndisponivel("Serviço de cardápio temporariamente indisponível.")


class ClienteCardapioGrpc:
    """Cliente gRPC síncrono para `restaurante.cardapio.v1.Cardapio`."""

    def __init__(
        self,
        target: str,
        timeout_seconds: float = 2.0,
        channel: object | None = None,
        stub: object | None = None,
    ) -> None:
        self._target = target
        self._timeout_seconds = timeout_seconds
        self._channel = channel
        self._stub = stub
        self._owns_channel = False

    def _obter_stub(self):
        if self._stub is None:
            import grpc
            from app.infrastructure.grpc import cardapio_pb2_grpc

            if self._channel is None:
                self._channel = grpc.insecure_channel(self._target)
                self._owns_channel = True
            self._stub = cardapio_pb2_grpc.CardapioStub(self._channel)
        return self._stub

    def validar_produto(self, produto_id: UUID) -> ProdutoValidado:
        import grpc
        from app.infrastructure.grpc import cardapio_pb2

        stub = self._obter_stub()
        logger.info("Consultando Cardápio via gRPC target=%s produto_id=%s", self._target, produto_id)
        try:
            resposta = stub.ValidarProduto(
                cardapio_pb2.ValidarProdutoRequest(produto_id=str(produto_id)),
                timeout=self._timeout_seconds,
            )
        except grpc.RpcError as exc:
            codigo = exc.code()
            codigo_nome = codigo.name if codigo is not None else "UNAVAILABLE"
            logger.warning("Falha gRPC Cardápio produto_id=%s code=%s", produto_id, codigo_nome)
            raise mapear_erro_grpc(codigo_nome) from None

        validado = validar_resposta_produto(
            produto_id_solicitado=produto_id,
            produto_id_resp=resposta.produto_id,
            nome_resp=resposta.nome,
            preco_centavos_resp=resposta.preco_centavos,
            disponivel_resp=resposta.disponivel,
        )
        logger.info(
            "Produto validado via gRPC produto_id=%s preco_centavos=%s disponivel=%s",
            validado.produto_id,
            validado.preco_centavos,
            validado.disponivel,
        )
        return validado

    def close(self) -> None:
        if self._owns_channel and self._channel is not None:
            self._channel.close()
            self._channel = None
            self._stub = None
            self._owns_channel = False
