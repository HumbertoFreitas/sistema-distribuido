import json
import os
import time
from uuid import UUID, uuid4

import pika
import psycopg
import pytest

from app.domain.models import formatar_utc
from app.infrastructure.auth import Identidade
from app.infrastructure.grpc.client import ProdutoValidado
from app.infrastructure.messaging import (
    EXCHANGE,
    ConsumidorStatus,
    PublicadorPedidos,
    conectar,
    declarar_topologia,
)
from app.infrastructure.repositorio import RepositorioPedidos

DB_URL = os.getenv("PEDIDOS_TEST_DATABASE_URL")
AMQP_URL = os.getenv("PEDIDOS_TEST_AMQP_URL")

pytestmark = pytest.mark.skipif(
    not DB_URL or not AMQP_URL,
    reason="Defina PEDIDOS_TEST_DATABASE_URL e PEDIDOS_TEST_AMQP_URL para testar AMQP real.",
)


@pytest.fixture()
def ambiente_real():
    assert DB_URL is not None and AMQP_URL is not None
    with psycopg.connect(DB_URL) as conn:
        conn.execute("DROP TABLE IF EXISTS evento_pendente, item_pedido, lote, pedido, mesa CASCADE")
    repo = RepositorioPedidos(DB_URL)
    repo.inicializar(max_attempts=3, retry_seconds=0.5)
    with conectar(AMQP_URL) as conn:
        ch = conn.channel()
        declarar_topologia(ch)
        ch.queue_purge("cozinha.pedidos")
        ch.queue_purge("pedidos.status")
    return repo


def test_publicacao_e_consumo_amqp_real_ct05_ct06_ct14(ambiente_real: RepositorioPedidos):
    assert AMQP_URL is not None
    repo = ambiente_real
    garcom = Identidade(UUID("11111111-1111-4111-8111-111111111111"), "garcom")
    mesa = repo.listar_mesas(garcom)[0]
    pedido = repo.abrir_pedido(mesa.id, garcom.sub)
    item = repo.adicionar_item(
        pedido.id,
        garcom,
        ProdutoValidado(UUID("44444444-4444-4444-8444-444444444444"), "Suco", 800, True),
        2,
    )
    lote_id = uuid4()
    lote, _ = repo.confirmar_lote(pedido.id, lote_id, garcom)

    publicador = PublicadorPedidos(repo, AMQP_URL)
    assert publicador.publicar_lote(lote_id) is True
    assert repo.obter_lote(lote_id).envio_pendente is False

    # Confirma recebimento de pedido.criado na fila cozinha.pedidos
    with conectar(AMQP_URL) as conn:
        ch = conn.channel()
        metodo, _props, body = ch.basic_get("cozinha.pedidos", auto_ack=True)
        assert metodo is not None and metodo.routing_key == "pedido.criado"
        criado_payload = json.loads(body.decode("utf-8"))
        assert criado_payload["loteId"] == str(lote_id)

        def publicar_cozinha(tipo: str, status: str, versao: int):
            msg = {
                "eventId": str(uuid4()),
                "tipo": tipo,
                "ocorridoEm": "2026-12-01T15:05:00Z",
                "pedidoId": str(pedido.id),
                "loteId": str(lote_id),
                "mesaNumero": 1,
                "garcomId": str(garcom.sub),
                "versao": versao,
                "status": status,
                "criadoEm": formatar_utc(lote.criado_em),
                "itens": [
                    {"id": str(item.id), "nomeProduto": "Suco", "quantidade": 2, "removido": False}
                ],
            }
            ch.basic_publish(
                exchange=EXCHANGE,
                routing_key=tipo,
                body=json.dumps(msg).encode("utf-8"),
                properties=pika.BasicProperties(content_type="application/json", delivery_mode=2),
            )

        publicar_cozinha("pedido.em_preparacao", "em_preparacao", 1)
        publicar_cozinha("pedido.pronto", "pronto", 2)
        publicar_cozinha("pedido.pronto", "pronto", 2)
        publicar_cozinha("pedido.em_preparacao", "em_preparacao", 1)
        ch.basic_publish(exchange=EXCHANGE, routing_key="pedido.pronto", body=b"{invalido")

    consumidor = ConsumidorStatus(repo, AMQP_URL, intervalo_reconexao=0.5)
    consumidor.iniciar()
    try:
        prazo = time.monotonic() + 10.0
        while time.monotonic() < prazo:
            atual = repo.obter_lote(lote_id)
            if atual is not None and atual.status == "pronto" and atual.versao_cozinha == 2:
                break
            time.sleep(0.2)
        final = repo.obter_lote(lote_id)
        assert final is not None and final.status == "pronto" and final.versao_cozinha == 2
    finally:
        consumidor.parar(timeout=5.0)
