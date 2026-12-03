from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import jwt
import pytest
from fastapi.testclient import TestClient

from app.config import Configuracao
from app.domain.errors import (
    ErroEstadoInvalido,
    ErroMesaOcupada,
    ErroNaoEncontrado,
    ErroProdutoIndisponivel,
)
from app.domain.models import (
    ItemPedido,
    Lote,
    Mesa,
    Pedido,
    validar_snapshot_cozinha,
    validar_transicao_entrega,
    verificar_pode_encerrar,
)
from app.infrastructure.auth import exigir_titular_garcom, exigir_titular_ou_gerente
from app.infrastructure.grpc.client import ProdutoValidado
from app.main import criar_app

JWT_SECRET = "segredo-jwt-teste-pedidos"
GARCOM_A = UUID("11111111-1111-4111-8111-111111111111")
GARCOM_B = UUID("22222222-2222-4222-8222-222222222222")
GERENTE = UUID("33333333-3333-4333-8333-333333333333")
COZINHA_USER = UUID("44444444-4444-4444-8444-444444444444")
PROD_OK = UUID("55555555-5555-4555-8555-555555555555")
PROD_INDISP = UUID("66666666-6666-4666-8666-666666666666")


def _token(sub: UUID, role: str, exp_offset_s: int = 3600, alg: str = "HS256") -> str:
    exp = int((datetime.now(timezone.utc) + timedelta(seconds=exp_offset_s)).timestamp())
    return jwt.encode({"sub": str(sub), "role": role, "exp": exp}, JWT_SECRET, algorithm=alg)


