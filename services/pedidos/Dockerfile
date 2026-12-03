# Context: repository root (docker build -f services/pedidos/Dockerfile -t restaurante/pedidos:p1 .).
FROM python:3.14.4-slim-bookworm AS builder
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /build/services/pedidos
COPY services/pedidos/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY services/pedidos/app ./app
COPY services/pedidos/migrations ./migrations
COPY services/pedidos/seeds ./seeds
COPY docs/API/cardapio.proto /build/docs/API/cardapio.proto
RUN CARDAPIO_PROTO_PATH=/build/docs/API/cardapio.proto python -m app.infrastructure.grpc.generate_stubs

FROM python:3.14.4-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/opt/venv/bin:$PATH"
RUN useradd --uid 10001 --user-group --no-create-home restaurante
WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY --from=builder /build/services/pedidos/app ./app
COPY --from=builder /build/services/pedidos/migrations ./migrations
COPY --from=builder /build/services/pedidos/seeds ./seeds
USER 10001:10001
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:criar_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
