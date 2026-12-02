import os
import unittest
from datetime import datetime, timezone
from unittest.mock import patch
from uuid import UUID

from app.config import Configuracao
from app.domain.errors import ErroDependenciaIndisponivel, ErroEstadoInvalido, ErroValidacao
from app.domain.models import (
    MAX_INT32,
    MAX_SAFE_INT,
    ItemPedido,
    Lote,
    Pedido,
    calcular_total_centavos,
    formatar_utc,
    parse_utc,
    parse_uuid_canonico,
    validar_booleano,
    validar_centavos,
    validar_inteiro_positivo,
    validar_snapshot_cozinha,
    validar_texto_nao_vazio,
    validar_transicao_entrega,
    verificar_pode_encerrar,
)

T0 = datetime(2026, 12, 1, 15, 0, tzinfo=timezone.utc)
PID = UUID("11111111-1111-4111-8111-111111111111")
MID = UUID("a1111111-1111-4111-8111-111111111111")
GID = UUID("22222222-2222-4222-8222-222222222222")
LID_1 = UUID("33333333-3333-4333-8333-333333333333")
LID_2 = UUID("44444444-4444-4444-8444-444444444444")
IID_1 = UUID("55555555-5555-4555-8555-555555555555")
IID_2 = UUID("66666666-6666-4666-8666-666666666666")
PROD_ID = UUID("77777777-7777-4777-8777-777777777777")


class ConfiguracaoEErrosTest(unittest.TestCase):
    def test_configuracao_oculta_segredos_e_rejeita_iguais(self):
        cfg = Configuracao(
            "postgres://u:p@h/db",
            "jwt-segredo",
            "cardapio:50051",
            "http://cozinha:8000",
            "token-interno",
            "amqp://u:p@h/",
        )
        texto = repr(cfg)
        self.assertNotIn("jwt-segredo", texto)
        self.assertNotIn("token-interno", texto)
        self.assertNotIn("postgres://u:p@h/db", texto)
        self.assertNotIn("amqp://u:p@h/", texto)

        with self.assertRaises(ValueError):
            Configuracao(
                "postgres://u:p@h/db",
                "mesmo-segredo",
                "cardapio:50051",
                "http://cozinha:8000",
                "mesmo-segredo",
                "amqp://u:p@h/",
            )

    def test_configuracao_do_ambiente(self):
        env = {
            "DATABASE_URL": "postgres://u:p@h/db",
            "JWT_SECRET": "jwt-segredo",
            "CARDAPIO_GRPC_TARGET": "cardapio:50051",
            "COZINHA_URL": "http://cozinha:8000",
            "INTERNAL_SERVICE_TOKEN": "token-interno",
            "AMQP_URL": "amqp://u:p@h/",
        }
        with patch.dict(os.environ, env, clear=True):
            cfg = Configuracao.do_ambiente()
            self.assertEqual(cfg.http_port, 8000)
            self.assertEqual(cfg.grpc_timeout_seconds, 2.0)

    def test_envelope_503_com_campos_opcionais(self):
        erro = ErroDependenciaIndisponivel(
            "Publicação pendente.",
            extra={"loteId": str(LID_1), "envioPendente": True},
        )
        self.assertEqual(
            erro.to_payload(),
            {
                "error": {
                    "code": "DEPENDENCY_UNAVAILABLE",
                    "message": "Publicação pendente.",
                    "loteId": str(LID_1),
                    "envioPendente": True,
                }
            },
        )


