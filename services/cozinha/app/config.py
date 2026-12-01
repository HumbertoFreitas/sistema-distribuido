import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Configuracao:
    database_url: str = field(repr=False)
    amqp_url: str = field(repr=False)
    jwt_secret: str = field(repr=False)
    internal_service_token: str = field(repr=False)

    def __post_init__(self):
        if not all((self.database_url, self.amqp_url, self.jwt_secret, self.internal_service_token)):
            raise ValueError("Configuração obrigatória ausente.")
        if self.jwt_secret == self.internal_service_token:
            raise ValueError("Segredos JWT e interno devem ser distintos.")

    @classmethod
    def do_ambiente(cls):
        nomes = ("DATABASE_URL", "AMQP_URL", "JWT_SECRET", "INTERNAL_SERVICE_TOKEN")
        if any(not os.environ.get(nome) for nome in nomes):
            raise ValueError("Defina DATABASE_URL, AMQP_URL, JWT_SECRET e INTERNAL_SERVICE_TOKEN.")
        return cls(*(os.environ[nome] for nome in nomes))