class RepositorioMemoria:
    def __init__(self) -> None:
        self.pronto = True
        self.mesas: dict[UUID, Mesa] = {
            UUID("a1111111-1111-4111-8111-111111111111"): Mesa(
                UUID("a1111111-1111-4111-8111-111111111111"), 1, True
            ),
        }
        self.pedidos: dict[UUID, dict] = {}
        self.itens: dict[UUID, ItemPedido] = {}
        self.lotes: dict[UUID, Lote] = {}
        self.pendentes: set[UUID] = set()

    def verificar_pronto(self) -> bool:
        return self.pronto

    def listar_mesas(self, identidade):
        resultado = []
        for mesa in sorted(self.mesas.values(), key=lambda m: (m.numero, str(m.id))):
            if identidade.role != "gerente" and not mesa.ativa:
                continue
            aberta = next(
                (p for p in self.pedidos.values() if p["mesa_id"] == mesa.id and p["finalizado_em"] is None),
                None,
            )
            ocupada = aberta is not None
            visivel = (
                aberta["id"]
                if aberta and (identidade.role == "gerente" or aberta["garcom_id"] == identidade.sub)
                else None
            )
            resultado.append(Mesa(mesa.id, mesa.numero, mesa.ativa, ocupada=ocupada, pedido_id=visivel))
        return resultado

    def criar_mesa(self, numero: int) -> Mesa:
        if any(m.numero == numero for m in self.mesas.values()):
            raise ErroEstadoInvalido("Número de mesa já cadastrado.")
        mesa = Mesa(uuid4(), numero, True)
        self.mesas[mesa.id] = mesa
        return mesa

    def atualizar_mesa(self, mesa_id: UUID, numero: int | None = None, ativa: bool | None = None) -> Mesa:
        mesa = self.mesas.get(mesa_id)
        if mesa is None:
            raise ErroNaoEncontrado("Mesa não encontrada.")
        ocupada = any(p["mesa_id"] == mesa_id and p["finalizado_em"] is None for p in self.pedidos.values())
        if ocupada and ((ativa is False) or (numero is not None and numero != mesa.numero)):
            raise ErroEstadoInvalido("Mesa ocupada.")
        novo_numero = numero if numero is not None else mesa.numero
        if any(m.numero == novo_numero and m.id != mesa_id for m in self.mesas.values()):
            raise ErroEstadoInvalido("Número duplicado.")
        atualizada = Mesa(
            mesa.id,
            novo_numero,
            ativa if ativa is not None else mesa.ativa,
            ocupada=ocupada,
        )
        self.mesas[mesa_id] = atualizada
        return atualizada

    def desativar_mesa(self, mesa_id: UUID) -> None:
        mesa = self.mesas.get(mesa_id)
        if mesa is None:
            raise ErroNaoEncontrado("Mesa não encontrada.")
        if any(p["mesa_id"] == mesa_id and p["finalizado_em"] is None for p in self.pedidos.values()):
            raise ErroEstadoInvalido("Mesa ocupada.")
        self.mesas[mesa_id] = Mesa(mesa.id, mesa.numero, False)

    def abrir_pedido(self, mesa_id: UUID, garcom_id: UUID) -> Pedido:
        mesa = self.mesas.get(mesa_id)
        if mesa is None:
            raise ErroNaoEncontrado("Mesa não encontrada.")
        if not mesa.ativa:
            raise ErroEstadoInvalido("Mesa desativada.")
        if any(p["mesa_id"] == mesa_id and p["finalizado_em"] is None for p in self.pedidos.values()):
            raise ErroMesaOcupada("Mesa já possui comanda aberta.")
        pid = uuid4()
        self.pedidos[pid] = {
            "id": pid,
            "mesa_id": mesa_id,
            "mesa_numero": mesa.numero,
            "garcom_id": garcom_id,
            "criado_em": datetime.now(timezone.utc),
            "finalizado_em": None,
        }
        return self.obter_pedido(pid)

    def listar_pedidos(self, identidade) -> list[Pedido]:
        return [
            self.obter_pedido(p["id"])
            for p in self.pedidos.values()
            if identidade.role == "gerente" or p["garcom_id"] == identidade.sub
        ]

    def obter_pedido(self, pedido_id: UUID) -> Pedido:
        p = self.pedidos.get(pedido_id)
        if p is None:
            raise ErroNaoEncontrado("Comanda não encontrada.")
        itens = tuple(i for i in self.itens.values() if i.pedido_id == pedido_id)
        lotes = tuple(self.obter_lote(l.id) for l in self.lotes.values() if l.pedido_id == pedido_id)
        return Pedido(p["id"], p["mesa_id"], p["mesa_numero"], p["garcom_id"], p["criado_em"], p["finalizado_em"], itens, lotes)

    def verificar_pedido_aberto_para_adicao(self, pedido_id: UUID, identidade) -> None:
        p = self.pedidos.get(pedido_id)
        if p is None:
            raise ErroNaoEncontrado("Comanda não encontrada.")
        exigir_titular_garcom(identidade, p["garcom_id"])
        if p["finalizado_em"] is not None:
            raise ErroEstadoInvalido("Comanda finalizada.")

    def adicionar_item(self, pedido_id: UUID, identidade, produto: ProdutoValidado, quantidade: int) -> ItemPedido:
        self.verificar_pedido_aberto_para_adicao(pedido_id, identidade)
        item = ItemPedido(uuid4(), pedido_id, produto.produto_id, produto.nome, quantidade, produto.preco_centavos)
        self.itens[item.id] = item
        return item

    def preparar_retirada_item(self, pedido_id: UUID, item_id: UUID, identidade):
        p = self.pedidos.get(pedido_id)
        if p is None:
            raise ErroNaoEncontrado("Comanda não encontrada.")
        exigir_titular_garcom(identidade, p["garcom_id"])
        item = self.itens.get(item_id)
        if item is None or item.pedido_id != pedido_id:
            raise ErroNaoEncontrado("Item não encontrado.")
        if item.removido:
            return "ja_removido", item.lote_id
        if p["finalizado_em"] is not None:
            raise ErroEstadoInvalido("Comanda finalizada.")
        if item.lote_id is None:
            self.itens[item_id] = ItemPedido(
                item.id, item.pedido_id, item.produto_id, item.nome_produto,
                item.quantidade, item.preco_unitario_centavos, None, True,
            )
            return "rascunho_removido", None
        return "lote_confirmado", item.lote_id

    def aplicar_snapshot_cozinha(self, lote_id: UUID, snapshot: dict[str, object]) -> bool:
        lote = self.obter_lote(lote_id)
        pedido = self.obter_pedido(lote.pedido_id)
        itens_lote = [i for i in pedido.itens if i.lote_id == lote_id]
        aplica, novo_status, nova_versao, removidos = validar_snapshot_cozinha(lote, itens_lote, pedido, snapshot)
        if not aplica:
            return False
        self.lotes[lote_id] = Lote(lote.id, lote.pedido_id, novo_status, nova_versao, lote.criado_em)
        for iid in removidos:
            it = self.itens[iid]
            self.itens[iid] = ItemPedido(
                it.id, it.pedido_id, it.produto_id, it.nome_produto,
                it.quantidade, it.preco_unitario_centavos, it.lote_id, True,
            )
        return True

    def confirmar_lote(self, pedido_id: UUID, lote_id: UUID, identidade):
        p = self.pedidos.get(pedido_id)
        if p is None:
            raise ErroNaoEncontrado("Comanda não encontrada.")
        exigir_titular_garcom(identidade, p["garcom_id"])
        if lote_id in self.lotes:
            existente = self.obter_lote(lote_id)
            if existente.pedido_id != pedido_id:
                raise ErroEstadoInvalido("Lote de outra comanda.")
            return existente, False
        if p["finalizado_em"] is not None:
            raise ErroEstadoInvalido("Comanda finalizada.")
        rascunhos = [i for i in self.itens.values() if i.pedido_id == pedido_id and i.lote_id is None and not i.removido]
        if not rascunhos:
            raise ErroEstadoInvalido("Sem itens em rascunho.")
        lote = Lote(lote_id, pedido_id, "aguardando_preparacao", 0, datetime.now(timezone.utc), True)
        self.lotes[lote_id] = lote
        self.pendentes.add(lote_id)
        for it in rascunhos:
            self.itens[it.id] = ItemPedido(
                it.id, it.pedido_id, it.produto_id, it.nome_produto,
                it.quantidade, it.preco_unitario_centavos, lote_id, False,
            )
        return lote, True

    def obter_lote(self, lote_id: UUID) -> Lote:
        lote = self.lotes[lote_id]
        return Lote(lote.id, lote.pedido_id, lote.status, lote.versao_cozinha, lote.criado_em, lote_id in self.pendentes)

    def registrar_entrega_lote(self, pedido_id: UUID, lote_id: UUID, identidade) -> Lote:
        p = self.pedidos.get(pedido_id)
        if p is None:
            raise ErroNaoEncontrado("Comanda não encontrada.")
        exigir_titular_garcom(identidade, p["garcom_id"])
        lote = self.lotes.get(lote_id)
        if lote is None or lote.pedido_id != pedido_id:
            raise ErroNaoEncontrado("Lote não encontrado.")
        if validar_transicao_entrega(lote):
            self.lotes[lote_id] = Lote(lote.id, lote.pedido_id, "entregue", lote.versao_cozinha, lote.criado_em)
        return self.obter_lote(lote_id)

    def encerrar_pedido(self, pedido_id: UUID, identidade) -> Pedido:
        pedido = self.obter_pedido(pedido_id)
        exigir_titular_ou_gerente(identidade, pedido.garcom_id)
        if verificar_pode_encerrar(pedido):
            self.pedidos[pedido_id]["finalizado_em"] = datetime.now(timezone.utc)
        return self.obter_pedido(pedido_id)