class ValidadoresDominioTest(unittest.TestCase):
    def test_uuid_canonico(self):
        self.assertEqual(parse_uuid_canonico(str(PID), "id"), PID)
        for invalido in (None, 123, "nao-uuid", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa".upper()):
            with self.assertRaises(ErroValidacao):
                parse_uuid_canonico(invalido, "id")

    def test_inteiros_centavos_texto_booleano_e_datas(self):
        self.assertEqual(validar_inteiro_positivo(1, "numero"), 1)
        self.assertEqual(validar_inteiro_positivo(MAX_INT32, "numero"), MAX_INT32)
        for invalido in (True, False, 0, -1, MAX_INT32 + 1, "1", 1.0):
            with self.assertRaises(ErroValidacao):
                validar_inteiro_positivo(invalido, "numero")

        self.assertEqual(validar_centavos(0), 0)
        self.assertEqual(validar_centavos(MAX_SAFE_INT), MAX_SAFE_INT)
        for invalido in (True, -1, MAX_SAFE_INT + 1, 10.5, "100"):
            with self.assertRaises(ErroValidacao):
                validar_centavos(invalido)

        self.assertEqual(validar_texto_nao_vazio("  Suco  ", "nome"), "Suco")
        for invalido in (None, 10, "", "   "):
            with self.assertRaises(ErroValidacao):
                validar_texto_nao_vazio(invalido, "nome")

        self.assertIs(validar_booleano(True, "ativa"), True)
        for invalido in ("true", 1, None):
            with self.assertRaises(ErroValidacao):
                validar_booleano(invalido, "ativa")

        self.assertEqual(formatar_utc(T0), "2026-12-01T15:00:00Z")
        self.assertEqual(parse_utc("2026-12-01T15:00:00Z"), T0)
        with self.assertRaises(ErroValidacao):
            formatar_utc(datetime(2026, 12, 1, 15, 0))
        with self.assertRaises(ErroValidacao):
            parse_utc("2026-12-01T15:00:00")


class RegrasPedidoTest(unittest.TestCase):
    def test_precedencia_status_rn08(self):
        item_l1 = ItemPedido(IID_1, PID, PROD_ID, "Suco", 2, 800, lote_id=LID_1)
        item_rascunho = ItemPedido(IID_2, PID, PROD_ID, "Arroz", 1, 1500, lote_id=None)

        p_vazio = Pedido(PID, MID, 1, GID, T0, None)
        self.assertEqual(p_vazio.status, "criado")

        l_em_prep = Lote(LID_1, PID, "em_preparacao", 1, T0)
        l_pronto = Lote(LID_2, PID, "pronto", 2, T0)
        p_misto = Pedido(PID, MID, 1, GID, T0, None, (item_l1,), (l_pronto, l_em_prep))
        self.assertEqual(p_misto.status, "em_preparacao")

        l_aguard = Lote(LID_1, PID, "aguardando_preparacao", 0, T0)
        self.assertEqual(
            Pedido(PID, MID, 1, GID, T0, None, (item_l1,), (l_pronto, l_aguard)).status,
            "aguardando_preparacao",
        )
        self.assertEqual(
            Pedido(PID, MID, 1, GID, T0, None, (item_l1,), (l_pronto,)).status,
            "pronto",
        )

        l_entregue = Lote(LID_1, PID, "entregue", 2, T0)
        l_cancelado = Lote(LID_2, PID, "cancelado", 1, T0)
        self.assertEqual(
            Pedido(PID, MID, 1, GID, T0, None, (item_l1, item_rascunho), (l_entregue,)).status,
            "criado",
        )
        self.assertEqual(
            Pedido(PID, MID, 1, GID, T0, None, (item_l1,), (l_entregue, l_cancelado)).status,
            "entregue",
        )
        self.assertEqual(
            Pedido(PID, MID, 1, GID, T0, None, (), (l_cancelado,)).status,
            "criado",
        )
        self.assertEqual(
            Pedido(PID, MID, 1, GID, T0, T0, (item_l1,), (l_entregue,)).status,
            "finalizado",
        )

    def test_total_centavos_ignora_removidos_e_bloqueia_overflow(self):
        ativos = [
            ItemPedido(IID_1, PID, PROD_ID, "Suco", 2, 800, removido=False),
            ItemPedido(IID_2, PID, PROD_ID, "Arroz", 3, 1500, removido=True),
        ]
        self.assertEqual(calcular_total_centavos(ativos), 1600)
        with self.assertRaises(ErroValidacao):
            calcular_total_centavos([ItemPedido(IID_1, PID, PROD_ID, "Caro", 2, MAX_SAFE_INT // 2 + 1)])

    def test_encerramento_rn10_e_entrega_rf12(self):
        item_entregue = ItemPedido(IID_1, PID, PROD_ID, "Suco", 1, 800, lote_id=LID_1)
        lote_entregue = Lote(LID_1, PID, "entregue", 2, T0, envio_pendente=False)
        lote_cancelado = Lote(LID_2, PID, "cancelado", 1, T0, envio_pendente=False)

        self.assertTrue(verificar_pode_encerrar(Pedido(PID, MID, 1, GID, T0, None)))
        self.assertTrue(
            verificar_pode_encerrar(
                Pedido(PID, MID, 1, GID, T0, None, (item_entregue,), (lote_entregue, lote_cancelado))
            )
        )
        self.assertFalse(
            verificar_pode_encerrar(
                Pedido(PID, MID, 1, GID, T0, T0, (item_entregue,), (lote_entregue,))
            )
        )

        # Bloqueado por rascunho, envio pendente ou lote nao entregue
        rascunho = ItemPedido(IID_2, PID, PROD_ID, "Arroz", 1, 1000, lote_id=None)
        for bloqueado in (
            Pedido(PID, MID, 1, GID, T0, None, (rascunho,), ()),
            Pedido(PID, MID, 1, GID, T0, None, (item_entregue,), (Lote(LID_1, PID, "entregue", 2, T0, True),)),
            Pedido(PID, MID, 1, GID, T0, None, (item_entregue,), (Lote(LID_1, PID, "pronto", 2, T0, False),)),
        ):
            with self.assertRaises(ErroEstadoInvalido):
                verificar_pode_encerrar(bloqueado)

        self.assertTrue(validar_transicao_entrega(Lote(LID_1, PID, "pronto", 2, T0)))
        self.assertFalse(validar_transicao_entrega(lote_entregue))
        for estado in ("aguardando_preparacao", "em_preparacao", "cancelado"):
            with self.assertRaises(ErroEstadoInvalido):
                validar_transicao_entrega(Lote(LID_1, PID, estado, 1, T0))


class SnapshotCozinhaTest(unittest.TestCase):
    def setUp(self):
        self.pedido = Pedido(PID, MID, 1, GID, T0, None)
        self.itens = [
            ItemPedido(IID_1, PID, PROD_ID, "Suco", 2, 800, lote_id=LID_1, removido=False),
            ItemPedido(IID_2, PID, PROD_ID, "Arroz", 1, 1500, lote_id=LID_1, removido=False),
        ]
        self.lote = Lote(LID_1, PID, "aguardando_preparacao", 0, T0)

    def _snap(self, **overrides):
        base = {
            "loteId": str(LID_1),
            "pedidoId": str(PID),
            "garcomId": str(GID),
            "mesaNumero": 1,
            "criadoEm": formatar_utc(T0),
            "status": "em_preparacao",
            "versao": 1,
            "itens": [
                {"id": str(IID_1), "nomeProduto": "Suco", "quantidade": 2, "removido": False},
                {"id": str(IID_2), "nomeProduto": "Arroz", "quantidade": 1, "removido": False},
            ],
        }
        base.update(overrides)
        return base

    def test_progresso_valido_e_cancelamento(self):
        aplica, status, versao, removidos = validar_snapshot_cozinha(
            self.lote, self.itens, self.pedido, self._snap()
        )
        self.assertEqual((aplica, status, versao, removidos), (True, "em_preparacao", 1, set()))

        snap_cancelado = self._snap(
            status="cancelado",
            versao=2,
            itens=[
                {"id": str(IID_1), "nomeProduto": "Suco", "quantidade": 2, "removido": True},
                {"id": str(IID_2), "nomeProduto": "Arroz", "quantidade": 1, "removido": True},
            ],
        )
        aplica_c, status_c, versao_c, rem_c = validar_snapshot_cozinha(
            self.lote, self.itens, self.pedido, snap_cancelado
        )
        self.assertEqual((aplica_c, status_c, versao_c, rem_c), (True, "cancelado", 2, {IID_1, IID_2}))

    def test_versao_antiga_ou_igual_retorna_noop(self):
        lote_v2 = Lote(LID_1, PID, "pronto", 2, T0)
        aplica, *_ = validar_snapshot_cozinha(lote_v2, self.itens, self.pedido, self._snap(versao=1))
        self.assertFalse(aplica)
        aplica_eq, *_ = validar_snapshot_cozinha(lote_v2, self.itens, self.pedido, self._snap(versao=2))
        self.assertFalse(aplica_eq)

    def test_rejeita_regressao_reativacao_e_alteracao_imutavel(self):
        # Nao regride lote entregue
        lote_entregue = Lote(LID_1, PID, "entregue", 2, T0)
        with self.assertRaises(ErroValidacao):
            validar_snapshot_cozinha(
                lote_entregue, self.itens, self.pedido, self._snap(status="pronto", versao=3)
            )

        # Nao regride status de preparo
        lote_pronto = Lote(LID_1, PID, "pronto", 2, T0)
        with self.assertRaises(ErroValidacao):
            validar_snapshot_cozinha(
                lote_pronto, self.itens, self.pedido, self._snap(status="em_preparacao", versao=3)
            )

        # Nao reativa item removido
        itens_um_rem = [
            ItemPedido(IID_1, PID, PROD_ID, "Suco", 2, 800, lote_id=LID_1, removido=True),
            self.itens[1],
        ]
        with self.assertRaises(ErroValidacao):
            validar_snapshot_cozinha(self.lote, itens_um_rem, self.pedido, self._snap(versao=1))

        # Nao aceita mudanca de identidade ou conjunto de itens
        for invalido in (
            self._snap(mesaNumero=99),
            self._snap(itens=[{"id": str(IID_1), "nomeProduto": "Suco", "quantidade": 2, "removido": False}]),
            self._snap(
                itens=[
                    {"id": str(IID_1), "nomeProduto": "Outro", "quantidade": 2, "removido": False},
                    {"id": str(IID_2), "nomeProduto": "Arroz", "quantidade": 1, "removido": False},
                ]
            ),
        ):
            with self.assertRaises(ErroValidacao):
                validar_snapshot_cozinha(self.lote, self.itens, self.pedido, invalido)
