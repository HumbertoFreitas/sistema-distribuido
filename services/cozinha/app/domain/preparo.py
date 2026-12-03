"""Regras de preparo e contratos, sem dependência de HTTP, banco ou broker."""

from datetime import UTC, datetime
from typing import Annotated, Literal, Self
from uuid import UUID, uuid4

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator, model_validator


def validar_uuid_canonico(value: object) -> UUID:
    # Objetos UUID vêm do banco/domínio; strings recebidas devem manter o contrato.
    if isinstance(value, UUID):
        return value
    if not isinstance(value, str):
        raise ValueError("ID deve ser UUID canônico.")
    convertido = UUID(value)
    if str(convertido) != value:
        raise ValueError("ID deve ser UUID canônico.")
    return convertido


IdCanonico = Annotated[UUID, BeforeValidator(validar_uuid_canonico)]

MAX_INT = 2_147_483_647
Positivo = Annotated[int, Field(strict=True, ge=1, le=MAX_INT)]
Versao = Annotated[int, Field(strict=True, ge=0, le=MAX_INT)]
Estado = Literal["aguardando_preparacao", "em_preparacao", "pronto", "cancelado"]
TipoEvento = Literal[
    "pedido.criado", "pedido.em_preparacao", "pedido.pronto", "pedido.itens_atualizados"
]


class ErroPreparo(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code


class Modelo(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class ItemPreparo(Modelo):
    id: IdCanonico
    nomeProduto: Annotated[str, Field(strict=True, min_length=1)]
    quantidade: Positivo
    removido: Annotated[bool, Field(strict=True)]

    @field_validator("nomeProduto")
    @classmethod
    def nome_preenchido(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Nome do produto vazio.")
        return value


class SnapshotCozinha(Modelo):
    loteId: IdCanonico
    pedidoId: IdCanonico
    mesaNumero: Positivo
    garcomId: IdCanonico
    status: Estado
    versao: Versao
    criadoEm: datetime
    itens: Annotated[tuple[ItemPreparo, ...], Field(min_length=1)]

    @field_validator("criadoEm", mode="before")
    @classmethod
    def data_utc(cls, value: object) -> datetime:
        if isinstance(value, str):
            value = datetime.fromisoformat(value)
        if not isinstance(value, datetime):
            raise ValueError("Data deve ser ISO 8601, sem timestamp numérico.")
        if value.tzinfo is None or value.utcoffset() != UTC.utcoffset(value):
            raise ValueError("Data deve ter fuso UTC explícito.")
        return value

    @field_validator("itens")
    @classmethod
    def ordenar_itens(cls, value: tuple[ItemPreparo, ...]) -> tuple[ItemPreparo, ...]:
        return tuple(sorted(value, key=lambda item: str(item.id)))

    @model_validator(mode="after")
    def integridade(self) -> Self:
        if len({item.id for item in self.itens}) != len(self.itens):
            raise ValueError("IDs de itens duplicados.")
        ativos = any(not item.removido for item in self.itens)
        if (self.status == "cancelado") == ativos:
            raise ValueError("Cancelado exige todos removidos; outros estados exigem item ativo.")
        return self


class EventoPreparo(SnapshotCozinha):
    eventId: IdCanonico
    tipo: TipoEvento
    ocorridoEm: datetime

    @field_validator("ocorridoEm", mode="before")
    @classmethod
    def ocorrido_utc(cls, value: object) -> datetime:
        return cls.data_utc(value)

    @model_validator(mode="after")
    def coerencia_evento(self) -> Self:
        estados = {
            "pedido.criado": {"aguardando_preparacao"},
            "pedido.em_preparacao": {"em_preparacao"},
            "pedido.pronto": {"pronto"},
            "pedido.itens_atualizados": {"aguardando_preparacao", "cancelado"},
        }
        if self.status not in estados[self.tipo]:
            raise ValueError("Tipo e estado incompatíveis.")
        if self.tipo == "pedido.criado":
            if self.versao != 0 or any(item.removido for item in self.itens):
                raise ValueError("Evento inicial exige versão zero e itens ativos.")
        elif self.versao == 0:
            raise ValueError("Evento de mudança exige versão positiva.")
        return self

    def snapshot(self) -> SnapshotCozinha:
        dados = self.model_dump(exclude={"eventId", "tipo", "ocorridoEm"})
        return SnapshotCozinha.model_validate(dados)


def validar_duplicata(atual: SnapshotCozinha, inicial: EventoPreparo) -> None:
    """Reentrega válida não desfaz preparo nem retirada já persistidos."""
    if inicial.tipo != "pedido.criado":
        raise ValueError("Cozinha recebe somente pedido.criado.")
    identidade = ("loteId", "pedidoId", "garcomId", "mesaNumero", "criadoEm")
    itens_atuais = {(i.id, i.nomeProduto, i.quantidade) for i in atual.itens}
    itens_iniciais = {(i.id, i.nomeProduto, i.quantidade) for i in inicial.itens}
    if any(getattr(atual, campo) != getattr(inicial, campo) for campo in identidade) or (
        itens_atuais != itens_iniciais
    ):
        raise ValueError("Reentrega altera identidade ou itens imutáveis do lote.")


def alterar(
    atual: SnapshotCozinha,
    acao: Literal["iniciar", "finalizar", "retirar"],
    item_id: UUID | None = None,
) -> tuple[SnapshotCozinha, EventoPreparo | None]:
    """Retorna estado e evento; repetição devolve estado atual sem novo evento."""
    dados = atual.model_dump()
    if acao == "retirar":
        item = next((item for item in atual.itens if item.id == item_id), None)
        if item is None:
            raise ErroPreparo(404, "NOT_FOUND", "Item não encontrado no lote.")
        if item.removido:
            return atual, None
        if atual.status != "aguardando_preparacao":
            raise ErroPreparo(409, "INVALID_STATE", "Preparo já iniciado; retirada recusada.")
        dados["itens"] = [
            {**i.model_dump(), "removido": i.removido or i.id == item_id} for i in atual.itens
        ]
        dados["status"] = (
            "cancelado" if all(i["removido"] for i in dados["itens"]) else atual.status
        )
        tipo = "pedido.itens_atualizados"
    elif acao in ("iniciar", "finalizar"):
        if acao == "iniciar" and atual.status in ("em_preparacao", "pronto"):
            return atual, None
        if acao == "finalizar" and atual.status == "pronto":
            return atual, None
        esperado = "aguardando_preparacao" if acao == "iniciar" else "em_preparacao"
        if atual.status != esperado:
            raise ErroPreparo(409, "INVALID_STATE", "Estado não permite esta operação.")
        dados["status"] = "em_preparacao" if acao == "iniciar" else "pronto"
        tipo = "pedido.em_preparacao" if acao == "iniciar" else "pedido.pronto"
    else:
        raise ValueError("Ação de preparo desconhecida.")
    if atual.versao == MAX_INT:
        raise ErroPreparo(409, "INVALID_STATE", "Limite de versão do lote atingido.")
    dados["versao"] += 1
    novo = SnapshotCozinha.model_validate(dados)
    evento = EventoPreparo(
        **novo.model_dump(), eventId=uuid4(), tipo=tipo, ocorridoEm=datetime.now(UTC)
    )
    return novo, evento
