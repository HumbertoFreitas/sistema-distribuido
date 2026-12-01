from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import UUID

from app.domain.errors import ErroEstadoInvalido, ErroValidacao

MAX_INT32 = 2_147_483_647
MAX_SAFE_INT = 9_007_199_254_740_991

ROLES_VALIDOS = frozenset({"garcom", "cozinha", "gerente"})
STATUS_LOTE_VALIDOS = frozenset(
    {"aguardando_preparacao", "em_preparacao", "pronto", "entregue", "cancelado"}
)
STATUS_COZINHA_VALIDOS = frozenset(
    {"aguardando_preparacao", "em_preparacao", "pronto", "cancelado"}
)

_ORDEM_PREPARO = {
    "aguardando_preparacao": 0,
    "em_preparacao": 1,
    "pronto": 2,
}


def parse_uuid_canonico(valor: object, campo: str = "id") -> UUID:
    """Valida e converte uma string UUID canônica minúscula."""
    if type(valor) is not str:
        raise ErroValidacao(f"Campo '{campo}' deve ser um UUID válido.")
    try:
        parsed = UUID(valor)
    except ValueError:
        raise ErroValidacao(f"Campo '{campo}' deve ser um UUID válido.") from None
    if str(parsed) != valor:
        raise ErroValidacao(f"Campo '{campo}' deve ser um UUID canônico.")
    return parsed


def validar_inteiro_positivo(valor: object, campo: str) -> int:
    """Valida inteiro positivo compatível com INTEGER do PostgreSQL (1..2147483647)."""
    if type(valor) is not int or valor < 1 or valor > MAX_INT32:
        raise ErroValidacao(f"Campo '{campo}' deve ser inteiro entre 1 e {MAX_INT32}.")
    return valor


def validar_centavos(valor: object, campo: str = "precoCentavos") -> int:
    """Valida inteiro não negativo em centavos dentro da faixa segura JSON/JS."""
    if type(valor) is not int or valor < 0 or valor > MAX_SAFE_INT:
        raise ErroValidacao(f"Campo '{campo}' deve ser inteiro entre 0 e {MAX_SAFE_INT}.")
    return valor


def validar_texto_nao_vazio(valor: object, campo: str) -> str:
    """Valida string não vazia após trim."""
    if type(valor) is not str or not valor.strip():
        raise ErroValidacao(f"Campo '{campo}' deve ser texto não vazio.")
    return valor.strip()


def validar_booleano(valor: object, campo: str) -> bool:
    """Valida booleano JSON verdadeiro."""
    if type(valor) is not bool:
        raise ErroValidacao(f"Campo '{campo}' deve ser booleano.")
    return valor


def formatar_utc(dt: datetime) -> str:
    """Formata datetime com timezone em ISO 8601 UTC terminado em 'Z'."""
    if dt.tzinfo is None or dt.utcoffset() is None:
        raise ErroValidacao("Data/hora deve possuir fuso horário UTC.")
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_utc(valor: object, campo: str = "data") -> datetime:
    """Converte string ISO 8601 com fuso horário para datetime UTC."""
    if type(valor) is not str or not valor.strip():
        raise ErroValidacao(f"Campo '{campo}' deve ser uma data ISO 8601 UTC.")
    try:
        dt = datetime.fromisoformat(valor.replace("Z", "+00:00"))
    except ValueError:
        raise ErroValidacao(f"Campo '{campo}' deve ser uma data ISO 8601 UTC válida.") from None
    if dt.tzinfo is None or dt.utcoffset() is None:
        raise ErroValidacao(f"Campo '{campo}' deve incluir fuso horário UTC.")
    return dt.astimezone(timezone.utc)


def _validar_versao(valor: object, campo: str = "versao") -> int:
    if type(valor) is not int or valor < 0 or valor > MAX_INT32:
        raise ErroValidacao(f"Campo '{campo}' deve ser inteiro entre 0 e {MAX_INT32}.")
    return valor


@dataclass(frozen=True)
class Mesa:
    id: UUID
    numero: int
    ativa: bool
    ocupada: bool = False
    pedido_id: UUID | None = None

    def to_dict(self) -> dict[str, object]:
        return {
            "id": str(self.id),
            "numero": self.numero,
            "ativa": self.ativa,
            "ocupada": self.ocupada,
            "pedidoId": str(self.pedido_id) if self.pedido_id is not None else None,
        }


