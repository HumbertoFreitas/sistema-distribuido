import time
from functools import wraps
from pathlib import Path
import psycopg
from psycopg.rows import dict_row
from psycopg import sql
from app.domain.errors import DependencyUnavailableError, InvalidState, NotFound
from app.domain.models import Produto, validate_fields

SERVICE_ROOT = Path(__file__).resolve().parents[2]


class Database:
    def __init__(self, settings):
        self.settings = settings
        self.schema_ready = False

    def connect(self):
        return psycopg.connect(self.settings.database_url, row_factory=dict_row, connect_timeout=5)

    def initialize(self):
        self.schema_ready = False
        for attempt in range(self.settings.db_connect_max_attempts):
            try:
                connection = self.connect()
                break
            except psycopg.OperationalError:
                if attempt + 1 == self.settings.db_connect_max_attempts:
                    raise
                time.sleep(self.settings.db_connect_retry_seconds)
        with connection:
            for directory in ('migrations', 'seeds'):
                for path in sorted((SERVICE_ROOT / directory).glob('*.sql')):
                    connection.execute(path.read_text(encoding='utf-8'))
        self.schema_ready = True

    def check_ready(self):
        if not self.schema_ready:
            return False
        try:
            with self.connect() as connection:
                rows = connection.execute(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = current_schema() AND table_name = 'produto'"
                ).fetchall()
                return {'id', 'nome', 'preco_centavos', 'disponivel', 'ativo'} <= {
                    row['column_name'] for row in rows
                }
        except psycopg.Error:
            return False


def dependency_errors(operation):
    @wraps(operation)
    def wrapped(*args, **kwargs):
        try:
            return operation(*args, **kwargs)
        except (psycopg.OperationalError, psycopg.InterfaceError):
            raise DependencyUnavailableError() from None
    return wrapped


class PostgresProdutoRepository:
    def __init__(self, database):
        self.database = database

    @dependency_errors
    def list(self, only_available=False):
        with self.database.connect() as connection:
            rows = connection.execute(
                'SELECT * FROM produto WHERE (%s = FALSE OR (ativo AND disponivel)) ORDER BY nome ASC, id ASC',
                (only_available,),
            ).fetchall()
            return [Produto(**row) for row in rows]

    @dependency_errors
    def get(self, produto_id):
        with self.database.connect() as connection:
            row = connection.execute('SELECT * FROM produto WHERE id = %s', (produto_id,)).fetchone()
            return Produto(**row) if row else None

    @dependency_errors
    def create(self, produto):
        with self.database.connect() as connection:
            row = connection.execute(
                'INSERT INTO produto (id, nome, preco_centavos, disponivel, ativo) VALUES (%s,%s,%s,%s,%s) RETURNING *',
                (produto.id, produto.nome, produto.preco_centavos, produto.disponivel, produto.ativo),
            ).fetchone()
            return Produto(**row)

    @dependency_errors
    def update(self, produto_id, fields):
        fields = validate_fields(fields)
        with self.database.connect() as connection:
            row = connection.execute('SELECT * FROM produto WHERE id = %s FOR UPDATE', (produto_id,)).fetchone()
            if row is None:
                raise NotFound()
            if not row['ativo']:
                raise InvalidState()
            assignments = sql.SQL(', ').join(sql.SQL('{} = %s').format(sql.Identifier(key)) for key in fields)
            query = sql.SQL('UPDATE produto SET {} WHERE id = %s RETURNING *').format(assignments)
            row = connection.execute(query, (*fields.values(), produto_id)).fetchone()
            return Produto(**row)

    @dependency_errors
    def deactivate(self, produto_id):
        with self.database.connect() as connection:
            row = connection.execute(
                'UPDATE produto SET ativo = FALSE, disponivel = FALSE WHERE id = %s RETURNING id', (produto_id,),
            ).fetchone()
            if row is None:
                raise NotFound()
