from unittest.mock import MagicMock
from uuid import UUID, uuid4

import grpc
import psycopg
import pytest
from fastapi.testclient import TestClient

from app.api.app import create_app
from app.config import Settings
from app.domain.errors import DependencyUnavailableError
from app.domain.models import Produto, parse_canonical_uuid
from app.infrastructure.db import Database, PostgresProdutoRepository
from app.infrastructure.grpc import cardapio_pb2, cardapio_pb2_grpc
from tests.integration.test_api_and_grpc import api, headers, assert_error, MemoryRepository
from tests.unit.test_domain_and_auth import SECRET, token

MESSAGE = 'Serviço temporariamente indisponível.'
CANONICAL = 'abcdef01-2345-4678-9abc-def012345678'
NONCANONICAL = [CANONICAL.upper(), CANONICAL.replace('-', ''), '{' + CANONICAL + '}', ' ' + CANONICAL + ' ']


@pytest.mark.parametrize('error_type', [DependencyUnavailableError, psycopg.OperationalError, psycopg.InterfaceError])
def test_rest_database_failure(api, monkeypatch, error_type):
    client, repository, _ = api
    def fail(*args, **kwargs):
        raise error_type() if error_type is DependencyUnavailableError else error_type('secret database host/password')
    monkeypatch.setattr(repository, 'list', fail)
    response = client.get('/api/produtos', headers=headers())
    assert response.status_code == 503
    assert response.json() == {'error': {'code': 'DEPENDENCY_UNAVAILABLE', 'message': MESSAGE}}


@pytest.mark.parametrize('error,code,message', [
    (DependencyUnavailableError(), grpc.StatusCode.UNAVAILABLE, MESSAGE),
    (RuntimeError('secret database host/password'), grpc.StatusCode.INTERNAL, 'Erro interno do servidor.'),
])
def test_grpc_failure(api, monkeypatch, error, code, message):
    _, repository, app = api
    def fail(*args):
        raise error
    monkeypatch.setattr(repository, 'get', fail)
    with grpc.insecure_channel(f'127.0.0.1:{app.state.grpc_port}') as channel:
        stub = cardapio_pb2_grpc.CardapioStub(channel)
        with pytest.raises(grpc.RpcError) as exc:
            stub.ValidarProduto(cardapio_pb2.ValidarProdutoRequest(produto_id=CANONICAL), timeout=3)
        assert exc.value.code() == code
        assert exc.value.details() == message


@pytest.mark.parametrize('value', NONCANONICAL)
def test_noncanonical_uuid_all_transports(api, value):
    client, repository, app = api
    repository.create(Produto(UUID(CANONICAL), 'Suco', 800, True))
    assert_error(client.patch('/api/produtos/' + value, json={'nome': 'Novo'}, headers=headers()), 400, 'VALIDATION_ERROR')
    assert_error(client.delete('/api/produtos/' + value, headers=headers()), 400, 'VALIDATION_ERROR')
    assert_error(client.get('/api/produtos', headers={'Authorization': 'Bearer ' + token(sub=value)}), 401, 'UNAUTHORIZED')
    with grpc.insecure_channel(f'127.0.0.1:{app.state.grpc_port}') as channel:
        with pytest.raises(grpc.RpcError) as exc:
            cardapio_pb2_grpc.CardapioStub(channel).ValidarProduto(
                cardapio_pb2.ValidarProdutoRequest(produto_id=value), timeout=3)
        assert exc.value.code() == grpc.StatusCode.INVALID_ARGUMENT


@pytest.mark.parametrize('value', [None, 12, UUID(CANONICAL), *NONCANONICAL])
def test_parser_rejects_noncanonical(value):
    with pytest.raises(ValueError):
        parse_canonical_uuid(value)


def test_parser_accepts_canonical():
    assert parse_canonical_uuid(CANONICAL) == UUID(CANONICAL)


@pytest.mark.parametrize('underlying', [False, True])
def test_readiness_detects_stopped_server(api, underlying):
    client, _, app = api
    assert client.get('/ready').status_code == 200
    server = app.state.grpc_server
    (server._server if underlying else server).stop(0).wait()
    assert client.get('/ready').status_code == 503
    assert not server.is_running()
    assert client.get('/health').status_code == 200


@pytest.mark.parametrize('missing', ['id', 'nome', 'preco_centavos', 'disponivel', 'ativo'])
def test_schema_readiness(missing):
    database = Database(Settings('unused', SECRET))
    database.schema_ready = True
    connection = MagicMock()
    connection.__enter__.return_value = connection
    database.connect = MagicMock(return_value=connection)
    columns = {'id', 'nome', 'preco_centavos', 'disponivel', 'ativo'}
    connection.execute.return_value.fetchall.return_value = [{'column_name': c} for c in columns]
    app = create_app(MemoryRepository(), database.check_ready, grpc_port=0,
                     settings=Settings('unused', SECRET, grpc_host='127.0.0.1'))
    with TestClient(app) as client:
        assert client.get('/ready').status_code == 200
        connection.execute.return_value.fetchall.return_value = [{'column_name': c} for c in columns - {missing}]
        assert client.get('/ready').status_code == 503
        query = connection.execute.call_args.args[0]
        assert 'information_schema.columns' in query
        assert 'table_schema = current_schema()' in query


@pytest.mark.parametrize('error_type', [psycopg.OperationalError, psycopg.InterfaceError])
@pytest.mark.parametrize('stage', ['connect', 'execute', 'fetch', 'commit'])
@pytest.mark.parametrize('method', ['list', 'get', 'create', 'update', 'deactivate'])
def test_repository_translates_database_errors(error_type, stage, method):
    database = MagicMock()
    context = database.connect.return_value
    connection = context.__enter__.return_value
    product = Produto(uuid4(), 'Suco', 100, True)
    row = vars(product)
    connection.execute.return_value.fetchone.return_value = row
    connection.execute.return_value.fetchall.return_value = [row]
    error = error_type('secret host/password')
    if stage == 'connect':
        database.connect.side_effect = error
    elif stage == 'execute':
        connection.execute.side_effect = error
    elif stage == 'fetch':
        connection.execute.return_value.fetchone.side_effect = error
        connection.execute.return_value.fetchall.side_effect = error
    else:
        context.__exit__.side_effect = error
    args = {'list': (), 'get': (product.id,), 'create': (product,),
            'update': (product.id, {'nome': 'Novo'}), 'deactivate': (product.id,)}
    with pytest.raises(DependencyUnavailableError) as exc:
        getattr(PostgresProdutoRepository(database), method)(*args[method])
    assert str(exc.value) == MESSAGE
    assert exc.value.__suppress_context__


@pytest.mark.parametrize('error_type', [psycopg.OperationalError, psycopg.InterfaceError])
def test_grpc_real_repository_database_failure(error_type):
    database = MagicMock()
    database.connect.side_effect = error_type('secret host/password')
    app = create_app(PostgresProdutoRepository(database), grpc_port=0,
                     settings=Settings('unused', SECRET, grpc_host='127.0.0.1'))
    with TestClient(app):
        with grpc.insecure_channel(f'127.0.0.1:{app.state.grpc_port}') as channel:
            with pytest.raises(grpc.RpcError) as exc:
                cardapio_pb2_grpc.CardapioStub(channel).ValidarProduto(
                    cardapio_pb2.ValidarProdutoRequest(produto_id=CANONICAL), timeout=3)
            assert exc.value.code() == grpc.StatusCode.UNAVAILABLE
            assert exc.value.details() == MESSAGE
