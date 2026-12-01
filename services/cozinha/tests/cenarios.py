from datetime import UTC, datetime
from uuid import uuid4

from app.domain.preparo import EventoPreparo


def evento_inicial(**alteracoes) -> EventoPreparo:
    dados = {
        "eventId": uuid4(), "tipo": "pedido.criado", "ocorridoEm": datetime.now(UTC),
        "loteId": uuid4(), "pedidoId": uuid4(), "mesaNumero": 1,
        "garcomId": uuid4(), "status": "aguardando_preparacao", "versao": 0,
        "criadoEm": datetime.now(UTC),
        "itens": [
            {"id": uuid4(), "nomeProduto": "Arroz", "quantidade": 2, "removido": False},
            {"id": uuid4(), "nomeProduto": "Suco", "quantidade": 1, "removido": False},
        ],
    }
    return EventoPreparo.model_validate({**dados, **alteracoes})
