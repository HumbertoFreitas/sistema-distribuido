from dataclasses import replace
from threading import RLock
from uuid import uuid4

import grpc
import pytest
from fastapi.testclient import TestClient
from app.api.app import create_app
from app.config import Settings
from app.domain.errors import InvalidState, NotFound
from app.domain.models import MAX_CENTAVOS, Produto
from app.infrastructure.grpc import cardapio_pb2, cardapio_pb2_grpc
from tests.unit.test_domain_and_auth import SECRET, token


class MemoryRepository:
    """Test double only; production always uses PostgreSQL."""
    def __init__(self):
        self.products = {}
        self.lock = RLock()

    def list(self, only_available=False):
        with self.lock:
            return sorted((p for p in self.products.values() if not only_available or p.ativo and p.disponivel), key=lambda p: (p.nome, p.id))

    def get(self, produto_id):
        with self.lock:
            return self.products.get(produto_id)

    def create(self, produto):
        with self.lock:
            self.products[produto.id] = produto
            return produto

    def update(self, produto_id, fields):
        with self.lock:
            produto = self.get(produto_id)
            if produto is None:
                raise NotFound()
            if not produto.ativo:
                raise InvalidState()
            return self.create(replace(produto, **fields))

    def deactivate(self, produto_id):
        with self.lock:
            produto = self.get(produto_id)
            if produto is None:
                raise NotFound()
            self.create(replace(produto, ativo=False, disponivel=False))


def headers(role='gerente'):
    return {'Authorization': f'Bearer {token(role)}'}


@pytest.fixture
def api():
    repository = MemoryRepository()
    settings = Settings('unused', SECRET, grpc_host='127.0.0.1')
    app = create_app(repository=repository, readiness_checker=lambda: True, grpc_port=0, settings=settings)
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client, repository, app


def assert_error(response, status, code):
    assert response.status_code == status, response.text
    assert set(response.json()) == {'error'}
    assert response.json()['error']['code'] == code
    assert isinstance(response.json()['error']['message'], str)


@pytest.mark.parametrize('field,value', [
    *[('precoCentavos', value) for value in [-1, MAX_CENTAVOS+1, True, 1.5, 1.0, '800', None]],
    *[('nome', value) for value in ['', '  ', None, 1, True]],
    *[('disponivel', value) for value in [1, 0, 'true', None]],
])
@pytest.mark.parametrize('method', ['POST', 'PATCH'])
def test_strict_validation(api, field, value, method):
    client, repository, _ = api
    produto = repository.create(Produto(uuid4(), 'Suco', 800, True))
    body = dict(nome='Suco', precoCentavos=800, disponivel=True) if method == 'POST' else {}
    body[field] = value
    url = '/api/produtos' + (f'/{produto.id}' if method == 'PATCH' else '')
    assert_error(client.request(method, url, json=body, headers=headers()), 400, 'VALIDATION_ERROR')


def test_invalid_requests(api):
    client, _, _ = api
    for body in [{}, {'nome': 'X'}, {'nome': 'X', 'precoCentavos': 1, 'disponivel': True, 'extra': 1}]:
        assert_error(client.post('/api/produtos', json=body, headers=headers()), 400, 'VALIDATION_ERROR')
    for body in [{}, {'extra': 1}]:
        assert_error(client.patch(f'/api/produtos/{uuid4()}', json=body, headers=headers()), 400, 'VALIDATION_ERROR')
    assert_error(client.post('/api/produtos', content='{', headers={**headers(), 'Content-Type': 'application/json'}), 400, 'VALIDATION_ERROR')
    assert_error(client.patch('/api/produtos/invalid', json={'nome': 'X'}, headers=headers()), 400, 'VALIDATION_ERROR')
    assert_error(client.delete('/api/produtos/invalid', headers=headers()), 400, 'VALIDATION_ERROR')


@pytest.mark.parametrize('role', ['garcom', 'gerente', 'cozinha'])
def test_rbac(api, role):
    client, _, _ = api
    response = client.get('/api/produtos', headers=headers(role))
    assert response.status_code == (403 if role == 'cozinha' else 200)
    for method, path, body in [('POST', '', dict(nome='X', precoCentavos=0, disponivel=True)),
                               ('PATCH', f'/{uuid4()}', {'nome': 'X'}), ('DELETE', f'/{uuid4()}', None)]:
        response = client.request(method, '/api/produtos' + path, json=body, headers=headers(role))
        if role != 'gerente':
            assert_error(response, 403, 'ACCESS_DENIED')
        else:
            assert response.status_code == (201 if method == 'POST' else 404)


@pytest.mark.parametrize('authorization', [None, '', 'Basic abc', 'Bearer invalid', 'Bearer', 'Bearer a b'])
def test_unauthorized(api, authorization):
    client, _, _ = api
    assert_error(client.get('/api/produtos', headers={} if authorization is None else {'Authorization': authorization}), 401, 'UNAUTHORIZED')


