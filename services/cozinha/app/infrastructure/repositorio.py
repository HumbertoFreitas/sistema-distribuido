"""Persistência exclusiva da Cozinha; chamadas de rede ficam fora das transações."""

import os
from contextlib import contextmanager
from pathlib import Path
from typing import Literal
from uuid import UUID

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from app.domain.preparo import (
    ErroPreparo,
    EventoPreparo,
    SnapshotCozinha,
    alterar,
    validar_duplicata,
)


class RepositorioPreparo:
    def __init__(self, dsn: str):
        self._dsn = dsn

    @contextmanager
    def _conectar(self):
        with psycopg.connect(self._dsn, row_factory=dict_row, connect_timeout=3) as conn:
            conn.execute("SET TIME ZONE 'UTC'")
            conn.execute("SET LOCAL lock_timeout = '3s'")
            conn.execute("SET LOCAL statement_timeout = '5s'")
            yield conn

    def migrar(self) -> None:
        sql = Path(__file__).resolve().parents[2] / "migrations/001_preparo.sql"
        with self._conectar() as conn:
            conn.execute(sql.read_text(encoding="utf-8"))

    @staticmethod
    def _carregar(conn, lote_id: UUID) -> SnapshotCozinha | None:
        lote = conn.execute(
            'SELECT id AS "loteId", pedido_id AS "pedidoId", mesa_numero AS "mesaNumero", '
            'garcom_id AS "garcomId", status, versao, criado_em AS "criadoEm" '
            'FROM lote_preparo WHERE id = %s FOR UPDATE', (lote_id,)
        ).fetchone()
        if lote is None:
            return None
        itens = conn.execute(
            'SELECT id, nome_produto AS "nomeProduto", quantidade, removido '
            'FROM item_preparo WHERE lote_id = %s ORDER BY id', (lote_id,)
        ).fetchall()
        return SnapshotCozinha.model_validate({**lote, "itens": itens})

    def receber(self, evento: EventoPreparo) -> SnapshotCozinha:
        if evento.tipo != "pedido.criado":
            raise ValueError("Cozinha recebe somente pedido.criado.")
        inicial = evento.snapshot()
        with self._conectar() as conn:
            inserido = conn.execute(
                'INSERT INTO lote_preparo '
                '(id, pedido_id, mesa_numero, garcom_id, status, versao, criado_em) '
                'VALUES (%s, %s, %s, %s, %s, %s, %s) '
                'ON CONFLICT (id) DO NOTHING RETURNING id',
                (inicial.loteId, inicial.pedidoId, inicial.mesaNumero, inicial.garcomId,
                 inicial.status, inicial.versao, inicial.criadoEm),
            ).fetchone()
            if inserido:
                with conn.cursor() as cursor:
                    cursor.executemany(
                        'INSERT INTO item_preparo '
                        '(id, lote_id, nome_produto, quantidade, removido) '
                        'VALUES (%s, %s, %s, %s, %s)',
                        [(i.id, inicial.loteId, i.nomeProduto, i.quantidade, i.removido)
                         for i in inicial.itens],
                    )
                return inicial
            atual = self._carregar(conn, inicial.loteId)
            validar_duplicata(atual, evento)
            return atual

    def alterar(
        self, lote_id: UUID, acao: Literal["iniciar", "finalizar", "retirar"],
        item_id: UUID | None = None,
    ) -> SnapshotCozinha:
        with self._conectar() as conn:
            atual = self._carregar(conn, lote_id)
            if atual is None:
                if acao == "retirar":
                    raise ErroPreparo(409, "INVALID_STATE", "Lote ainda não recebido; consulte novamente.")
                raise ErroPreparo(404, "NOT_FOUND", "Lote não encontrado.")
            novo, evento = alterar(atual, acao, item_id)
            if evento is not None:
                conn.execute(
                    'UPDATE lote_preparo SET status = %s, versao = %s WHERE id = %s',
                    (novo.status, novo.versao, lote_id),
                )
                if acao == "retirar":
                    conn.execute('UPDATE item_preparo SET removido = TRUE WHERE id = %s AND lote_id = %s',
                                 (item_id, lote_id))
                conn.execute(
                    'INSERT INTO evento_pendente '
                    '(event_id, lote_id, tipo, versao, payload, criado_em) '
                    'VALUES (%s, %s, %s, %s, %s, %s)',
                    (evento.eventId, lote_id, evento.tipo, evento.versao,
                     Jsonb(evento.model_dump(mode="json")), evento.ocorridoEm),
                )
            return novo

    def listar(self) -> list[SnapshotCozinha]:
        # Uma única leitura SQL evita misturar estado e itens de commits diferentes.
        with self._conectar() as conn:
            rows = conn.execute(
                'SELECT l.id AS "loteId", l.pedido_id AS "pedidoId", '
                'l.mesa_numero AS "mesaNumero", l.garcom_id AS "garcomId", '
                'l.status, l.versao, l.criado_em AS "criadoEm", '
                "jsonb_agg(jsonb_build_object('id', i.id, 'nomeProduto', i.nome_produto, "
                "'quantidade', i.quantidade, 'removido', i.removido) ORDER BY i.id) AS itens "
                'FROM lote_preparo l JOIN item_preparo i ON i.lote_id = l.id '
                "WHERE l.status <> 'cancelado' GROUP BY l.id ORDER BY l.criado_em, l.id"
            ).fetchall()
            return [SnapshotCozinha.model_validate(row) for row in rows]

    def pendentes(self, lote_id: UUID | None = None) -> list[EventoPreparo]:
        with self._conectar() as conn:
            rows = conn.execute(
                'SELECT payload FROM evento_pendente WHERE publicado_em IS NULL '
                'AND (%s::uuid IS NULL OR lote_id = %s) ORDER BY lote_id, versao',
                (lote_id, lote_id),
            ).fetchall()
            return [EventoPreparo.model_validate(row["payload"]) for row in rows]

    def marcar_publicado(self, event_id: UUID) -> None:
        with self._conectar() as conn:
            conn.execute(
                'UPDATE evento_pendente SET publicado_em = now() '
                'WHERE event_id = %s AND publicado_em IS NULL', (event_id,),
            )

    def verificar_pronto(self) -> None:
        with self._conectar() as conn:
            conn.execute('SELECT l.id, i.id, e.event_id FROM lote_preparo l '
                         'LEFT JOIN item_preparo i ON i.lote_id = l.id '
                         'LEFT JOIN evento_pendente e ON e.lote_id = l.id LIMIT 0')


if __name__ == "__main__":
    RepositorioPreparo(os.environ["DATABASE_URL"]).migrar()
    print("Schema de Cozinha preparado.")
