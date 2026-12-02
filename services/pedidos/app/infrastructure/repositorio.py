import json
import time
from datetime import datetime, timezone
from functools import wraps
from pathlib import Path
from uuid import UUID, uuid4

import psycopg
from psycopg.errors import UniqueViolation
from psycopg.rows import dict_row

from app.domain.errors import (
    ErroDependenciaIndisponivel,
    ErroEstadoInvalido,
    ErroMesaOcupada,
    ErroNaoEncontrado,
)
from app.domain.models import (
    ItemPedido,
    Lote,
    Mesa,
    Pedido,
    calcular_total_centavos,
    formatar_utc,
    validar_snapshot_cozinha,
    validar_transicao_entrega,
    verificar_pode_encerrar,
)
from app.infrastructure.auth import (
    Identidade,
    exigir_titular_garcom,
    exigir_titular_ou_gerente,
)
from app.infrastructure.grpc.client import ProdutoValidado

SERVICE_ROOT = Path(__file__).resolve().parents[2]
_TABELAS_OBRIGATORIAS = frozenset({"mesa", "pedido", "lote", "item_pedido", "evento_pendente"})


def _tratar_erro_conexao(operacao):
    @wraps(operacao)
    def envoltorio(*args, **kwargs):
        try:
            return operacao(*args, **kwargs)
        except (psycopg.OperationalError, psycopg.InterfaceError):
            raise ErroDependenciaIndisponivel(
                "Persistência temporariamente indisponível."
            ) from None

    return envoltorio


