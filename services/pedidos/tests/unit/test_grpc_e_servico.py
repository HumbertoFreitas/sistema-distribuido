import sys
import types
import unittest
from datetime import datetime, timezone
from uuid import UUID, uuid4

if "jwt" not in sys.modules:
    _jwt_stub = types.ModuleType("jwt")
    _jwt_stub.InvalidTokenError = Exception
    sys.modules["jwt"] = _jwt_stub
if "fastapi" not in sys.modules:
    _fastapi_stub = types.ModuleType("fastapi")
    _fastapi_stub.Header = lambda default=None: None
    _fastapi_stub.Request = object
    sys.modules["fastapi"] = _fastapi_stub

from app.domain.errors import (
    ErroAcessoNegado,
    ErroDependenciaIndisponivel,
    ErroEstadoInvalido,
    ErroNaoEncontrado,
    ErroProdutoIndisponivel,
    ErroValidacao,
)
from app.domain.models import MAX_SAFE_INT, ItemPedido, Lote, Pedido
from app.domain.service import ServicoPedidos
from app.infrastructure.auth import Identidade
from app.infrastructure.grpc.client import (
    ProdutoValidado,
    mapear_erro_grpc,
    validar_resposta_produto,
)

T0 = datetime(2026, 12, 1, 15, 0, tzinfo=timezone.utc)
PID = UUID("11111111-1111-4111-8111-111111111111")
MID = UUID("a1111111-1111-4111-8111-111111111111")
GID = UUID("22222222-2222-4222-8222-222222222222")
OUTRO_GID = UUID("99999999-9999-4999-8999-999999999999")
PROD_OK = UUID("33333333-3333-4333-8333-333333333333")
PROD_INDISP = UUID("44444444-4444-4444-8444-444444444444")
LID = UUID("55555555-5555-4555-8555-555555555555")
IID_RASCUNHO = UUID("66666666-6666-4666-8666-666666666666")
IID_CONFIRMADO = UUID("77777777-7777-4777-8777-777777777777")


class FakeRepo:
    def __init__(self):
        self.itens_adicionados = []
        self.snapshots_aplicados = []
        self.lotes = {}
        self.pendentes = set()

    def obter_pedido(self, pedido_id):
        return Pedido(pedido_id, MID, 1, GID, T0, None)

    def verificar_pedido_aberto_para_adicao(self, pedido_id, identidade):
        if pedido_id != PID:
            raise ErroNaoEncontrado("Comanda não encontrada.")

    def adicionar_item(self, pedido_id, identidade, produto, quantidade):
        item = ItemPedido(
            IID_RASCUNHO, pedido_id, produto.produto_id, produto.nome, quantidade, produto.preco_centavos
        )
        self.itens_adicionados.append(item)
        return item

    def preparar_retirada_item(self, pedido_id, item_id, identidade):
        if item_id == IID_RASCUNHO:
            return "rascunho_removido", None
        return "lote_confirmado", LID

    def aplicar_snapshot_cozinha(self, lote_id, snapshot):
        self.snapshots_aplicados.append((lote_id, snapshot))
        return True

    def confirmar_lote(self, pedido_id, lote_id, identidade):
        if lote_id in self.lotes:
            return self.lotes[lote_id], False
        lote = Lote(lote_id, pedido_id, "aguardando_preparacao", 0, T0, envio_pendente=True)
        self.lotes[lote_id] = lote
        self.pendentes.add(lote_id)
        return lote, True

    def obter_lote(self, lote_id):
        lote = self.lotes[lote_id]
        return Lote(
            lote.id,
            lote.pedido_id,
            lote.status,
            lote.versao_cozinha,
            lote.criado_em,
            envio_pendente=(lote_id in self.pendentes),
        )


class FakeCardapio:
    def validar_produto(self, produto_id):
        if produto_id == PROD_INDISP:
            raise ErroProdutoIndisponivel("Produto indisponível no cardápio.")
        return ProdutoValidado(produto_id, "Suco", 800, True)


class FakeCozinha:
    def __init__(self, falhar: bool = False):
        self.chamadas = []
        self.falhar = falhar

    def retirar_item(self, lote_id, item_id):
        self.chamadas.append((lote_id, item_id))
        if self.falhar:
            raise ErroEstadoInvalido("Preparo já iniciado.")
        return {"loteId": str(lote_id), "status": "cancelado"}


class FakePublicador:
    def __init__(self, repo: FakeRepo, sucesso: bool = True):
        self.repo = repo
        self.sucesso = sucesso

    def publicar_lote(self, lote_id):
        if not self.sucesso:
            return False
        self.repo.pendentes.discard(lote_id)
        return True


