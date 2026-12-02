import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.error_handlers import registrar_tratadores_erro
from app.api.routes import criar_roteador
from app.config import Configuracao
from app.domain.service import PublicadorEventos, ServicoPedidos
from app.infrastructure.cozinha_client import ClienteCozinha, ClienteCozinhaHttp
from app.infrastructure.grpc.client import ClienteCardapioGrpc, ValidadorCardapio
from app.infrastructure.messaging import ConsumidorStatus, LoopOutbox, PublicadorPedidos
from app.infrastructure.repositorio import RepositorioPedidos


def criar_app(
    config: Configuracao | None = None,
    repositorio: RepositorioPedidos | None = None,
    cardapio: ValidadorCardapio | None = None,
    cozinha: ClienteCozinha | None = None,
    publicador: PublicadorEventos | None = None,
    inicializar_banco: bool = True,
    iniciar_mensageria: bool | None = None,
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
    ativar_workers = (publicador is None) if iniciar_mensageria is None else iniciar_mensageria
    pub = publicador or PublicadorPedidos(repo, config.amqp_url)
    loop_outbox = LoopOutbox(pub) if ativar_workers and isinstance(pub, PublicadorPedidos) else None
    consumidor = ConsumidorStatus(repo, config.amqp_url) if ativar_workers else None

    servico = ServicoPedidos(
        repositorio=repo,
        cardapio=cliente_cardapio,
        cozinha=cliente_cozinha,
        publicador=pub,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if inicializar_banco and hasattr(repo, "inicializar"):
            repo.inicializar()
        if loop_outbox is not None:
            loop_outbox.iniciar()
        if consumidor is not None:
            consumidor.iniciar()
        try:
            yield
        finally:
            if consumidor is not None:
                await asyncio.to_thread(consumidor.parar)
            if loop_outbox is not None:
                await asyncio.to_thread(loop_outbox.parar)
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