class CardapioFake:
    def validar_produto(self, produto_id: UUID) -> ProdutoValidado:
        if produto_id == PROD_INDISP:
            raise ErroProdutoIndisponivel("Produto indisponível.")
        return ProdutoValidado(produto_id, "Suco", 800, True)


class CozinhaFake:
    def retirar_item(self, lote_id: UUID, item_id: UUID) -> dict[str, object]:
        raise ErroEstadoInvalido("Lote ainda não recebido pela cozinha.")


class PublicadorFake:
    def __init__(self, repo: RepositorioMemoria, ativo: bool = True) -> None:
        self.repo = repo
        self.ativo = ativo

    def publicar_lote(self, lote_id: UUID) -> bool:
        if not self.ativo:
            return False
        self.repo.pendentes.discard(lote_id)
        return True


@pytest.fixture()
def contexto_api():
    repo = RepositorioMemoria()
    pub = PublicadorFake(repo, ativo=True)
    cfg = Configuracao(
        database_url="postgres://u:p@h/pedidos",
        jwt_secret=JWT_SECRET,
        cardapio_grpc_target="cardapio:50051",
        cozinha_url="http://cozinha:8000",
        internal_service_token="token-interno",
        amqp_url="amqp://u:p@h/",
    )
    app = criar_app(
        config=cfg,
        repositorio=repo,
        cardapio=CardapioFake(),
        cozinha=CozinhaFake(),
        publicador=pub,
        inicializar_banco=False,
    )
    with TestClient(app) as client:
        yield client, repo, pub


