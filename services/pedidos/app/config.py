import math
import os
from dataclasses import dataclass, field


def _validar_timeout(valor: float, nome: str) -> float:
    if not math.isfinite(valor) or valor <= 0:
        raise ValueError(f"{nome} deve ser positivo e finito.")
    return valor


@dataclass(frozen=True)
class Configuracao:
    """Configuração de runtime do serviço Pedidos."""

    database_url: str = field(repr=False)
    jwt_secret: str = field(repr=False)
    cardapio_grpc_target: str
    cozinha_url: str
    internal_service_token: str = field(repr=False)
    amqp_url: str = field(repr=False)
    http_host: str = "0.0.0.0"
    http_port: int = 8000
    grpc_timeout_seconds: float = 2.0
    cozinha_timeout_seconds: float = 5.0

    def __post_init__(self) -> None:
        obrigatorios = (
            self.database_url,
            self.jwt_secret,
            self.cardapio_grpc_target,
            self.cozinha_url,
            self.internal_service_token,
            self.amqp_url,
        )
        if not all(isinstance(v, str) and v.strip() for v in obrigatorios):
            raise ValueError("Configuração obrigatória ausente.")
        if self.jwt_secret == self.internal_service_token:
            raise ValueError("Segredos JWT e interno devem ser distintos.")
        if not isinstance(self.http_port, int) or isinstance(self.http_port, bool) or not (1 <= self.http_port <= 65535):
            raise ValueError("HTTP_PORT deve estar entre 1 e 65535.")
        _validar_timeout(self.grpc_timeout_seconds, "GRPC_TIMEOUT_SECONDS")
        _validar_timeout(self.cozinha_timeout_seconds, "COZINHA_TIMEOUT_SECONDS")

    @classmethod
    def do_ambiente(cls) -> "Configuracao":
        obrigatorios = (
            "DATABASE_URL",
            "JWT_SECRET",
            "CARDAPIO_GRPC_TARGET",
            "COZINHA_URL",
            "INTERNAL_SERVICE_TOKEN",
            "AMQP_URL",
        )
        ausentes = [nome for nome in obrigatorios if not os.environ.get(nome)]
        if ausentes:
            raise ValueError(f"Variáveis de ambiente obrigatórias ausentes: {', '.join(ausentes)}.")
        return cls(
            database_url=os.environ["DATABASE_URL"],
            jwt_secret=os.environ["JWT_SECRET"],
            cardapio_grpc_target=os.environ["CARDAPIO_GRPC_TARGET"],
            cozinha_url=os.environ["COZINHA_URL"],
            internal_service_token=os.environ["INTERNAL_SERVICE_TOKEN"],
            amqp_url=os.environ["AMQP_URL"],
            http_host=os.getenv("HTTP_HOST", "0.0.0.0"),
            http_port=int(os.getenv("HTTP_PORT", "8000")),
            grpc_timeout_seconds=float(os.getenv("GRPC_TIMEOUT_SECONDS", "2.0")),
            cozinha_timeout_seconds=float(os.getenv("COZINHA_TIMEOUT_SECONDS", "5.0")),
        )
