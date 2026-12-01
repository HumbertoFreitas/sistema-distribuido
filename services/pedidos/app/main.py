from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.error_handlers import registrar_tratadores_erro
from app.api.routes import criar_roteador
from app.config import Configuracao
from app.domain.service import PublicadorEventos, ServicoPedidos
from app.infrastructure.cozinha_client import ClienteCozinha, ClienteCozinhaHttp
from app.infrastructure.grpc.client import ClienteCardapioGrpc, ValidadorCardapio
from app.infrastructure.repositorio import RepositorioPedidos


def criar_app(
    config: Configuracao | None = None,
    repositorio: RepositorioPedidos | None = None,
    cardapio: ValidadorCardapio | None = None,
    cozinha: ClienteCozinha | None = None,
    publicador: PublicadorEventos | None = None,
    inicializar_banco: bool = True,
) -> FastAPI:
    """Fábrica da aplicação FastAPI do serviço Pedidos."""
    config = config or Configuracao.do_ambiente()
    repo = repositorio or RepositorioPedidos(config.database_url)
    cliente_cardapio = cardapio or ClienteCardapioGrpc(
        target=config.cardapio_grpc_target,
        timeout_seconds=config.grpc_timeout_seconds,
    )
    cliente_cozinha = cozinha or ClienteCozinhaHttp(
        base_url=config.cozinha_url,
        internal_token=config.internal_service_token,
        timeout_seconds=config.cozinha_timeout_seconds,
    )
    servico = ServicoPedidos(
        repositorio=repo,
        cardapio=cliente_cardapio,
        cozinha=cliente_cozinha,
        publicador=publicador,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if inicializar_banco and hasattr(repo, "inicializar"):
            repo.inicializar()
        try:
            yield
        finally:
            if hasattr(cliente_cardapio, "close"):
                cliente_cardapio.close()
            if hasattr(cliente_cozinha, "close"):
                cliente_cozinha.close()

    app = FastAPI(
        title="Pedidos",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.state.config = config
    app.state.repositorio = repo
    app.state.servico = servico

    registrar_tratadores_erro(app)
    app.include_router(criar_roteador())
    return app
