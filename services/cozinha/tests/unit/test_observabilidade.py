import logging
import unittest
from unittest.mock import MagicMock, patch

from app.infrastructure.mensageria import Publicador
from app.observabilidade import configurar_logs
from tests.cenarios import evento_inicial


class ObservabilidadeTests(unittest.TestCase):
    def test_info_ativo_sem_alterar_root_ou_duplicar_handlers(self):
        logger = logging.getLogger("cozinha")
        anterior = (logger.level, logger.propagate, logger.handlers[:])
        root = logging.getLogger()
        nivel_root, handlers_root = root.level, root.handlers[:]
        self.addCleanup(self.restaurar, logger, anterior)
        logger.handlers = []
        configurar_logs()
        configurar_logs()
        self.assertEqual(len(logger.handlers), 1)
        self.assertTrue(logging.getLogger("cozinha.amqp").isEnabledFor(logging.INFO))
        self.assertFalse(logger.propagate)
        self.assertEqual((root.level, root.handlers), (nivel_root, handlers_root))

    @staticmethod
    def restaurar(logger, anterior):
        logger.setLevel(anterior[0])
        logger.propagate = anterior[1]
        logger.handlers = anterior[2]

    def test_publicacao_correlacionada_e_erro_sem_credenciais(self):
        evento = evento_inicial()
        repo = MagicMock()
        repo.pendentes.return_value = [evento]
        publicador = Publicador(repo, "amqp://privado:senha@host/%2F")
        with patch("app.infrastructure.mensageria.conectar"):
            with self.assertLogs("cozinha.amqp", level="INFO") as logs:
                self.assertTrue(publicador.publicar_lote(evento.loteId))
        texto = " ".join(logs.output)
        for valor in (evento.pedidoId, evento.loteId, evento.eventId, evento.tipo):
            self.assertIn(str(valor), texto)
        self.assertIn("versao=0", texto)
        repo.marcar_publicado.assert_called_once_with(evento.eventId)
        repo.reset_mock()
        with patch("app.infrastructure.mensageria.conectar", side_effect=OSError(publicador.url)):
            with self.assertLogs("cozinha.amqp", level="WARNING") as logs:
                self.assertFalse(publicador.publicar_lote(evento.loteId))
        self.assertNotIn("privado", " ".join(logs.output))
        self.assertNotIn("senha", " ".join(logs.output))
        repo.marcar_publicado.assert_not_called()
