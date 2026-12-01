import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from threading import Barrier
from uuid import uuid4

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.config import Settings
from app.domain.errors import InvalidState
from app.domain.models import Produto
from app.infrastructure.db import Database, PostgresProdutoRepository
from tests.unit.test_domain_and_auth import SECRET


@pytest.mark.skipif(not os.getenv('TEST_DATABASE_URL'), reason='TEST_DATABASE_URL not configured')
def test_postgres_bootstrap_and_concurrency():
    url = os.environ['TEST_DATABASE_URL']
    schema = 'cardapio_test_' + uuid4().hex
    with psycopg.connect(url, autocommit=True) as admin:
        admin.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(schema)))
    try:
        database = Database(Settings(make_conninfo(url, options=f'-csearch_path={schema} -cstatement_timeout=5000'), SECRET))
        database.initialize()
        repository = PostgresProdutoRepository(database)
        first = repository.list()
        database.initialize()
        assert repository.list() == first
        assert len(first) == 3
        assert database.check_ready()

        product = repository.create(Produto(uuid4(), 'Concurrent', 100, True))
        barrier = Barrier(2)
        def update(fields):
            barrier.wait(timeout=5)
            return repository.update(product.id, fields)
        with ThreadPoolExecutor(max_workers=2) as executor:
            name = executor.submit(update, {'nome': 'Updated'})
            price = executor.submit(update, {'preco_centavos': 200})
            name.result(timeout=10)
            price.result(timeout=10)
        assert repository.get(product.id) == replace(product, nome='Updated', preco_centavos=200)

        barrier = Barrier(2)
        def deactivate():
            barrier.wait(timeout=5)
            repository.deactivate(product.id)
        with ThreadPoolExecutor(max_workers=2) as executor:
            mutation = executor.submit(update, {'nome': 'Racing'})
            deletion = executor.submit(deactivate)
            deletion.result(timeout=10)
            try:
                mutation.result(timeout=10)
            except InvalidState:
                pass  # Deactivation won the row lock.
        result = repository.get(product.id)
        assert not result.ativo and not result.disponivel
        with pytest.raises(InvalidState):
            repository.update(product.id, {'nome': 'Cannot reactivate'})
        repository.deactivate(product.id)  # Repeated deletion stays idempotent.
    finally:
        with psycopg.connect(url, autocommit=True) as admin:
            admin.execute(sql.SQL('DROP SCHEMA {} CASCADE').format(sql.Identifier(schema)))
