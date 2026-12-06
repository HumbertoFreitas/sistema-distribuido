import logging

import uvicorn
from app.config import Settings
from app.api.app import create_app


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = Settings.from_env()
    uvicorn.run(create_app(settings=settings), host=settings.http_host, port=settings.http_port)


if __name__ == '__main__':
    main()
