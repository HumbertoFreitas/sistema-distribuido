from dataclasses import dataclass
from uuid import UUID
import jwt
from fastapi import Header, Request
from app.domain.errors import DomainError
from app.domain.models import parse_canonical_uuid


@dataclass(frozen=True)
class Identity:
    sub: UUID
    role: str


def decode_token(token: str, secret: str) -> Identity:
    try:
        payload = jwt.decode(token, secret, algorithms=['HS256'], options={'require': ['exp', 'sub', 'role']})
        if type(payload['exp']) is not int or type(payload['sub']) is not str:
            raise ValueError('Claims inválidas')
        if payload['role'] not in ('garcom', 'cozinha', 'gerente'):
            raise ValueError('Perfil inválido')
        return Identity(parse_canonical_uuid(payload['sub']), payload['role'])
    except (jwt.InvalidTokenError, ValueError, TypeError, KeyError, AttributeError):
        raise DomainError(401, 'UNAUTHORIZED', 'Autenticação inválida') from None


def require_roles(*roles):
    def dependency(request: Request, authorization: str | None = Header(default=None)):
        parts = authorization.split() if authorization else []
        if len(parts) != 2 or parts[0].lower() != 'bearer':
            raise DomainError(401, 'UNAUTHORIZED', 'Token Bearer obrigatório')
        identity = decode_token(parts[1], request.app.state.settings.jwt_secret)
        if identity.role not in roles:
            raise DomainError(403, 'ACCESS_DENIED', 'Perfil sem permissão')
        return identity
    return dependency
