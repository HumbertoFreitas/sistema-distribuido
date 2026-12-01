import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database_url: str
    jwt_secret: str
    http_host: str = '0.0.0.0'
    http_port: int = 8000
    grpc_host: str = '0.0.0.0'
    grpc_port: int = 50051
    db_connect_max_attempts: int = 15
    db_connect_retry_seconds: float = 2.0

    @classmethod
    def from_env(cls):
        settings = cls(
            database_url=os.environ['DATABASE_URL'], jwt_secret=os.environ['JWT_SECRET'],
            http_host=os.getenv('HTTP_HOST', '0.0.0.0'), http_port=int(os.getenv('HTTP_PORT', '8000')),
            grpc_host=os.getenv('GRPC_HOST', '0.0.0.0'), grpc_port=int(os.getenv('GRPC_PORT', '50051')),
            db_connect_max_attempts=int(os.getenv('DB_CONNECT_MAX_ATTEMPTS', '15')),
            db_connect_retry_seconds=float(os.getenv('DB_CONNECT_RETRY_SECONDS', '2.0')),
        )
        if not settings.database_url or not settings.jwt_secret:
            raise ValueError('DATABASE_URL e JWT_SECRET são obrigatórios')
        if settings.db_connect_max_attempts < 1 or settings.db_connect_retry_seconds < 0:
            raise ValueError('Configuração de retry inválida')
        return settings
