# Context: repository root (docker build -f services/cardapio/Dockerfile .).
FROM python:3.14.4-slim-bookworm AS builder
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /build/services/cardapio
COPY services/cardapio/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY services/cardapio/app ./app
COPY services/cardapio/migrations ./migrations
COPY services/cardapio/seeds ./seeds
COPY docs/API/cardapio.proto /build/docs/API/cardapio.proto
RUN CARDAPIO_PROTO_PATH=/build/docs/API/cardapio.proto python -m app.infrastructure.grpc.generate_stubs

FROM python:3.14.4-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/opt/venv/bin:$PATH"
WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY --from=builder /build/services/cardapio/app ./app
COPY --from=builder /build/services/cardapio/migrations ./migrations
COPY --from=builder /build/services/cardapio/seeds ./seeds
USER 10001
EXPOSE 8000 50051
CMD ["python", "-m", "app.main"]
