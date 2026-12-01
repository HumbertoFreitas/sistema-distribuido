import uvicorn
from app.config import Settings
from app.api.app import create_app


def main():
    settings = Settings.from_env()
    uvicorn.run(create_app(settings=settings), host=settings.http_host, port=settings.http_port)


if __name__ == '__main__':
    main()
