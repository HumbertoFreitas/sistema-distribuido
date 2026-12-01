import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.domain.errors import ErroDominio

logger = logging.getLogger(__name__)

_MAPA_HTTP_CODIGO = {
    400: ("VALIDATION_ERROR", "Requisição inválida."),
    401: ("UNAUTHORIZED", "Autenticação inválida ou ausente."),
    403: ("ACCESS_DENIED", "Acesso negado."),
    404: ("NOT_FOUND", "Recurso ou rota não encontrado."),
    405: ("METHOD_NOT_ALLOWED", "Método não permitido na rota."),
    415: ("VALIDATION_ERROR", "Tipo de conteúdo não suportado."),
    422: ("VALIDATION_ERROR", "Dados de entrada inválidos."),
}


def registrar_tratadores_erro(app: FastAPI) -> None:
    """Registra handlers globais para o envelope de erro padronizado."""

    @app.exception_handler(ErroDominio)
    async def tratar_erro_dominio(_request: Request, exc: ErroDominio) -> JSONResponse:
        return JSONResponse(status_code=exc.status, content=exc.to_payload())

    @app.exception_handler(RequestValidationError)
    async def tratar_erro_validacao(_request: Request, _exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=400,
            content={"error": {"code": "VALIDATION_ERROR", "message": "Dados de entrada inválidos."}},
        )

    @app.exception_handler(StarletteHTTPException)
    async def tratar_http_starlette(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code, mensagem_padrao = _MAPA_HTTP_CODIGO.get(
            exc.status_code,
            ("INTERNAL_ERROR", "Erro interno do servidor."),
        )
        status = 400 if exc.status_code in (415, 422) else exc.status_code
        return JSONResponse(
            status_code=status,
            content={"error": {"code": code, "message": mensagem_padrao}},
        )

    @app.exception_handler(Exception)
    async def tratar_erro_inesperado(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Erro inesperado não tratado no serviço Pedidos", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content={"error": {"code": "INTERNAL_ERROR", "message": "Erro interno inesperado."}},
        )
