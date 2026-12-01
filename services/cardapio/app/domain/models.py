from dataclasses import dataclass
from uuid import UUID

MAX_CENTAVOS = 9007199254740991


def parse_canonical_uuid(value: str) -> UUID:
    if not isinstance(value, str):
        raise ValueError('UUID inválido')
    parsed = UUID(value)
    if str(parsed) != value:
        raise ValueError('UUID inválido')
    return parsed


def validate_fields(fields):
    if not fields or set(fields) - {'nome', 'preco_centavos', 'disponivel'}:
        raise ValueError('Campos inválidos')
    result = dict(fields)
    if 'nome' in fields:
        if type(fields['nome']) is not str or not fields['nome'].strip():
            raise ValueError('Nome inválido')
        result['nome'] = fields['nome'].strip()
    if 'preco_centavos' in fields:
        price = fields['preco_centavos']
        if type(price) is not int or not 0 <= price <= MAX_CENTAVOS:
            raise ValueError('Preço inválido')
    if 'disponivel' in fields and type(fields['disponivel']) is not bool:
        raise ValueError('Disponibilidade inválida')
    return result


@dataclass(frozen=True)
class Produto:
    id: UUID
    nome: str
    preco_centavos: int
    disponivel: bool
    ativo: bool = True

    def __post_init__(self):
        normalized = validate_fields(dict(nome=self.nome, preco_centavos=self.preco_centavos, disponivel=self.disponivel))
        if not isinstance(self.id, UUID) or type(self.ativo) is not bool:
            raise ValueError('Produto inválido')
        object.__setattr__(self, 'nome', normalized['nome'])
