import unittest
from datetime import datetime
from uuid import uuid4

from pydantic import ValidationError

from app.domain.preparo import (
    MAX_INT, ErroPreparo, EventoPreparo, SnapshotCozinha, alterar, validar_duplicata,
)
from tests.cenarios import evento_inicial


class PreparoTests(unittest.TestCase):
    def setUp(self):
        self.inicial = evento_inicial()
        self.lote = self.inicial.snapshot()

    def test_preparo_completo_e_repeticoes(self):
        iniciado, evento = alterar(self.lote, "iniciar")
        self.assertEqual((iniciado.status, iniciado.versao), ("em_preparacao", 1))
        self.assertEqual(evento.tipo, "pedido.em_preparacao")
        self.assertEqual(evento.snapshot(), iniciado)
        self.assertEqual(alterar(iniciado, "iniciar"), (iniciado, None))
        pronto, evento = alterar(iniciado, "finalizar")
        self.assertEqual((pronto.status, pronto.versao), ("pronto", 2))
        self.assertEqual(evento.tipo, "pedido.pronto")
        self.assertEqual(alterar(pronto, "finalizar"), (pronto, None))
        self.assertEqual(alterar(pronto, "iniciar"), (pronto, None))
        self.assertEqual(pronto.criadoEm, self.lote.criadoEm)
        self.assertEqual(pronto.itens, self.lote.itens)

    def test_finalizar_sem_inicio_e_recusado(self):
        with self.assertRaises(ErroPreparo) as erro:
            alterar(self.lote, "finalizar")
        self.assertEqual((erro.exception.status, erro.exception.code), (409, "INVALID_STATE"))

    def test_retirada_e_snapshot_completo(self):
        novo, evento = alterar(self.lote, "retirar", self.lote.itens[0].id)
        self.assertEqual((novo.status, novo.versao), ("aguardando_preparacao", 1))
        self.assertTrue(novo.itens[0].removido)
        self.assertFalse(novo.itens[1].removido)
        self.assertEqual(len(evento.itens), 2)
        self.assertEqual(evento.tipo, "pedido.itens_atualizados")
        self.assertEqual(alterar(novo, "retirar", novo.itens[0].id), (novo, None))

    def test_retirada_repetida_apos_preparo_nao_muda_versao(self):
        retirado, _ = alterar(self.lote, "retirar", self.lote.itens[0].id)
        iniciado, _ = alterar(retirado, "iniciar")
        self.assertEqual(alterar(iniciado, "retirar", retirado.itens[0].id), (iniciado, None))
        with self.assertRaises(ErroPreparo):
            alterar(iniciado, "retirar", retirado.itens[1].id)

    def test_retirar_todos_cancela_e_nao_permite_preparo(self):
        lote = self.lote
        for item in lote.itens:
            lote, evento = alterar(lote, "retirar", item.id)
        self.assertEqual((lote.status, lote.versao), ("cancelado", 2))
        self.assertEqual(evento.status, "cancelado")
        for acao in ("iniciar", "finalizar"):
            with self.subTest(acao=acao), self.assertRaises(ErroPreparo):
                alterar(lote, acao)
        self.assertEqual(alterar(lote, "retirar", lote.itens[0].id), (lote, None))

    def test_item_desconhecido(self):
        with self.assertRaises(ErroPreparo) as erro:
            alterar(self.lote, "retirar", uuid4())
        self.assertEqual(erro.exception.status, 404)

    def test_limite_de_versao_nao_impede_retry(self):
        dados = self.lote.model_dump()
        dados["versao"] = MAX_INT
        limite = SnapshotCozinha.model_validate(dados)
        with self.assertRaises(ErroPreparo):
            alterar(limite, "iniciar")
        dados["status"] = "pronto"
        pronto = SnapshotCozinha.model_validate(dados)
        self.assertEqual(alterar(pronto, "finalizar"), (pronto, None))

    def test_duplicata_inicial_preserva_avanco_e_retirada(self):
        retirado, _ = alterar(self.lote, "retirar", self.lote.itens[0].id)
        iniciado, _ = alterar(retirado, "iniciar")
        validar_duplicata(iniciado, self.inicial)
        self.assertEqual(iniciado.versao, 2)

    def test_duplicata_incompativel_e_recusada(self):
        for campo, valor in {"pedidoId": uuid4(), "garcomId": uuid4(), "mesaNumero": 9,
                             "loteId": uuid4(), "criadoEm": "2026-01-01T00:00:00Z"}.items():
            with self.subTest(campo=campo), self.assertRaises(ValueError):
                dados = {**self.inicial.model_dump(), campo: valor}
                validar_duplicata(self.lote, EventoPreparo.model_validate(dados))
        for campo, valor in {"id": uuid4(), "nomeProduto": "Outro", "quantidade": 3}.items():
            with self.subTest(item=campo), self.assertRaises(ValueError):
                dados = self.inicial.model_dump()
                dados["itens"][0][campo] = valor
                validar_duplicata(self.lote, EventoPreparo.model_validate(dados))

    def test_envelope_json_e_ordenacao(self):
        recebido = EventoPreparo.model_validate_json(self.inicial.model_dump_json())
        self.assertEqual(recebido, self.inicial)
        ids = [str(item.id) for item in recebido.snapshot().itens]
        self.assertEqual(ids, sorted(ids))

    def test_ids_externos_exigem_uuid_canonico(self):
        original = self.inicial.model_dump(mode="json")
        for campo in ("loteId", "pedidoId", "garcomId", "eventId"):
            for invalido in ("AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA", original[campo].replace("-", ""),
                             "{" + original[campo] + "}", "urn:uuid:" + original[campo]):
                with self.subTest(campo=campo, valor=invalido), self.assertRaises(ValidationError):
                    EventoPreparo.model_validate({**original, campo: invalido})
        original["itens"][0]["id"] = "{" + original["itens"][0]["id"] + "}"
        with self.assertRaises(ValidationError):
            EventoPreparo.model_validate(original)

    def test_envelopes_invalidos(self):
        alteracoes = [
            {"mesaNumero": True}, {"mesaNumero": 0}, {"mesaNumero": MAX_INT + 1},
            {"mesaNumero": "1"}, {"versao": -1}, {"versao": 1},
            {"versao": True}, {"versao": MAX_INT + 1}, {"loteId": "invalido"},
            {"criadoEm": datetime(2026, 1, 1)}, {"ocorridoEm": "2026-01-01T01:00:00+01:00"},
            {"criadoEm": 1_700_000_000}, {"ocorridoEm": "1700000000"},
            {"status": "pronto"}, {"itens": []}, {"extra": "indevido"},
        ]
        for alteracao in alteracoes:
            with self.subTest(alteracao=alteracao), self.assertRaises(ValidationError):
                EventoPreparo.model_validate({**self.inicial.model_dump(), **alteracao})
        for campo in self.inicial.model_dump():
            with self.subTest(ausente=campo), self.assertRaises(ValidationError):
                dados = self.inicial.model_dump()
                del dados[campo]
                EventoPreparo.model_validate(dados)

    def test_itens_invalidos(self):
        for alteracao in ({"nomeProduto": " "}, {"quantidade": 0}, {"quantidade": 1.5},
                          {"quantidade": True}, {"quantidade": MAX_INT + 1},
                          {"removido": True}, {"removido": "false"}):
            with self.subTest(alteracao=alteracao), self.assertRaises(ValidationError):
                dados = self.inicial.model_dump()
                dados["itens"][0].update(alteracao)
                EventoPreparo.model_validate(dados)
        with self.assertRaises(ValidationError):
            evento_inicial(itens=[self.inicial.itens[0], self.inicial.itens[0]])

    def test_estado_cancelado_exige_todos_removidos(self):
        with self.assertRaises(ValidationError):
            SnapshotCozinha.model_validate({**self.lote.model_dump(), "status": "cancelado"})


if __name__ == "__main__":
    unittest.main()
