import asyncio
import logging
from contextlib import asynccontextmanager

import psycopg
from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.api.auth import exigir_cozinha, exigir_interno, exigir_sem_corpo
from app.config import Configuracao
from app.domain.preparo import ErroPreparo, IdCanonico, SnapshotCozinha
from app.infrastructure.mensageria import Publicador, Trabalhadores
from app.infrastructure.repositorio import RepositorioPreparo
from app.observabilidade import configurar_logs

logger = logging.getLogger("cozinha.http")


def criar_app(config: Configuracao | None = None) -> FastAPI:
    configurar_logs()
    config = config or Configuracao.do_ambiente()
    repo = RepositorioPreparo(config.database_url)
    publicador = Publicador(repo, config.amqp_url)
    trabalhadores = Trabalhadores(repo, publicador)

    @asynccontextmanager
    async def lifespan(app):
        trabalhadores.iniciar()
        try:
            yield
        finally:
            await asyncio.to_thread(trabalhadores.parar)

    app = FastAPI(title="Cozinha", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.config = config

    def erro(status, code, message):
        return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}})

    @app.exception_handler(ErroPreparo)
    async def erro_preparo(_, exc):
        return erro(exc.status, exc.code, str(exc))

    @app.exception_handler(RequestValidationError)
    async def erro_validacao(_, exc):
        return erro(400, "VALIDATION_ERROR", "Parâmetros inválidos.")

    @app.exception_handler(HTTPException)
    async def erro_http(_, exc):
        codes = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED"}
        return erro(exc.status_code, codes.get(exc.status_code, "VALIDATION_ERROR"),
                    "Rota não encontrada." if exc.status_code == 404 else "Método não permitido.")

    @app.exception_handler(psycopg.Error)
    async def erro_banco(_, exc):
        logger.warning("banco_indisponivel motivo=%s", type(exc).__name__)
        return erro(503, "DEPENDENCY_UNAVAILABLE", "Persistência indisponível; consulte o estado antes de repetir.")

    @app.exception_handler(Exception)
    async def erro_inesperado(_, exc):
        logger.error("erro_interno motivo=%s", type(exc).__name__)
        return erro(500, "INTERNAL_ERROR", "Erro interno.")

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/ready")
    def ready():
        try:
            repo.verificar_pronto()
            return {"status": "ok"}
        except psycopg.Error:
            return JSONResponse(status_code=503, content={"status": "not_ready"})

    @app.get("/api/cozinha/lotes", dependencies=[Depends(exigir_cozinha)])
    def listar() -> list[SnapshotCozinha]:
        return repo.listar()

    def mudar(lote_id, acao, item_id=None):
        snapshot = repo.alterar(lote_id, acao, item_id)
        logger.info("operacao_gravada acao=%s pedidoId=%s loteId=%s versao=%s status=%s",
                    acao, snapshot.pedidoId, snapshot.loteId, snapshot.versao, snapshot.status)
        if not publicador.publicar_lote(lote_id):
            raise ErroPreparo(503, "DEPENDENCY_UNAVAILABLE",
                              "Operação gravada; publicação pendente. Consulte ou repita a mesma operação.")
        return snapshot

    @app.post("/api/cozinha/lotes/{id}/iniciar",
              dependencies=[Depends(exigir_cozinha), Depends(exigir_sem_corpo)])
    def iniciar(id: IdCanonico) -> SnapshotCozinha:
        return mudar(id, "iniciar")

    @app.post("/api/cozinha/lotes/{id}/finalizar",
              dependencies=[Depends(exigir_cozinha), Depends(exigir_sem_corpo)])
    def finalizar(id: IdCanonico) -> SnapshotCozinha:
        return mudar(id, "finalizar")

    @app.delete("/interno/lotes/{id}/itens/{itemId}",
                dependencies=[Depends(exigir_interno), Depends(exigir_sem_corpo)])
    def retirar(id: IdCanonico, itemId: IdCanonico) -> SnapshotCozinha:
        return mudar(id, "retirar", itemId)

    return app
