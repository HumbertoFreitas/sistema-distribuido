import logging
from typing import Protocol
from uuid import UUID

from app.domain.errors import (
    ErroDependenciaIndisponivel,
    ErroEstadoInvalido,
    ErroNaoEncontrado,
    ErroValidacao,
)

logger = logging.getLogger(__name__)


class ClienteCozinha(Protocol):
    """Porta de comunicação síncrona interna com o serviço Cozinha."""

    def retirar_item(self, lote_id: UUID, item_id: UUID) -> dict[str, object]:
        ...


class ClienteCozinhaHttp:
    """Cliente HTTP interno para retirada de item confirmado na Cozinha."""

    def __init__(
        self,
        base_url: str,
        internal_token: str,
        timeout_seconds: float = 5.0,
        client: object | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._internal_token = internal_token
        self._timeout_seconds = timeout_seconds
        self._client = client
        self._owns_client = False

    def _obter_cliente(self):
        if self._client is None:
            import httpx

            self._client = httpx.Client(base_url=self._base_url, timeout=self._timeout_seconds)
            self._owns_client = True
        return self._client

    def retirar_item(self, lote_id: UUID, item_id: UUID) -> dict[str, object]:
        import httpx

        cliente = self._obter_cliente()
        caminho = f"/interno/lotes/{lote_id}/itens/{item_id}"
        headers = {"X-Internal-Service-Token": self._internal_token}
        try:
            resposta = cliente.delete(caminho, headers=headers)
        except (httpx.TimeoutException, httpx.RequestError) as exc:
            logger.warning("Falha HTTP na retirada interna lote=%s item=%s erro=%s", lote_id, item_id, type(exc).__name__)
            raise ErroDependenciaIndisponivel(
                "Resultado incerto ao comunicar com a cozinha; consulte o estado antes de repetir."
            ) from None

        if resposta.status_code == 200:
            try:
                dados = resposta.json()
            except ValueError:
                raise ErroDependenciaIndisponivel(
                    "Resposta inválida recebida do serviço de cozinha."
                ) from None
            if not isinstance(dados, dict):
                raise ErroDependenciaIndisponivel("Resposta inválida recebida do serviço de cozinha.")
            return dados

        mensagem = self._extrair_mensagem_erro(resposta)
        if resposta.status_code == 409:
            raise ErroEstadoInvalido(mensagem or "Lote ainda não recebido ou preparo já iniciado.")
        if resposta.status_code == 404:
            raise ErroNaoEncontrado(mensagem or "Item ou lote não encontrado na cozinha.")
        if resposta.status_code == 400:
            raise ErroValidacao(mensagem or "Parâmetros inválidos para retirada na cozinha.")
        if resposta.status_code == 503:
            raise ErroDependenciaIndisponivel(
                mensagem or "Operação na cozinha pode ter sido gravada com publicação pendente; consulte ou repita a retirada."
            )

        logger.error("Status inesperado da Cozinha status=%s lote=%s item=%s", resposta.status_code, lote_id, item_id)
        raise ErroDependenciaIndisponivel(
            "Resultado incerto ao comunicar com a cozinha; consulte o estado antes de repetir."
        )

    @staticmethod
    def _extrair_mensagem_erro(resposta) -> str | None:
        try:
            corpo = resposta.json()
        except ValueError:
            return None
        if isinstance(corpo, dict):
            erro = corpo.get("error")
            if isinstance(erro, dict) and isinstance(erro.get("message"), str) and erro["message"].strip():
                return erro["message"].strip()
        return None

    def close(self) -> None:
        if self._owns_client and self._client is not None:
            self._client.close()
            self._client = None
            self._owns_client = False