class ClienteGrpcUnitTest(unittest.TestCase):
    def test_validar_resposta_produto(self):
        validado = validar_resposta_produto(PROD_OK, str(PROD_OK), "  Suco  ", 800, True)
        self.assertEqual(validado.nome, "Suco")
        self.assertEqual(validado.preco_centavos, 800)

        with self.assertRaises(ErroProdutoIndisponivel):
            validar_resposta_produto(PROD_OK, str(PROD_OK), "Suco", 800, False)

        for invalido in (
            (str(PROD_INDISP), "Suco", 800, True),
            ("uuid-invalido", "Suco", 800, True),
            (str(PROD_OK), "   ", 800, True),
            (str(PROD_OK), "Suco", -1, True),
            (str(PROD_OK), "Suco", MAX_SAFE_INT + 1, True),
            (str(PROD_OK), "Suco", True, True),
            (str(PROD_OK), "Suco", 800, "true"),
        ):
            with self.assertRaises(ErroDependenciaIndisponivel):
                validar_resposta_produto(PROD_OK, *invalido)

    def test_mapear_erro_grpc(self):
        self.assertIsInstance(mapear_erro_grpc("INVALID_ARGUMENT"), ErroValidacao)
        self.assertIsInstance(mapear_erro_grpc("NOT_FOUND"), ErroNaoEncontrado)
        for codigo in ("UNAVAILABLE", "DEADLINE_EXCEEDED", "INTERNAL"):
            self.assertIsInstance(mapear_erro_grpc(codigo), ErroDependenciaIndisponivel)


class ServicoPedidosTest(unittest.TestCase):
    def setUp(self):
        self.repo = FakeRepo()
        self.cozinha = FakeCozinha()
        self.pub = FakePublicador(self.repo, sucesso=True)
        self.servico = ServicoPedidos(self.repo, FakeCardapio(), self.cozinha, self.pub)
        self.garcom = Identidade(GID, "garcom")

    def test_titularidade_na_consulta(self):
        with self.assertRaises(ErroAcessoNegado):
            self.servico.obter_pedido(PID, Identidade(OUTRO_GID, "garcom"))
        pedido = self.servico.obter_pedido(PID, Identidade(OUTRO_GID, "gerente"))
        self.assertEqual(pedido.id, PID)

    def test_adicionar_item_nao_grava_se_grpc_falhar(self):
        with self.assertRaises(ErroProdutoIndisponivel):
            self.servico.adicionar_item(PID, self.garcom, PROD_INDISP, 2)
        self.assertEqual(len(self.repo.itens_adicionados), 0)

        item = self.servico.adicionar_item(PID, self.garcom, PROD_OK, 2)
        self.assertEqual(item.nome_produto, "Suco")
        self.assertEqual(len(self.repo.itens_adicionados), 1)

    def test_retirar_item_rascunho_vs_confirmado(self):
        self.servico.retirar_item(PID, IID_RASCUNHO, self.garcom)
        self.assertEqual(self.cozinha.chamadas, [])

        self.servico.retirar_item(PID, IID_CONFIRMADO, self.garcom)
        self.assertEqual(self.cozinha.chamadas, [(LID, IID_CONFIRMADO)])
        self.assertEqual(len(self.repo.snapshots_aplicados), 1)

    def test_retirar_item_erro_cozinha_nao_aplica_snapshot(self):
        self.cozinha.falhar = True
        with self.assertRaises(ErroEstadoInvalido):
            self.servico.retirar_item(PID, IID_CONFIRMADO, self.garcom)
        self.assertEqual(self.repo.snapshots_aplicados, [])

    def test_confirmar_lote_503_preserva_lote_id_e_retry_recupera(self):
        self.pub.sucesso = False
        with self.assertRaises(ErroDependenciaIndisponivel) as ctx:
            self.servico.confirmar_lote(PID, LID, self.garcom)
        self.assertEqual(ctx.exception.to_payload()["error"]["loteId"], str(LID))
        self.assertTrue(ctx.exception.to_payload()["error"]["envioPendente"])

        self.pub.sucesso = True
        lote, criado = self.servico.confirmar_lote(PID, LID, self.garcom)
        self.assertFalse(criado)
        self.assertFalse(lote.envio_pendente)

        lote_novo, criado_novo = self.servico.confirmar_lote(PID, uuid4(), self.garcom)
        self.assertTrue(criado_novo)
        self.assertFalse(lote_novo.envio_pendente)
