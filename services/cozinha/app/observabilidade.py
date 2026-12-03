"""Logs do domínio sem habilitar logs de drivers ou objetos de requisição."""

import logging


def configurar_logs() -> None:
    logger = logging.getLogger("cozinha")
    logger.setLevel(logging.INFO)
    logger.propagate = False
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(levelname)s %(name)s %(message)s"))
        logger.addHandler(handler)
