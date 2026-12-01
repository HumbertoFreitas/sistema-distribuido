import sqlite3
import time
from pathlib import Path
from unittest.mock import MagicMock, patch
from uuid import UUID, uuid4

import jwt
import psycopg
import pytest
from app.config import Settings
from app.domain.errors import DomainError
from app.domain.models import MAX_CENTAVOS, Produto, validate_fields
from app.infrastructure.auth import decode_token
from app.infrastructure.db import Database, PostgresProdutoRepository

SECRET = 'test-only-secret-with-at-least-sixty-four-characters-for-hmac-tests-12345678'


def token(role='gerente', **claims):
    payload = dict(sub=str(uuid4()), role=role, exp=int(time.time()) + 3600)
    payload.update(claims)
    return jwt.encode(payload, SECRET, algorithm='HS256')


@pytest.mark.parametrize('role', ['garcom', 'cozinha', 'gerente'])
def test_auth_valid(role):
    assert decode_token(token(role), SECRET).role == role


@pytest.mark.parametrize('claims', [
    {'exp': 1}, {'exp': True}, {'exp': '9999999999'}, {'exp': 9999999999.5},
    {'sub': 'invalid'}, {'sub': None}, {'role': 'admin'}, {'role': None},
    {'role': []}, {'exp': None},
])
def test_auth_invalid_claims(claims):
    with pytest.raises(DomainError) as exc:
        decode_token(token(**claims), SECRET)
    assert exc.value.status == 401


@pytest.mark.parametrize('missing', ['sub', 'exp', 'role'])
def test_auth_required(missing):
    payload = dict(sub=str(uuid4()), exp=int(time.time()) + 30, role='gerente')
    del payload[missing]
    with pytest.raises(DomainError):
        decode_token(jwt.encode(payload, SECRET, algorithm='HS256'), SECRET)


@pytest.mark.parametrize('algorithm', ['none', 'HS512'])
def test_auth_algorithm(algorithm):
    encoded = jwt.encode(dict(sub=str(uuid4()), role='gerente', exp=int(time.time()) + 30),
                         '' if algorithm == 'none' else SECRET, algorithm=algorithm)
    with pytest.raises(DomainError):
        decode_token(encoded, SECRET)


def test_auth_signature():
    with pytest.raises(DomainError):
        decode_token(token(), 'wrong-secret-with-thirty-two-characters')


@pytest.mark.parametrize('price', [-1, MAX_CENTAVOS + 1, True, 1.0, '1', None])
def test_domain_price(price):
    with pytest.raises(ValueError):
        Produto(uuid4(), 'Suco', price, True)


def test_domain_normalization():
    assert Produto(uuid4(), ' Suco ', MAX_CENTAVOS, True).nome == 'Suco'
    for fields in ({}, {'id': uuid4()}, {'nome': ' '}, {'disponivel': 1}):
        with pytest.raises(ValueError):
            validate_fields(fields)


def test_sql_idempotence_and_constraints():
    # SQLite executes these portable statements; this is not a PostgreSQL integration test.
    root = Path(__file__).resolve().parents[2]
    migration = (root / 'migrations/001_create_produto.sql').read_text()
    seed = (root / 'seeds/001_seed_produtos.sql').read_text()
    assert 'CREATE TABLE IF NOT EXISTS produto' in migration
    assert 'ON CONFLICT (id) DO NOTHING' in seed
    with sqlite3.connect(':memory:') as connection:
        connection.create_function('btrim', 1, str.strip)
        for _ in range(2):
            connection.executescript(migration)
            connection.executescript(seed)
        rows = connection.execute('SELECT id, preco_centavos, disponivel, ativo FROM produto').fetchall()
        assert len(rows) == 3
        assert sum(row[2] for row in rows) == 2
        assert all(row[3] == 1 and type(row[1]) is int for row in rows)
        assert all(UUID(row[0]) for row in rows)
        for name, price in [(' ', 1), ('X', -1), ('X', MAX_CENTAVOS + 1)]:
            with pytest.raises(sqlite3.IntegrityError):
                connection.execute('INSERT INTO produto VALUES (?, ?, ?, TRUE, TRUE)', (str(uuid4()), name, price))


def test_db_bootstrap_retry_and_readiness():
    settings = Settings('postgresql://test', SECRET, db_connect_max_attempts=3, db_connect_retry_seconds=0)
    database = Database(settings)
    assert database.check_ready() is False
    connection = MagicMock()
    connection.__enter__.return_value = connection
    with patch.object(database, 'connect', side_effect=[psycopg.OperationalError(), connection]), patch('app.infrastructure.db.time.sleep') as sleep:
        database.initialize()
    sleep.assert_called_once_with(0)
    assert database.schema_ready
    statements = [call.args[0] for call in connection.execute.call_args_list]
    assert 'CREATE TABLE' in statements[0] and 'INSERT INTO' in statements[1]
    connection.execute.return_value.fetchall.return_value = [
        {'column_name': name} for name in ('id', 'nome', 'preco_centavos', 'disponivel', 'ativo')]
    with patch.object(database, 'connect', return_value=connection):
        assert database.check_ready()
    with patch.object(database, 'connect', side_effect=psycopg.OperationalError()):
        assert not database.check_ready()
        with pytest.raises(psycopg.OperationalError):
            database.initialize()
    assert not database.schema_ready


def test_repository_queries_and_atomic_update():
    database = MagicMock()
    connection = database.connect.return_value.__enter__.return_value
    repository = PostgresProdutoRepository(database)
    produto = Produto(uuid4(), "Suco'; DROP TABLE produto;--", MAX_CENTAVOS, True)
    row = dict(id=produto.id, nome=produto.nome, preco_centavos=produto.preco_centavos, disponivel=True, ativo=True)
    connection.execute.return_value.fetchone.return_value = row
    assert repository.create(produto) == produto
    query, params = connection.execute.call_args.args
    assert produto.nome not in query and params[1] == produto.nome
    assert repository.get(produto.id) == produto
    connection.execute.return_value.fetchall.return_value = [row]
    assert repository.list(True) == [produto]
    query, params = connection.execute.call_args.args
    assert 'ORDER BY nome ASC, id ASC' in query and params == (True,)
    repository.update(produto.id, {'nome': 'Novo'})
    assert 'FOR UPDATE' in connection.execute.call_args_list[-2].args[0]
    assert connection.execute.call_args.args[1] == ('Novo', produto.id)
    connection.execute.return_value.fetchone.return_value = {**row, 'ativo': False}
    with pytest.raises(DomainError) as exc:
        repository.update(produto.id, {'nome': 'Novo'})
    assert exc.value.status == 409
    connection.execute.return_value.fetchone.return_value = None
    assert repository.get(produto.id) is None
    for operation in [lambda: repository.update(produto.id, {'nome': 'Novo'}), lambda: repository.deactivate(produto.id)]:
        with pytest.raises(DomainError) as exc:
            operation()
        assert exc.value.status == 404


def test_settings(monkeypatch):
    monkeypatch.setenv('DATABASE_URL', 'postgresql://test')
    monkeypatch.setenv('JWT_SECRET', SECRET)
    settings = Settings.from_env()
    assert (settings.http_port, settings.grpc_port, settings.db_connect_max_attempts, settings.db_connect_retry_seconds) == (8000, 50051, 15, 2.0)
    monkeypatch.setenv('DB_CONNECT_MAX_ATTEMPTS', '0')
    with pytest.raises(ValueError):
        Settings.from_env()
