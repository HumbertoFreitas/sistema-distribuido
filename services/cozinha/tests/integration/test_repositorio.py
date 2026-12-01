import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.domain.preparo import ErroPreparo, EventoPreparo
from app.infrastructure.repositorio import RepositorioPreparo
from tests.cenarios import evento_inicial

DSN = os.environ.get("COZINHA_TEST_DATABASE_URL")


@unittest.skipUnless(DSN, "Defina COZINHA_TEST_DATABASE_URL para PostgreSQL descartável.")
class RepositorioTests(unittest.TestCase):
    def setUp(self):
        self.schema = "teste_p2_" + uuid4().hex
        with psycopg.connect(DSN) as conn:
            conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        self.addCleanup(self.limpar_schema)
        self.dsn = make_conninfo(DSN, options=f"-c search_path={self.schema} -c timezone=UTC")
        self.repo = RepositorioPreparo(self.dsn)
        self.repo.migrar()
        self.inicial = evento_inicial()
        self.lote = self.repo.receber(self.inicial)

    def limpar_schema(self):
        with psycopg.connect(DSN) as conn:
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(self.schema)))

    def test_persistencia_e_outbox_estavel_nos_retries(self):
        self.repo.alterar(self.lote.loteId, "iniciar")
        pronto = self.repo.alterar(self.lote.loteId, "finalizar")
        outra_instancia = RepositorioPreparo(self.dsn)
        self.assertEqual(outra_instancia.listar(), [pronto])
        eventos = outra_instancia.pendentes(self.lote.loteId)
        self.assertEqual([e.versao for e in eventos], [1, 2])
        self.assertEqual([e.tipo for e in eventos], ["pedido.em_preparacao", "pedido.pronto"])
        self.assertEqual(eventos[-1].snapshot(), pronto)
        self.repo.alterar(self.lote.loteId, "iniciar")
        self.repo.alterar(self.lote.loteId, "finalizar")
        self.assertEqual(self.repo.pendentes(self.lote.loteId), eventos)
        self.assertEqual(self.repo.receber(self.inicial), pronto)

    def test_retirada_reentrega_e_cancelamento(self):
        primeiro, segundo = self.lote.itens
        self.repo.alterar(self.lote.loteId, "retirar", primeiro.id)
        reentrega = self.repo.receber(self.inicial)
        self.assertTrue(reentrega.itens[0].removido)
        self.repo.alterar(self.lote.loteId, "iniciar")
        repetido = self.repo.alterar(self.lote.loteId, "retirar", primeiro.id)
        self.assertEqual(repetido.versao, 2)
        with self.assertRaises(ErroPreparo):
            self.repo.alterar(self.lote.loteId, "retirar", segundo.id)
        outro = evento_inicial()
        self.repo.receber(outro)
        for item in outro.itens:
            cancelado = self.repo.alterar(outro.loteId, "retirar", item.id)
        self.assertEqual(cancelado.status, "cancelado")
        self.assertEqual(len(self.repo.listar()), 1)

    def test_lote_nao_recebido_e_item_inexistente(self):
        for acao, esperado in (("retirar", 409), ("iniciar", 404)):
            with self.subTest(acao=acao), self.assertRaises(ErroPreparo) as erro:
                self.repo.alterar(uuid4(), acao, uuid4())
            self.assertEqual(erro.exception.status, esperado)
        with self.assertRaises(ErroPreparo) as erro:
            self.repo.alterar(self.lote.loteId, "retirar", uuid4())
        self.assertEqual(erro.exception.status, 404)

    def test_rollback_se_gravacao_evento_falhar(self):
        with psycopg.connect(self.dsn) as conn:
            conn.execute("ALTER TABLE evento_pendente ADD CONSTRAINT falha_teste CHECK (versao < 0)")
        with self.assertRaises(psycopg.errors.CheckViolation):
            self.repo.alterar(self.lote.loteId, "retirar", self.lote.itens[0].id)
        self.assertEqual(self.repo.listar(), [self.lote])
        self.assertEqual(self.repo.pendentes(), [])

    def test_duplicatas_concorrentes_inserem_um_lote(self):
        evento = evento_inicial()
        barreira = Barrier(2)

        def receber():
            barreira.wait(timeout=5)
            return self.repo.receber(evento)

        with ThreadPoolExecutor(max_workers=2) as executor:
            resultados = list(executor.map(lambda _: receber(), range(2)))
        self.assertEqual(resultados[0], resultados[1])
        self.assertEqual(len(self.repo.listar()), 2)
        self.assertEqual(self.repo.pendentes(), [])

    def test_corrida_retirada_inicio_serializa_estado_e_eventos(self):
        barreira = Barrier(2)

        def executar(acao):
            barreira.wait(timeout=5)
            try:
                return self.repo.alterar(self.lote.loteId, acao, self.lote.itens[0].id)
            except ErroPreparo as erro:
                return erro

        with ThreadPoolExecutor(max_workers=2) as executor:
            retirada, inicio = list(executor.map(executar, ["retirar", "iniciar"]))
        self.assertNotIsInstance(inicio, ErroPreparo)
        atual = self.repo.listar()[0]
        self.assertEqual(atual.status, "em_preparacao")
        if isinstance(retirada, ErroPreparo):
            self.assertEqual(retirada.status, 409)
            self.assertEqual(atual.versao, 1)
            self.assertFalse(atual.itens[0].removido)
        else:
            self.assertEqual(atual.versao, 2)
            self.assertTrue(atual.itens[0].removido)
        eventos = self.repo.pendentes(self.lote.loteId)
        self.assertEqual([e.versao for e in eventos], list(range(1, atual.versao + 1)))
        self.assertEqual(eventos[-1].snapshot(), atual)

    def test_reentrega_incompativel_nao_muda_banco(self):
        dados = self.inicial.model_dump()
        dados["itens"][0]["quantidade"] = 10
        with self.assertRaises(ValueError):
            self.repo.receber(EventoPreparo.model_validate(dados))
        self.assertEqual(self.repo.listar(), [self.lote])

    def test_migracao_repetida_preserva_dados(self):
        self.repo.migrar()
        self.assertEqual(self.repo.listar(), [self.lote])

    def test_disputa_ultimo_item_ou_cancela_ou_inicia(self):
        evento = evento_inicial(itens=[self.inicial.itens[0].model_copy(update={"id": uuid4()})])
        lote = self.repo.receber(evento)
        barreira = Barrier(2)

        def executar(acao):
            barreira.wait(timeout=5)
            try:
                return self.repo.alterar(lote.loteId, acao, lote.itens[0].id)
            except ErroPreparo as erro:
                return erro

        with ThreadPoolExecutor(max_workers=2) as executor:
            resultados = list(executor.map(executar, ["retirar", "iniciar"]))
        sucessos = [r for r in resultados if not isinstance(r, ErroPreparo)]
        erros = [r for r in resultados if isinstance(r, ErroPreparo)]
        self.assertEqual(len(sucessos), 1)
        self.assertEqual(len(erros), 1)
        self.assertEqual(erros[0].status, 409)
        self.assertEqual(sucessos[0].versao, 1)
        self.assertIn(sucessos[0].status, ("cancelado", "em_preparacao"))
        self.assertEqual(self.repo.pendentes(lote.loteId)[0].snapshot(), sucessos[0])

    def test_recebimento_incompativel_reverte_lote_e_itens(self):
        # Reuso impossível de item externo deve abortar toda a inserção.
        evento = evento_inicial(itens=self.inicial.itens)
        with self.assertRaises(psycopg.errors.UniqueViolation):
            self.repo.receber(evento)
        self.assertEqual(self.repo.listar(), [self.lote])
        with psycopg.connect(self.dsn) as conn:
            self.assertEqual(conn.execute(
                'SELECT count(*) FROM lote_preparo WHERE id = %s', (evento.loteId,)
            ).fetchone()[0], 0)

    def test_timezone_do_banco_nao_altera_contrato_utc(self):
        dsn = make_conninfo(DSN, options=f"-c search_path={self.schema} -c timezone=America/Sao_Paulo")
        self.assertEqual(RepositorioPreparo(dsn).listar(), [self.lote])


if __name__ == "__main__":
    unittest.main()
