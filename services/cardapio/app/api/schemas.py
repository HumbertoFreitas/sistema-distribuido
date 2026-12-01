from typing import Annotated
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from app.domain.models import MAX_CENTAVOS

Price = Annotated[int, Field(ge=0, le=MAX_CENTAVOS)]


class ProdutoCreate(BaseModel):
    model_config = ConfigDict(strict=True, extra='forbid', populate_by_name=False)
    nome: str
    preco_centavos: Price = Field(alias='precoCentavos')
    disponivel: bool

    @field_validator('nome')
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError('Nome vazio')
        return value.strip()


class ProdutoPatch(ProdutoCreate):
    nome: str = None
    preco_centavos: Price = Field(default=None, alias='precoCentavos')
    disponivel: bool = None

    @model_validator(mode='after')
    def nonempty(self):
        if not self.model_fields_set:
            raise ValueError('PATCH vazio')
        return self


class ProdutoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)
    id: UUID
    nome: str
    preco_centavos: int = Field(serialization_alias='precoCentavos')
    disponivel: bool
    ativo: bool