@dataclass(frozen=True)
class ItemPedido:
    id: UUID
    pedido_id: UUID
    produto_id: UUID
    nome_produto: str
    quantidade: int
    preco_unitario_centavos: int
    lote_id: UUID | None = None
    removido: bool = False

    def to_dict(self) -> dict[str, object]:
        return {
            "id": str(self.id),
            "produtoId": str(self.produto_id),
            "nomeProduto": self.nome_produto,
            "quantidade": self.quantidade,
            "precoUnitarioCentavos": self.preco_unitario_centavos,
            "loteId": str(self.lote_id) if self.lote_id is not None else None,
            "removido": self.removido,
        }


@dataclass(frozen=True)
class Lote:
    id: UUID
    pedido_id: UUID
    status: str
    versao_cozinha: int
    criado_em: datetime
    envio_pendente: bool = False

    def to_dict(self) -> dict[str, object]:
        return {
            "id": str(self.id),
            "status": self.status,
            "envioPendente": self.envio_pendente,
        }


@dataclass(frozen=True)
class Pedido:
    id: UUID
    mesa_id: UUID
    mesa_numero: int
    garcom_id: UUID
    criado_em: datetime
    finalizado_em: datetime | None
    itens: tuple[ItemPedido, ...] = ()
    lotes: tuple[Lote, ...] = ()

    @property
    def total_centavos(self) -> int:
        return calcular_total_centavos(self.itens)

    @property
    def status(self) -> str:
        if self.finalizado_em is not None:
            return "finalizado"
        lotes_ativos = [lote for lote in self.lotes if lote.status != "cancelado"]
        estados = {lote.status for lote in lotes_ativos}
        if "em_preparacao" in estados:
            return "em_preparacao"
        if "aguardando_preparacao" in estados:
            return "aguardando_preparacao"
        if "pronto" in estados:
            return "pronto"
        tem_rascunho = any(item.lote_id is None and not item.removido for item in self.itens)
        if tem_rascunho or not lotes_ativos:
            return "criado"
        return "entregue"

    def to_dict(self) -> dict[str, object]:
        itens_ordenados = sorted(self.itens, key=lambda item: str(item.id))
        lotes_ordenados = sorted(self.lotes, key=lambda lote: (lote.criado_em, str(lote.id)))
        return {
            "id": str(self.id),
            "mesaId": str(self.mesa_id),
            "mesaNumero": self.mesa_numero,
            "garcomId": str(self.garcom_id),
            "status": self.status,
            "totalCentavos": self.total_centavos,
            "criadoEm": formatar_utc(self.criado_em),
            "finalizadoEm": formatar_utc(self.finalizado_em) if self.finalizado_em is not None else None,
            "itens": [item.to_dict() for item in itens_ordenados],
            "lotes": [lote.to_dict() for lote in lotes_ordenados],
        }


def calcular_total_centavos(
    itens: Sequence[ItemPedido],
    adicional_centavos: int = 0,
) -> int:
    """Calcula total inteiro em centavos de itens ativos, validando o limite seguro JSON."""
    validar_centavos(adicional_centavos, "adicionalCentavos")
    total = adicional_centavos
    for item in itens:
        if item.removido:
            continue
        subtotal = item.preco_unitario_centavos * item.quantidade
        total += subtotal
        if total > MAX_SAFE_INT:
            raise ErroValidacao("Total da comanda excede o limite monetário seguro.")
    return total


def verificar_pode_encerrar(pedido: Pedido) -> bool:
    """Valida RN10 para encerramento da comanda.

    Retorna False se já finalizada (idempotente), True se elegível,
    ou lança ErroEstadoInvalido quando houver pendências.
    """
    if pedido.finalizado_em is not None:
        return False
    if any(item.lote_id is None and not item.removido for item in pedido.itens):
        raise ErroEstadoInvalido("Comanda possui itens em rascunho não confirmados.")
    for lote in pedido.lotes:
        if lote.envio_pendente:
            raise ErroEstadoInvalido("Comanda possui lote com envio pendente para a cozinha.")
        if lote.status != "cancelado" and lote.status != "entregue":
            raise ErroEstadoInvalido("Comanda possui lotes ativos ainda não entregues.")
    return True


def validar_transicao_entrega(lote: Lote) -> bool:
    """Valida RF12/RN08 para entrega de lote à mesa.

    Retorna False se já entregue (idempotente), True se pronto para entregar,
    ou lança ErroEstadoInvalido nos demais estados.
    """
    if lote.status == "entregue":
        return False
    if lote.status != "pronto":
        raise ErroEstadoInvalido("Apenas lotes prontos podem ser registrados como entregues.")
    return True