def test_probes_e_erros_http_padronizados(contexto_api):
    client, repo, _ = contexto_api
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200
    repo.pronto = False
    assert client.get("/ready").status_code == 503

    r404 = client.get("/api/rota-inexistente")
    assert r404.status_code == 404
    assert r404.json()["error"]["code"] == "NOT_FOUND"

    r405 = client.put("/api/mesas")
    assert r405.status_code == 405
    assert r405.json()["error"]["code"] == "METHOD_NOT_ALLOWED"


def test_autenticacao_autorizacao_e_validacao_json(contexto_api):
    client, _, _ = contexto_api
    tok_garcom = _token(GARCOM_A, "garcom")
    tok_cozinha = _token(COZINHA_USER, "cozinha")
    tok_gerente = _token(GERENTE, "gerente")
    tok_exp = _token(GARCOM_A, "garcom", exp_offset_s=-10)
    tok_none = jwt.encode({"sub": str(GARCOM_A), "role": "garcom", "exp": 9999999999}, "", algorithm="none")

    assert client.get("/api/mesas").status_code == 401
    assert client.get("/api/mesas", headers={"Authorization": f"Bearer {tok_exp}"}).status_code == 401
    assert client.get("/api/mesas", headers={"Authorization": f"Bearer {tok_none}"}).status_code == 401
    assert client.get("/api/mesas", headers={"Authorization": f"Bearer {tok_cozinha}"}).status_code == 403

    # Campos desconhecidos, JSON malformado e PATCH vazio -> 400 VALIDATION_ERROR
    r_extra = client.post(
        "/api/mesas",
        headers={"Authorization": f"Bearer {tok_gerente}"},
        json={"numero": 4, "extra": 1},
    )
    assert r_extra.status_code == 400 and r_extra.json()["error"]["code"] == "VALIDATION_ERROR"

    r_json = client.post(
        "/api/mesas",
        headers={"Authorization": f"Bearer {tok_gerente}", "Content-Type": "application/json"},
        content=b"{malformado",
    )
    assert r_json.status_code == 400 and r_json.json()["error"]["code"] == "VALIDATION_ERROR"

    mesa_id = "a1111111-1111-4111-8111-111111111111"
    r_patch_vazio = client.patch(
        f"/api/mesas/{mesa_id}",
        headers={"Authorization": f"Bearer {tok_gerente}"},
        json={},
    )
    assert r_patch_vazio.status_code == 400

    # Corpo indevido em rota sem corpo -> 400
    r_del_body = client.request(
        "DELETE",
        f"/api/mesas/{mesa_id}",
        headers={"Authorization": f"Bearer {tok_gerente}", "Content-Type": "application/json"},
        content=b'{"x":1}',
    )
    assert r_del_body.status_code == 400

    assert client.post(
        "/api/mesas",
        headers={"Authorization": f"Bearer {tok_garcom}"},
        json={"numero": 5},
    ).status_code == 403