def test_crud_and_envelopes(api):
    client, repository, _ = api
    for price in [0, MAX_CENTAVOS]:
        response = client.post('/api/produtos', json=dict(nome=' Suco ', precoCentavos=price, disponivel=True), headers=headers())
        assert response.status_code == 201
        product = response.json()
        assert product == dict(id=product['id'], nome='Suco', precoCentavos=price, disponivel=True, ativo=True)
    path = '/api/produtos/' + product['id']
    response = client.patch(path, json={'disponivel': False}, headers=headers())
    assert response.status_code == 200 and not response.json()['disponivel']
    response = client.patch(path, json={'nome': 'Novo', 'precoCentavos': 100}, headers=headers())
    assert response.json()['nome'] == 'Novo'
    assert len(client.get('/api/produtos', headers=headers('garcom')).json()) == 1
    for _ in range(2):
        response = client.delete(path, headers=headers())
        assert response.status_code == 204 and response.content == b''
    assert_error(client.patch(path, json={'nome': 'X'}, headers=headers()), 409, 'INVALID_STATE')
    assert len(client.get('/api/produtos', headers=headers()).json()) == 2
    assert_error(client.patch(f'/api/produtos/{uuid4()}', json={'nome': 'X'}, headers=headers()), 404, 'NOT_FOUND')
    assert_error(client.delete(f'/api/produtos/{uuid4()}', headers=headers()), 404, 'NOT_FOUND')
    assert_error(client.put(path, json={}, headers=headers()), 405, 'METHOD_NOT_ALLOWED')
    assert_error(client.get('/unknown'), 404, 'NOT_FOUND')
    def fail(*args, **kwargs):
        raise RuntimeError('private database information')
    repository.list = fail
    response = client.get('/api/produtos', headers=headers())
    assert_error(response, 500, 'INTERNAL_ERROR')
    assert 'private' not in response.text


def test_probes(api):
    client, _, app = api
    assert client.get('/health').json() == {'status': 'ok'}
    assert client.get('/ready').status_code == 200
    app.state.grpc_server.stop(0).wait()
    assert client.get('/ready').status_code == 503
    assert client.get('/ready').json() == {'status': 'not_ready'}
    assert client.get('/health').status_code == 200


@pytest.mark.parametrize('raises', [False, True])
def test_db_not_ready(raises):
    calls = []
    def readiness():
        calls.append(True)
        if raises:
            raise RuntimeError('database unavailable')
        return False
    app = create_app(MemoryRepository(), readiness, grpc_port=0, settings=Settings('unused', SECRET, grpc_host='127.0.0.1'))
    with TestClient(app) as client:
        assert client.get('/health').status_code == 200
        assert not calls
        assert client.get('/ready').status_code == 503
    assert not app.state.grpc_started


def test_grpc_real_server(api):
    _, repository, app = api
    with grpc.insecure_channel(f'127.0.0.1:{app.state.grpc_port}') as channel:
        grpc.channel_ready_future(channel).result(timeout=3)
        stub = cardapio_pb2_grpc.CardapioStub(channel)
        for active, available in [(True, True), (True, False), (False, True), (False, False)]:
            product = repository.create(Produto(uuid4(), 'Suco', MAX_CENTAVOS, available, active))
            result = stub.ValidarProduto(cardapio_pb2.ValidarProdutoRequest(produto_id=str(product.id)), timeout=3)
            assert result.produto_id == str(product.id) and result.nome == product.nome
            assert result.preco_centavos == MAX_CENTAVOS
            assert result.disponivel == (active and available)
        for value, code in [('invalid', grpc.StatusCode.INVALID_ARGUMENT), (str(uuid4()), grpc.StatusCode.NOT_FOUND)]:
            with pytest.raises(grpc.RpcError) as exc:
                stub.ValidarProduto(cardapio_pb2.ValidarProdutoRequest(produto_id=value), timeout=3)
            assert exc.value.code() == code


def test_lifespan_stops_grpc():
    app = create_app(MemoryRepository(), grpc_port=0, settings=Settings('unused', SECRET, grpc_host='127.0.0.1'))
    with TestClient(app) as client:
        port = app.state.grpc_port
        assert client.get('/ready').status_code == 200
    assert not app.state.grpc_started
    with grpc.insecure_channel(f'127.0.0.1:{port}') as channel:
        stub = cardapio_pb2_grpc.CardapioStub(channel)
        with pytest.raises(grpc.RpcError) as exc:
            stub.ValidarProduto(cardapio_pb2.ValidarProdutoRequest(produto_id=str(uuid4())), timeout=1)
        # Windows can defer a refused connection until the RPC deadline.
        assert exc.value.code() in (grpc.StatusCode.UNAVAILABLE, grpc.StatusCode.DEADLINE_EXCEEDED)