def validar_snapshot_cozinha(
    lote: Lote,
    itens_lote: Sequence[ItemPedido],
    pedido: Pedido,
    snapshot: dict[str, object],
) -> tuple[bool, str, int, set[UUID]]:
    """Valida snapshot recebido da Cozinha (REST interno ou evento AMQP).

    Retorna (aplicar, novo_status, nova_versao, ids_removidos).
    Se versao <= lote.versao_cozinha (snapshot antigo/igual válido), retorna aplicar=False.
    """
    if not isinstance(snapshot, dict):
        raise ErroValidacao("Snapshot da cozinha deve ser um objeto JSON.")

    lote_id_snap = parse_uuid_canonico(snapshot.get("loteId"), "loteId")
    pedido_id_snap = parse_uuid_canonico(snapshot.get("pedidoId"), "pedidoId")
    garcom_id_snap = parse_uuid_canonico(snapshot.get("garcomId"), "garcomId")
    mesa_numero_snap = validar_inteiro_positivo(snapshot.get("mesaNumero"), "mesaNumero")
    criado_em_snap = parse_utc(snapshot.get("criadoEm"), "criadoEm")

    if (
        lote_id_snap != lote.id
        or pedido_id_snap != pedido.id
        or garcom_id_snap != pedido.garcom_id
        or mesa_numero_snap != pedido.mesa_numero
        or criado_em_snap != lote.criado_em.astimezone(timezone.utc)
    ):
        raise ErroValidacao("Snapshot incompatível com os dados imutáveis do lote.")

    status_snap = snapshot.get("status")
    if type(status_snap) is not str or status_snap not in STATUS_COZINHA_VALIDOS:
        raise ErroValidacao("Status do snapshot da cozinha inválido.")
    versao_snap = _validar_versao(snapshot.get("versao"), "versao")

    itens_raw = snapshot.get("itens")
    if not isinstance(itens_raw, list) or not itens_raw:
        raise ErroValidacao("Snapshot deve conter a lista completa de itens do lote.")

    itens_locais = {item.id: item for item in itens_lote}
    ids_vistos: set[UUID] = set()
    removidos_snap: set[UUID] = set()

    for item_raw in itens_raw:
        if not isinstance(item_raw, dict):
            raise ErroValidacao("Item inválido no snapshot da cozinha.")
        item_id = parse_uuid_canonico(item_raw.get("id"), "itens.id")
        if item_id in ids_vistos or item_id not in itens_locais:
            raise ErroValidacao("Conjunto de itens do snapshot difere do lote original.")
        ids_vistos.add(item_id)

        item_local = itens_locais[item_id]
        nome_snap = validar_texto_nao_vazio(item_raw.get("nomeProduto"), "itens.nomeProduto")
        qtd_snap = validar_inteiro_positivo(item_raw.get("quantidade"), "itens.quantidade")
        removido_snap = validar_booleano(item_raw.get("removido"), "itens.removido")
        if nome_snap != item_local.nome_produto or qtd_snap != item_local.quantidade:
            raise ErroValidacao("Snapshot alterou campos imutáveis do item.")
        if removido_snap:
            removidos_snap.add(item_id)

    if ids_vistos != set(itens_locais.keys()):
        raise ErroValidacao("Snapshot incompleto em relação aos itens originais do lote.")

    todos_removidos = len(removidos_snap) == len(itens_locais)
    if status_snap == "cancelado" and not todos_removidos:
        raise ErroValidacao("Status cancelado exige todos os itens removidos.")
    if status_snap != "cancelado" and todos_removidos:
        raise ErroValidacao("Lote com todos os itens removidos deve estar cancelado.")

    if versao_snap <= lote.versao_cozinha:
        return False, status_snap, versao_snap, removidos_snap

    if lote.status == "entregue":
        raise ErroValidacao("Lote já entregue não pode sofrer mutação de preparo.")

    for item_local in itens_lote:
        if item_local.removido and item_local.id not in removidos_snap:
            raise ErroValidacao("Snapshot não pode reativar item já removido.")

    if lote.status == "cancelado" and status_snap != "cancelado":
        raise ErroValidacao("Lote cancelado não pode retornar a estado ativo.")

    if status_snap == "cancelado":
        if lote.status in ("em_preparacao", "pronto"):
            raise ErroValidacao("Lote em preparação ou pronto não pode ser cancelado.")
    elif lote.status in _ORDEM_PREPARO:
        if _ORDEM_PREPARO[status_snap] < _ORDEM_PREPARO[lote.status]:
            raise ErroValidacao("Snapshot não pode regredir o estado de preparo do lote.")

    return True, status_snap, versao_snap, removidos_snap