def test_fluxo_completo_rest_pedidos_lotes_e_encerramento(contexto_api):
    client, repo, pub = contexto_api
    h_a = {"Authorization": f"Bearer {_token(GARCOM_A, 'garcom')}"}
    h_b = {"Authorization": f"Bearer {_token(GARCOM_B, 'garcom')}"}
    h_m = {"Authorization": f"Bearer {_token(GERENTE, 'gerente')}"}
    mesa_id = "a1111111-1111-4111-8111-111111111111"

    # Abre comanda e verifica visibilidade de pedidoId para outro garcom
    r_open = client.post("/api/pedidos", headers=h_a, json={"mesaId": mesa_id})
    assert r_open.status_code == 201
    pedido_id = r_open.json()["id"]

    assert client.post("/api/pedidos", headers=h_b, json={"mesaId": mesa_id}).status_code == 409
    assert client.get(f"/api/pedidos/{pedido_id}", headers=h_b).status_code == 403
    mesas_b = client.get("/api/mesas", headers=h_b).json()
    assert mesas_b[0]["ocupada"] is True and mesas_b[0]["pedidoId"] is None

    # Produto indisponivel -> 409; produto disponivel -> 201
    assert client.post(
        f"/api/pedidos/{pedido_id}/itens", headers=h_a, json={"produtoId": str(PROD_INDISP), "quantidade": 1}
    ).status_code == 409

    r_item = client.post(
        f"/api/pedidos/{pedido_id}/itens", headers=h_a, json={"produtoId": str(PROD_OK), "quantidade": 2}
    )
    assert r_item.status_code == 201
    assert r_item.json()["precoUnitarioCentavos"] == 800

    # Confirmacao com falha de broker -> 503 preservando loteId; retry -> 200
    lote_id = str(uuid4())
    pub.ativo = False
    r_503 = client.post(f"/api/pedidos/{pedido_id}/lotes", headers=h_a, json={"loteId": lote_id})
    assert r_503.status_code == 503
    assert r_503.json()["error"]["loteId"] == lote_id
    assert r_503.json()["error"]["envioPendente"] is True

    pub.ativo = True
    r_retry = client.post(f"/api/pedidos/{pedido_id}/lotes", headers=h_a, json={"loteId": lote_id})
    assert r_retry.status_code == 200
    assert r_retry.json() == {"id": lote_id, "status": "aguardando_preparacao", "envioPendente": False}

    # Simula preparo pronto e entrega
    repo.lotes[UUID(lote_id)] = Lote(
        UUID(lote_id), UUID(pedido_id), "pronto", 2, repo.lotes[UUID(lote_id)].criado_em
    )
    assert client.post(f"/api/pedidos/{pedido_id}/encerrar", headers=h_a).status_code == 409
    r_ent = client.post(f"/api/pedidos/{pedido_id}/lotes/{lote_id}/entregar", headers=h_a)
    assert r_ent.status_code == 200 and r_ent.json()["status"] == "entregue"

    r_fim = client.post(f"/api/pedidos/{pedido_id}/encerrar", headers=h_m)
    assert r_fim.status_code == 200 and r_fim.json()["status"] == "finalizado"
    # Retry de lote criado mesmo apos encerramento retorna 200
    assert client.post(f"/api/pedidos/{pedido_id}/lotes", headers=h_a, json={"loteId": lote_id}).status_code == 200
