import math
from dataclasses import dataclass
from uuid import UUID

import jwt
from fastapi import Header, Request

from app.domain.errors import ErroAcessoNegado, ErroNaoAutenticado, ErroValidacao
from app.domain.models import ROLES_VALIDOS, parse_uuid_canonico


@dataclass(frozen=True)
class Identidade:
    """Identidade autenticada extraída exclusivamente de JWT validado."""

    sub: UUID
    role: str


def decodificar_token(token: str, secret: str) -> Identidade:
    """Valida JWT HS256 com claims obrigatórias sub, role e exp."""
    try:
        claims = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            options={"require": ["sub", "role", "exp"]},
        )
        exp = claims["exp"]
        if type(exp) not in (int, float) or not math.isfinite(exp):
            raise ValueError("Expiração inválida.")
        role = claims["role"]
        if type(role) is not str or role not in ROLES_VALIDOS:
            raise ValueError("Perfil inválido.")
        sub = parse_uuid_canonico(claims["sub"], "sub")
        return Identidade(sub=sub, role=role)
    except (jwt.InvalidTokenError, ErroValidacao, ValueError, TypeError, KeyError, OverflowError):
        raise ErroNaoAutenticado("Token inválido ou expirado.") from None


def exigir_perfis(*roles: str):
    """Dependência FastAPI que exige JWT válido e perfil autorizado."""

    def dependencia(
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> Identidade:
        partes = authorization.split() if authorization else []
        if len(partes) != 2 or partes[0].lower() != "bearer":
            raise ErroNaoAutenticado("Token Bearer obrigatório.")
        identidade = decodificar_token(partes[1], request.app.state.config.jwt_secret)
        if identidade.role not in roles:
            raise ErroAcessoNegado("Perfil sem permissão para esta operação.")
        return identidade

    return dependencia


def exigir_titular_ou_gerente(identidade: Identidade, garcom_id: UUID) -> None:
    """Permite acesso ao gerente ou ao garçom titular da comanda."""
    if identidade.role == "gerente":
        return
    if identidade.role != "garcom" or identidade.sub != garcom_id:
        raise ErroAcessoNegado("Comanda pertence a outro garçom.")


def exigir_titular_garcom(identidade: Identidade, garcom_id: UUID) -> None:
    """Permite operação exclusiva do garçom titular da comanda."""
    if identidade.role != "garcom" or identidade.sub != garcom_id:
        raise ErroAcessoNegado("Operação permitida apenas ao garçom titular da comanda.")