class RepositorioPedidos:
    """Repositório PostgreSQL transacional do serviço Pedidos."""

    def __init__(self, database_url: str) -> None:
        self._database_url = database_url
        self._esquema_pronto = False

    def _conectar(self):
        return psycopg.connect(self._database_url, row_factory=dict_row, connect_timeout=5)

    def inicializar(self, max_attempts: int = 15, retry_seconds: float = 2.0) -> None:
        self._esquema_pronto = False
        conexao = None
        for tentativa in range(max_attempts):
            try:
                conexao = self._conectar()
                break
            except psycopg.OperationalError:
                if tentativa + 1 == max_attempts:
                    raise
                time.sleep(retry_seconds)
        assert conexao is not None
        with conexao:
            for pasta in ("migrations", "seeds"):
                for arquivo in sorted((SERVICE_ROOT / pasta).glob("*.sql")):
                    conexao.execute(arquivo.read_text(encoding="utf-8"))
        self._esquema_pronto = True

    def verificar_pronto(self) -> bool:
        try:
            with self._conectar() as conn:
                rows = conn.execute(
                    "SELECT table_name FROM information_schema.tables "
                    "WHERE table_schema = current_schema()"
                ).fetchall()
                existentes = {row["table_name"] for row in rows}
                return _TABELAS_OBRIGATORIAS <= existentes
        except psycopg.Error:
            return False

    @_tratar_erro_conexao
    def listar_mesas(self, identidade: Identidade) -> list[Mesa]:
        with self._conectar() as conn:
            rows = conn.execute(
                """
                SELECT m.id, m.numero, m.ativa,
                       p.id AS pedido_id, p.garcom_id AS garcom_id
                FROM mesa m
                LEFT JOIN pedido p ON p.mesa_id = m.id AND p.finalizado_em IS NULL
                WHERE (%s = 'gerente' OR m.ativa = TRUE)
                ORDER BY m.numero ASC, m.id ASC
                """,
                (identidade.role,),
            ).fetchall()
        mesas: list[Mesa] = []
        for row in rows:
            pedido_id = row["pedido_id"]
            ocupada = pedido_id is not None
            visivel_pedido_id: UUID | None = None
            if ocupada and (identidade.role == "gerente" or row["garcom_id"] == identidade.sub):
                visivel_pedido_id = pedido_id
            mesas.append(
                Mesa(
                    id=row["id"],
                    numero=row["numero"],
                    ativa=row["ativa"],
                    ocupada=ocupada,
                    pedido_id=visivel_pedido_id,
                )
            )
        return mesas

    @_tratar_erro_conexao
    def criar_mesa(self, numero: int) -> Mesa:
        mesa_id = uuid4()
        try:
            with self._conectar() as conn:
                row = conn.execute(
                    "INSERT INTO mesa (id, numero, ativa) VALUES (%s, %s, TRUE) RETURNING id, numero, ativa",
                    (mesa_id, numero),
                ).fetchone()
        except UniqueViolation:
            raise ErroEstadoInvalido("Número de mesa já cadastrado.") from None
        return Mesa(id=row["id"], numero=row["numero"], ativa=row["ativa"], ocupada=False, pedido_id=None)

    @_tratar_erro_conexao
    def atualizar_mesa(
        self,
        mesa_id: UUID,
        numero: int | None = None,
        ativa: bool | None = None,
    ) -> Mesa:
        with self._conectar() as conn:
            row = conn.execute(
                "SELECT id, numero, ativa FROM mesa WHERE id = %s FOR UPDATE",
                (mesa_id,),
            ).fetchone()
            if row is None:
                raise ErroNaoEncontrado("Mesa não encontrada.")
            aberta = conn.execute(
                "SELECT id FROM pedido WHERE mesa_id = %s AND finalizado_em IS NULL",
                (mesa_id,),
            ).fetchone()
            ocupada = aberta is not None
            if ocupada and (
                (ativa is False) or (numero is not None and numero != row["numero"])
            ):
                raise ErroEstadoInvalido("Mesa ocupada não pode ser desativada ou renumerada.")
            novo_numero = numero if numero is not None else row["numero"]
            nova_ativa = ativa if ativa is not None else row["ativa"]
            try:
                atualizada = conn.execute(
                    "UPDATE mesa SET numero = %s, ativa = %s WHERE id = %s RETURNING id, numero, ativa",
                    (novo_numero, nova_ativa, mesa_id),
                ).fetchone()
            except UniqueViolation:
                raise ErroEstadoInvalido("Número de mesa já cadastrado.") from None
        return Mesa(
            id=atualizada["id"],
            numero=atualizada["numero"],
            ativa=atualizada["ativa"],
            ocupada=ocupada,
            pedido_id=aberta["id"] if aberta is not None else None,
        )

    @_tratar_erro_conexao
    def desativar_mesa(self, mesa_id: UUID) -> None:
        with self._conectar() as conn:
            row = conn.execute(
                "SELECT id, ativa FROM mesa WHERE id = %s FOR UPDATE",
                (mesa_id,),
            ).fetchone()
            if row is None:
                raise ErroNaoEncontrado("Mesa não encontrada.")
            aberta = conn.execute(
                "SELECT id FROM pedido WHERE mesa_id = %s AND finalizado_em IS NULL",
                (mesa_id,),
            ).fetchone()
            if aberta is not None:
                raise ErroEstadoInvalido("Mesa ocupada não pode ser desativada.")
            if row["ativa"]:
                conn.execute("UPDATE mesa SET ativa = FALSE WHERE id = %s", (mesa_id,))

    @_tratar_erro_conexao
    def abrir_pedido(self, mesa_id: UUID, garcom_id: UUID) -> Pedido:
        pedido_id = uuid4()
        agora = datetime.now(timezone.utc)
        with self._conectar() as conn:
            mesa = conn.execute(
                "SELECT id, numero, ativa FROM mesa WHERE id = %s FOR UPDATE",
                (mesa_id,),
            ).fetchone()
            if mesa is None:
                raise ErroNaoEncontrado("Mesa não encontrada.")
            if not mesa["ativa"]:
                raise ErroEstadoInvalido("Mesa desativada não pode abrir comanda.")
            try:
                conn.execute(
                    """
                    INSERT INTO pedido (id, mesa_id, mesa_numero, garcom_id, criado_em, finalizado_em)
                    VALUES (%s, %s, %s, %s, %s, NULL)
                    """,
                    (pedido_id, mesa_id, mesa["numero"], garcom_id, agora),
                )
            except UniqueViolation:
                raise ErroMesaOcupada("Mesa já possui comanda aberta.") from None
            return self._carregar_pedido(conn, pedido_id)

    @_tratar_erro_conexao
    def listar_pedidos(self, identidade: Identidade) -> list[Pedido]:
        with self._conectar() as conn:
            if identidade.role == "gerente":
                rows = conn.execute(
                    "SELECT id FROM pedido ORDER BY criado_em ASC, id ASC"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id FROM pedido WHERE garcom_id = %s ORDER BY criado_em ASC, id ASC",
                    (identidade.sub,),
                ).fetchall()
            return [self._carregar_pedido(conn, row["id"]) for row in rows]

    @_tratar_erro_conexao
    def obter_pedido(self, pedido_id: UUID) -> Pedido:
        with self._conectar() as conn:
            return self._carregar_pedido(conn, pedido_id)

    @_tratar_erro_conexao
    def verificar_pedido_aberto_para_adicao(self, pedido_id: UUID, identidade: Identidade) -> None:
        with self._conectar() as conn:
            row = conn.execute(
                "SELECT garcom_id, finalizado_em FROM pedido WHERE id = %s",
                (pedido_id,),
            ).fetchone()
        if row is None:
            raise ErroNaoEncontrado("Comanda não encontrada.")
        exigir_titular_garcom(identidade, row["garcom_id"])
        if row["finalizado_em"] is not None:
            raise ErroEstadoInvalido("Comanda finalizada não aceita novos itens.")

    @_tratar_erro_conexao
    def adicionar_item(
        self,
        pedido_id: UUID,
        identidade: Identidade,
        produto: ProdutoValidado,
        quantidade: int,
    ) -> ItemPedido:
        item_id = uuid4()
        with self._conectar() as conn:
            row = conn.execute(
                "SELECT id, garcom_id, finalizado_em FROM pedido WHERE id = %s FOR UPDATE",
                (pedido_id,),
            ).fetchone()
            if row is None:
                raise ErroNaoEncontrado("Comanda não encontrada.")
            exigir_titular_garcom(identidade, row["garcom_id"])
            if row["finalizado_em"] is not None:
                raise ErroEstadoInvalido("Comanda finalizada não aceita novos itens.")

            itens_existentes = self._carregar_itens_pedido(conn, pedido_id)
            calcular_total_centavos(
                itens_existentes,
                adicional_centavos=produto.preco_centavos * quantidade,
            )

            inserido = conn.execute(
                """
                INSERT INTO item_pedido (
                    id, pedido_id, lote_id, produto_id, nome_produto,
                    quantidade, preco_unitario_centavos, removido
                )
                VALUES (%s, %s, NULL, %s, %s, %s, %s, FALSE)
                RETURNING id, pedido_id, lote_id, produto_id, nome_produto,
                          quantidade, preco_unitario_centavos, removido
                """,
                (
                    item_id,
                    pedido_id,
                    produto.produto_id,
                    produto.nome,
                    quantidade,
                    produto.preco_centavos,
                ),
            ).fetchone()
        return self._mapear_item(inserido)

    @_tratar_erro_conexao
    def preparar_retirada_item(
        self,
        pedido_id: UUID,
        item_id: UUID,
        identidade: Identidade,
    ) -> tuple[str, UUID | None]:
        with self._conectar() as conn:
            pedido_row = conn.execute(
                "SELECT id, garcom_id, finalizado_em FROM pedido WHERE id = %s FOR UPDATE",
                (pedido_id,),
            ).fetchone()
            if pedido_row is None:
                raise ErroNaoEncontrado("Comanda não encontrada.")
            exigir_titular_garcom(identidade, pedido_row["garcom_id"])

            item_row = conn.execute(
                "SELECT id, lote_id, removido FROM item_pedido WHERE id = %s AND pedido_id = %s FOR UPDATE",
                (item_id, pedido_id),
            ).fetchone()
            if item_row is None:
                raise ErroNaoEncontrado("Item não encontrado na comanda.")
            if item_row["removido"]:
                return "ja_removido", item_row["lote_id"]
            if pedido_row["finalizado_em"] is not None:
                raise ErroEstadoInvalido("Comanda finalizada não permite novas retiradas.")
            if item_row["lote_id"] is None:
                conn.execute("UPDATE item_pedido SET removido = TRUE WHERE id = %s", (item_id,))
                return "rascunho_removido", None
            return "lote_confirmado", item_row["lote_id"]

    @_tratar_erro_conexao
    def aplicar_snapshot_cozinha(self, lote_id: UUID, snapshot: dict[str, object]) -> bool:
        with self._conectar() as conn:
            lote_row = conn.execute(
                """
                SELECT l.id, l.pedido_id, l.status, l.versao_cozinha, l.criado_em,
                       EXISTS (
                           SELECT 1 FROM evento_pendente e
                           WHERE e.lote_id = l.id AND e.tipo = 'pedido.criado' AND e.publicado_em IS NULL
                       ) AS envio_pendente
                FROM lote l
                WHERE l.id = %s
                FOR UPDATE
                """,
                (lote_id,),
            ).fetchone()
            if lote_row is None:
                raise ErroNaoEncontrado("Lote não encontrado.")

            pedido = self._carregar_pedido(conn, lote_row["pedido_id"])
            lote = self._mapear_lote(lote_row)
            itens_lote = [item for item in pedido.itens if item.lote_id == lote_id]

            aplicar, novo_status, nova_versao, removidos_ids = validar_snapshot_cozinha(
                lote=lote,
                itens_lote=itens_lote,
                pedido=pedido,
                snapshot=snapshot,
            )
            if not aplicar:
                return False

            conn.execute(
                "UPDATE lote SET status = %s, versao_cozinha = %s WHERE id = %s",
                (novo_status, nova_versao, lote_id),
            )
            if removidos_ids:
                conn.execute(
                    "UPDATE item_pedido SET removido = TRUE WHERE lote_id = %s AND id = ANY(%s)",
                    (lote_id, list(removidos_ids)),
                )
            return True

    @_tratar_erro_conexao
    def confirmar_lote(
        self,
        pedido_id: UUID,
        lote_id: UUID,
        identidade: Identidade,
    ) -> tuple[Lote, bool]:
        agora = datetime.now(timezone.utc)
        with self._conectar() as conn:
            pedido_row = conn.execute(
                "SELECT id, mesa_numero, garcom_id, finalizado_em FROM pedido WHERE id = %s FOR UPDATE",
                (pedido_id,),
            ).fetchone()
            if pedido_row is None:
                raise ErroNaoEncontrado("Comanda não encontrada.")
            exigir_titular_garcom(identidade, pedido_row["garcom_id"])

            lote_existente = self._carregar_lote_locked(conn, lote_id)
            if lote_existente is not None:
                if lote_existente.pedido_id != pedido_id:
                    raise ErroEstadoInvalido("Identificador de lote pertence a outra comanda.")
                return lote_existente, False

            if pedido_row["finalizado_em"] is not None:
                raise ErroEstadoInvalido("Comanda finalizada não aceita novos lotes.")

            rascunhos = conn.execute(
                """
                SELECT id, nome_produto, quantidade
                FROM item_pedido
                WHERE pedido_id = %s AND lote_id IS NULL AND removido = FALSE
                ORDER BY id ASC
                FOR UPDATE
                """,
                (pedido_id,),
            ).fetchall()
            if not rascunhos:
                raise ErroEstadoInvalido("Não há itens novos em rascunho para confirmar.")

            conn.execute(
                """
                INSERT INTO lote (id, pedido_id, status, versao_cozinha, criado_em)
                VALUES (%s, %s, 'aguardando_preparacao', 0, %s)
                """,
                (lote_id, pedido_id, agora),
            )
            item_ids = [row["id"] for row in rascunhos]
            conn.execute(
                "UPDATE item_pedido SET lote_id = %s WHERE id = ANY(%s)",
                (lote_id, item_ids),
            )

            event_id = uuid4()
            payload = {
                "eventId": str(event_id),
                "tipo": "pedido.criado",
                "ocorridoEm": formatar_utc(agora),
                "pedidoId": str(pedido_id),
                "loteId": str(lote_id),
                "mesaNumero": pedido_row["mesa_numero"],
                "garcomId": str(pedido_row["garcom_id"]),
                "versao": 0,
                "status": "aguardando_preparacao",
                "criadoEm": formatar_utc(agora),
                "itens": [
                    {
                        "id": str(row["id"]),
                        "nomeProduto": row["nome_produto"],
                        "quantidade": row["quantidade"],
                        "removido": False,
                    }
                    for row in rascunhos
                ],
            }
            conn.execute(
                """
                INSERT INTO evento_pendente (event_id, lote_id, tipo, payload, publicado_em, criado_em)
                VALUES (%s, %s, 'pedido.criado', %s::jsonb, NULL, %s)
                """,
                (event_id, lote_id, json.dumps(payload), agora),
            )
            lote_criado = self._carregar_lote_locked(conn, lote_id)
            assert lote_criado is not None
            return lote_criado, True

    @_tratar_erro_conexao
    def obter_lote(self, lote_id: UUID) -> Lote | None:
        with self._conectar() as conn:
            row = conn.execute(
                """
                SELECT l.id, l.pedido_id, l.status, l.versao_cozinha, l.criado_em,
                       EXISTS (
                           SELECT 1 FROM evento_pendente e
                           WHERE e.lote_id = l.id AND e.tipo = 'pedido.criado' AND e.publicado_em IS NULL
                       ) AS envio_pendente
                FROM lote l
                WHERE l.id = %s
                """,
                (lote_id,),
            ).fetchone()
        return self._mapear_lote(row) if row is not None else None

    @_tratar_erro_conexao
    def registrar_entrega_lote(
        self,
        pedido_id: UUID,
        lote_id: UUID,
        identidade: Identidade,
    ) -> Lote:
        with self._conectar() as conn:
            pedido_row = conn.execute(
                "SELECT id, garcom_id FROM pedido WHERE id = %s FOR UPDATE",
                (pedido_id,),
            ).fetchone()
            if pedido_row is None:
                raise ErroNaoEncontrado("Comanda não encontrada.")
            exigir_titular_garcom(identidade, pedido_row["garcom_id"])

            lote_row = conn.execute(
                """
                SELECT l.id, l.pedido_id, l.status, l.versao_cozinha, l.criado_em,
                       EXISTS (
                           SELECT 1 FROM evento_pendente e
                           WHERE e.lote_id = l.id AND e.tipo = 'pedido.criado' AND e.publicado_em IS NULL
                       ) AS envio_pendente
                FROM lote l
                WHERE l.id = %s AND l.pedido_id = %s
                FOR UPDATE
                """,
                (lote_id, pedido_id),
            ).fetchone()
            if lote_row is None:
                raise ErroNaoEncontrado("Lote não encontrado na comanda.")
            lote = self._mapear_lote(lote_row)
            if validar_transicao_entrega(lote):
                conn.execute(
                    "UPDATE lote SET status = 'entregue' WHERE id = %s",
                    (lote_id,),
                )
                return Lote(
                    id=lote.id,
                    pedido_id=lote.pedido_id,
                    status="entregue",
                    versao_cozinha=lote.versao_cozinha,
                    criado_em=lote.criado_em,
                    envio_pendente=lote.envio_pendente,
                )
            return lote

    @_tratar_erro_conexao
    def encerrar_pedido(self, pedido_id: UUID, identidade: Identidade) -> Pedido:
        agora = datetime.now(timezone.utc)
        with self._conectar() as conn:
            pedido_row = conn.execute(
                "SELECT id, garcom_id FROM pedido WHERE id = %s FOR UPDATE",
                (pedido_id,),
            ).fetchone()
            if pedido_row is None:
                raise ErroNaoEncontrado("Comanda não encontrada.")
            exigir_titular_ou_gerente(identidade, pedido_row["garcom_id"])

            pedido = self._carregar_pedido(conn, pedido_id)
            if verificar_pode_encerrar(pedido):
                conn.execute(
                    "UPDATE pedido SET finalizado_em = %s WHERE id = %s",
                    (agora, pedido_id),
                )
                return self._carregar_pedido(conn, pedido_id)
            return pedido

    @_tratar_erro_conexao
    def listar_eventos_pendentes(self, lote_id: UUID | None = None) -> list[dict[str, object]]:
        with self._conectar() as conn:
            if lote_id is None:
                rows = conn.execute(
                    """
                    SELECT event_id, lote_id, tipo, payload, criado_em
                    FROM evento_pendente
                    WHERE publicado_em IS NULL
                    ORDER BY criado_em ASC, event_id ASC
                    """
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT event_id, lote_id, tipo, payload, criado_em
                    FROM evento_pendente
                    WHERE lote_id = %s AND publicado_em IS NULL
                    ORDER BY criado_em ASC, event_id ASC
                    """,
                    (lote_id,),
                ).fetchall()
        return list(rows)

    @_tratar_erro_conexao
    def marcar_evento_publicado(self, event_id: UUID) -> None:
        agora = datetime.now(timezone.utc)
        with self._conectar() as conn:
            conn.execute(
                "UPDATE evento_pendente SET publicado_em = %s WHERE event_id = %s AND publicado_em IS NULL",
                (agora, event_id),
            )

    def _carregar_pedido(self, conn, pedido_id: UUID) -> Pedido:
        row = conn.execute(
            """
            SELECT id, mesa_id, mesa_numero, garcom_id, criado_em, finalizado_em
            FROM pedido
            WHERE id = %s
            """,
            (pedido_id,),
        ).fetchone()
        if row is None:
            raise ErroNaoEncontrado("Comanda não encontrada.")

        itens = tuple(self._carregar_itens_pedido(conn, pedido_id))
        lotes_rows = conn.execute(
            """
            SELECT l.id, l.pedido_id, l.status, l.versao_cozinha, l.criado_em,
                   EXISTS (
                       SELECT 1 FROM evento_pendente e
                       WHERE e.lote_id = l.id AND e.tipo = 'pedido.criado' AND e.publicado_em IS NULL
                   ) AS envio_pendente
            FROM lote l
            WHERE l.pedido_id = %s
            ORDER BY l.criado_em ASC, l.id ASC
            """,
            (pedido_id,),
        ).fetchall()
        lotes = tuple(self._mapear_lote(l_row) for l_row in lotes_rows)

        return Pedido(
            id=row["id"],
            mesa_id=row["mesa_id"],
            mesa_numero=row["mesa_numero"],
            garcom_id=row["garcom_id"],
            criado_em=row["criado_em"],
            finalizado_em=row["finalizado_em"],
            itens=itens,
            lotes=lotes,
        )

    def _carregar_itens_pedido(self, conn, pedido_id: UUID) -> list[ItemPedido]:
        rows = conn.execute(
            """
            SELECT id, pedido_id, lote_id, produto_id, nome_produto,
                   quantidade, preco_unitario_centavos, removido
            FROM item_pedido
            WHERE pedido_id = %s
            ORDER BY id ASC
            """,
            (pedido_id,),
        ).fetchall()
        return [self._mapear_item(row) for row in rows]

    def _carregar_lote_locked(self, conn, lote_id: UUID) -> Lote | None:
        row = conn.execute(
            """
            SELECT l.id, l.pedido_id, l.status, l.versao_cozinha, l.criado_em,
                   EXISTS (
                       SELECT 1 FROM evento_pendente e
                       WHERE e.lote_id = l.id AND e.tipo = 'pedido.criado' AND e.publicado_em IS NULL
                   ) AS envio_pendente
            FROM lote l
            WHERE l.id = %s
            FOR UPDATE
            """,
            (lote_id,),
        ).fetchone()
        return self._mapear_lote(row) if row is not None else None

    @staticmethod
    def _mapear_item(row: dict[str, object]) -> ItemPedido:
        return ItemPedido(
            id=row["id"],
            pedido_id=row["pedido_id"],
            lote_id=row["lote_id"],
            produto_id=row["produto_id"],
            nome_produto=row["nome_produto"],
            quantidade=row["quantidade"],
            preco_unitario_centavos=row["preco_unitario_centavos"],
            removido=row["removido"],
        )

    @staticmethod
    def _mapear_lote(row: dict[str, object]) -> Lote:
        return Lote(
            id=row["id"],
            pedido_id=row["pedido_id"],
            status=row["status"],
            versao_cozinha=row["versao_cozinha"],
            criado_em=row["criado_em"],
            envio_pendente=bool(row["envio_pendente"]),
        )
