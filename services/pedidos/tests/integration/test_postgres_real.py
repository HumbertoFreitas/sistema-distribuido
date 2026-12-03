import os
from datetime import datetime, timezone
from uuid import UUID, uuid4

import psycopg
import pytest

from app.domain.errors import ErroEstadoInvalido, ErroMesaOcupada
from app.domain.models import formatar_utc
from app.infrastructure.auth import Identidade
from app.infrastructure.grpc.client import ProdutoValidado
from app.infrastructure.repositorio import RepositorioPedidos

DB_URL = os.getenv("PEDIDOS_TEST_DATABASE_URL") or os.getenv("DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not DB_URL,
    reason="Defina PEDIDOS_TEST_DATABASE_URL ou DATABASE_URL para testar com PostgreSQL real.",
)


@pytest.fixture()
def repo_real():
    assert DB_URL is not None
    with psycopg.connect(DB_URL) as conn:
        conn.execute("DROP TABLE IF EXISTS evento_pendente, item_pedido, lote, pedido, mesa CASCADE")
    repo = RepositorioPedidos(DB_URL)
    repo.inicializar(max_attempts=3, retry_seconds=0.5)
    return repo


def test_postgres_real_ct02_ct05_ct08_ct09_ct10(repo_real: RepositorioPedidos):
    garcom_a = Identidade(UUID("11111111-1111-4111-8111-111111111111"), "garcom")
    garcom_b = Identidade(UUID("22222222-2222-4222-8222-222222222222"), "garcom")
    gerente = Identidade(UUID("33333333-3333-4333-8333-333333333333"), "gerente")
    prod_suco = ProdutoValidado(UUID("44444444-4444-4444-8444-444444444444"), "Suco", 800, True)
    prod_arroz = ProdutoValidado(UUID("55555555-5555-4555-8555-555555555555"), "Arroz", 1500, True)

    assert repo_real.verificar_pronto() is True
    mesas = repo_real.listar_mesas(garcom_a)
    assert [m.numero for m in mesas] == [1, 2, 3]
    mesa1, mesa2 = mesas[0], mesas[1]

    # CT-02: abrir comanda, duplicidade bloqueada por indice parcial, multiplas mesas por garcom
    pedido1 = repo_real.abrir_pedido(mesa1.id, garcom_a.sub)
    with pytest.raises(ErroMesaOcupada):
        repo_real.abrir_pedido(mesa1.id, garcom_b.sub)
    pedido2 = repo_real.abrir_pedido(mesa2.id, garcom_a.sub)
    assert pedido2.mesa_numero == 2

    # Visibilidade de pedidoId por titularidade
    visao_b = repo_real.listar_mesas(garcom_b)
    assert visao_b[0].ocupada is True and visao_b[0].pedido_id is None

    # Mesa ocupada nao pode ser desativada nem renumerada
    with pytest.raises(ErroEstadoInvalido):
        repo_real.atualizar_mesa(mesa1.id, numero=10)
    with pytest.raises(ErroEstadoInvalido):
        repo_real.desativar_mesa(mesa1.id)

    # CT-05 / CT-09: adicionar itens, confirmar lote A e evento_pendente na mesma transacao
    item1 = repo_real.adicionar_item(pedido1.id, garcom_a, prod_suco, 2)
    lote_a_id = uuid4()
    lote_a, criado = repo_real.confirmar_lote(pedido1.id, lote_a_id, garcom_a)
    assert criado is True and lote_a.envio_pendente is True

    # Retry com mesmo loteId nao cria segundo lote
    lote_a_retry, criado_retry = repo_real.confirmar_lote(pedido1.id, lote_a_id, garcom_a)
    assert criado_retry is False and lote_a_retry.id == lote_a_id

    pendentes = repo_real.listar_eventos_pendentes(lote_a_id)
    assert len(pendentes) == 1
    repo_real.marcar_evento_publicado(pendentes[0]["event_id"])
    assert repo_real.obter_lote(lote_a_id).envio_pendente is False

    # Aplicar snapshot da Cozinha (em_preparacao -> pronto) e entregar lote A
    snap_pronto = {
        "loteId": str(lote_a_id),
        "pedidoId": str(pedido1.id),
        "garcomId": str(garcom_a.sub),
        "mesaNumero": 1,
        "criadoEm": formatar_utc(lote_a.criado_em),
        "status": "pronto",
        "versao": 2,
        "itens": [
            {"id": str(item1.id), "nomeProduto": "Suco", "quantidade": 2, "removido": False}
        ],
    }
    assert repo_real.aplicar_snapshot_cozinha(lote_a_id, snap_pronto) is True
    lote_entregue = repo_real.registrar_entrega_lote(pedido1.id, lote_a_id, garcom_a)
    assert lote_entregue.status == "entregue"

    # Segunda rodada (CT-09): novo rascunho bloqueia encerramento
    item2 = repo_real.adicionar_item(pedido1.id, garcom_a, prod_arroz, 1)
    with pytest.raises(ErroEstadoInvalido):
        repo_real.encerrar_pedido(pedido1.id, garcom_a)
    # Remove rascunho para encerrar e verificar total preservado (apenas item1)
    situacao, _ = repo_real.preparar_retirada_item(pedido1.id, item2.id, garcom_a)
    assert situacao == "rascunho_removido"

    finalizado = repo_real.encerrar_pedido(pedido1.id, gerente)
    assert finalizado.status == "finalizado"
    assert finalizado.total_centavos == 1600

    # CT-10: renumerar mesa livre nao altera mesaNumero historico da comanda fechada
    repo_real.atualizar_mesa(mesa1.id, numero=101)
    historico = repo_real.obter_pedido(pedido1.id)
    assert historico.mesa_numero == 1
