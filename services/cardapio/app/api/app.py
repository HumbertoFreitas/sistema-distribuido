import logging
import psycopg
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from app.config import Settings
from app.domain.errors import DependencyUnavailableError, DomainError
from app.domain.service import ProdutoService
from app.infrastructure.db import Database, PostgresProdutoRepository
from app.infrastructure.grpc.server import start_server
from .routes import router

logger = logging.getLogger(__name__)


def error_response(status, code, message):
    return JSONResponse(status_code=status, content={'error': {'code': code, 'message': message}})


def create_app(repository=None, readiness_checker=None, grpc_port=None, settings=None):
    settings = settings if settings is not None else Settings.from_env()
    database = Database(settings) if repository is None else None
    repository = PostgresProdutoRepository(database) if repository is None else repository
    readiness_checker = readiness_checker if readiness_checker is not None else (database.check_ready if database else lambda: True)

    @asynccontextmanager
    async def lifespan(app):
        app.state.grpc_started = False
        if database:
            await run_in_threadpool(database.initialize)
        server, executor, bound_port = await run_in_threadpool(
            start_server, repository, settings.grpc_host, settings.grpc_port if grpc_port is None else grpc_port)
        app.state.grpc_server = server
        app.state.grpc_port = bound_port
        app.state.grpc_started = True
        try:
            yield
        finally:
            app.state.grpc_started = False
            await run_in_threadpool(lambda: server.stop(5).wait())
            await run_in_threadpool(lambda: executor.shutdown(wait=True))

    app = FastAPI(lifespan=lifespan)
    app.state.settings = settings
    app.state.service = ProdutoService(repository)
    app.state.grpc_server = None
    app.state.grpc_started = False
    app.include_router(router)

    @app.exception_handler(DomainError)
    async def domain_error(request, exc):
        return error_response(exc.status, exc.code, exc.message)

    @app.exception_handler(psycopg.OperationalError)
    @app.exception_handler(psycopg.InterfaceError)
    async def dependency_error(request, exc):
        error = DependencyUnavailableError()
        return error_response(error.status, error.code, error.message)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        return error_response(400, 'VALIDATION_ERROR', 'Requisição inválida')

    @app.exception_handler(HTTPException)
    async def http_error(request, exc):
        codes = {400: 'VALIDATION_ERROR', 401: 'UNAUTHORIZED', 403: 'ACCESS_DENIED',
                 404: 'NOT_FOUND', 405: 'METHOD_NOT_ALLOWED', 409: 'INVALID_STATE', 500: 'INTERNAL_ERROR'}
        return error_response(exc.status_code, codes.get(exc.status_code, 'INTERNAL_ERROR'), str(exc.detail))

    @app.exception_handler(Exception)
    async def unexpected_error(request, exc):
        logger.error('Falha inesperada na API', exc_info=exc)
        return error_response(500, 'INTERNAL_ERROR', 'Erro interno')

    @app.get('/health')
    def health():
        return {'status': 'ok'}

    @app.get('/ready')
    def ready():
        try:
            available = (app.state.grpc_server is not None
                         and app.state.grpc_server.is_running() and bool(readiness_checker()))
        except Exception:
            available = False
        return JSONResponse(status_code=200 if available else 503,
                            content={'status': 'ok' if available else 'not_ready'})

    return app
