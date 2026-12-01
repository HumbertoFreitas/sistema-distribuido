import math
from secrets import compare_digest
from uuid import UUID

import jwt
from fastapi import Request

from app.domain.preparo import ErroPreparo


def exigir_cozinha(request: Request):
    autorizacao = request.headers.get("Authorization", "").split()
    if len(autorizacao) != 2 or autorizacao[0].lower() != "bearer":
        raise ErroPreparo(401, "UNAUTHORIZED", "Autenticação necessária.")
    try:
        claims = jwt.decode(
            autorizacao[1], request.app.state.config.jwt_secret, algorithms=["HS256"],
            options={"require": ["sub", "role", "exp"]},
        )
        if str(UUID(claims["sub"])) != claims["sub"]:
            raise ValueError("Identidade inválida.")
        if claims["role"] not in ("garcom", "cozinha", "gerente"):
            raise ValueError("Perfil inválido.")
        if type(claims["exp"]) not in (int, float) or not math.isfinite(claims["exp"]):
            raise ValueError("Expiração inválida.")
    except (jwt.InvalidTokenError, ValueError, TypeError, OverflowError):
        raise ErroPreparo(401, "UNAUTHORIZED", "Token inválido ou expirado.") from None
    if claims["role"] != "cozinha":
        raise ErroPreparo(403, "ACCESS_DENIED", "Operação exclusiva da cozinha.")


def exigir_interno(request: Request):
    recebido = request.headers.get("X-Internal-Service-Token", "").encode("utf-8")
    esperado = request.app.state.config.internal_service_token.encode("utf-8")
    if not recebido or not compare_digest(recebido, esperado):
        raise ErroPreparo(401, "UNAUTHORIZED", "Autenticação interna necessária.")


async def exigir_sem_corpo(request: Request):
    if await request.body():
        raise ErroPreparo(400, "VALIDATION_ERROR", "Esta operação não recebe corpo.")
