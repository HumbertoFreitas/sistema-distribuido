# Pedidos e Mesas — P1

Responsável: **Railton Araújo Mororó** (P1 — Mesas, Pedidos e Dados; pendente de registro nominal coletivo em [coordenação](../../docs/Agentes/00-coordenacao.md) e [status](../../docs/Requisitos/13-status.md)). Implementação conforme [perfil P1](../../docs/Agentes/P1-pedidos.md) e [contrato](../../docs/API/Contrato_API.md), §§4.2, 4.3, 5 e 7.1–7.2.

> **Nota sobre branches:** o código do serviço (`services/pedidos/`), `services/pedidos/Dockerfile` e `k8s/pedidos.yaml` estão nas branches `feat/p1-pedidos` → `feat/p1-mensageria` → `feat/p1-infra`, enquanto o painel do garçom está em `feat/p1-garcom` ([README da feature](../../frontend/src/features/garcom/README.md)).

## Implementado

- **Domínio e regras (`RN01–RN10`):** cadastro/manutenção de mesas, abertura única de comanda por mesa (`pedido_mesa_aberta_uidx`), titularidade por garçom, cálculo inteiro em centavos dentro da faixa segura JSON (`<= 9007199254740991`), estado agregado da comanda derivado dos lotes, entrega e encerramento idempotentes.
- **PostgreSQL (`migrations/001_pedidos.sql`, `seeds/001_seed_mesas.sql`):** tabelas `mesa`, `pedido` (com `mesa_numero` imutável em snapshot), `lote`, `item_pedido` e `evento_pendente`, além do seed idempotente das mesas 1, 2 e 3.
- **API FastAPI:** `/health`, `/ready`, `/api/mesas` (`GET`, `POST`, `PATCH`, `DELETE`), `/api/pedidos` (`GET`, `POST`), `/api/pedidos/{id}` (`GET`), `/itens` (`POST`, `DELETE`), `/lotes` (`POST`), `/entregar` (`POST`) e `/encerrar` (`POST`); validação JWT HS256 (`sub`, `role`, `exp`) e envelope comum de erros.
- **gRPC para Cardápio (`app/infrastructure/grpc/`):** stubs gerados a partir da fonte única [cardapio.proto](../../docs/API/cardapio.proto) (`generate_stubs.py`); cliente síncrono com deadline padrão de `2.0` s (`GRPC_TIMEOUT_SECONDS`), validação estrita da resposta e mapeamento de `INVALID_ARGUMENT`, `NOT_FOUND`, `disponivel=false` e indisponibilidade.
- **Retirada interna na Cozinha (`app/infrastructure/cozinha_client.py`):** chamada síncrona `DELETE /interno/lotes/{id}/itens/{itemId}` com `X-Internal-Service-Token`, fora de transações SQL, aplicando o snapshot retornado pela Cozinha em transação posterior.
- **Mensageria RabbitMQ (`app/infrastructure/messaging/`):** declaração idempotente da exchange `restaurante.eventos` e das três filas canônicas; `PublicadorPedidos` com `confirm_delivery()` e `mandatory=True`, `LoopOutbox` periódico (`2.0` s) e `ConsumidorStatus` na fila `pedidos.status` com ACK após commit e rejeição sem requeue para envelopes inválidos.

## Variáveis de ambiente obrigatórias

| Variável | Origem no Kubernetes | Descrição |
|---|---|---|
| `DATABASE_URL` | Secret `restaurante-secrets` (`PEDIDOS_DATABASE_URL`) | DSN PostgreSQL exclusivo do banco lógico `pedidos` |
| `JWT_SECRET` | Secret `restaurante-secrets` | Segredo HS256 compartilhado (distinto de `INTERNAL_SERVICE_TOKEN`) |
| `INTERNAL_SERVICE_TOKEN` | Secret `restaurante-secrets` | Token interno compartilhado apenas com `cozinha` |
| `AMQP_URL` | Secret `restaurante-secrets` | DSN RabbitMQ (`amqp://...@rabbitmq:5672/%2F`) |
| `CARDAPIO_GRPC_TARGET` | ConfigMap `restaurante-config` | Alvo gRPC do Cardápio (ex.: `cardapio:50051`) |
| `COZINHA_URL` | ConfigMap `restaurante-config` | URL HTTP interna da Cozinha (ex.: `http://cozinha:8000`) |

Variáveis opcionais: `HTTP_HOST` (`0.0.0.0`), `HTTP_PORT` (`8000`), `GRPC_TIMEOUT_SECONDS` (`2.0`) e `COZINHA_TIMEOUT_SECONDS` (`5.0`).

## Execução local e testes

Requer Python e dependências fixadas em `requirements.txt` (instaláveis via `scripts/instalar-dependencias.ps1`) mais `pytest`. Na pasta `services/pedidos/`:

```powershell
# Gerar stubs gRPC a partir de docs/API/cardapio.proto
.\.venv\Scripts\python.exe -m app.infrastructure.grpc.generate_stubs

# Testes unitários e REST em memória (integrações reais são puladas sem as variáveis abaixo)
.\.venv\Scripts\python.exe -m pytest -v

# Iniciar servidor HTTP + workers com 1 processo (definir as 6 variáveis acima privadamente)
.\.venv\Scripts\python.exe -m uvicorn app.main:criar_app --factory --host 127.0.0.1 --port 8000 --workers 1
```

### Testes com PostgreSQL e RabbitMQ descartáveis

Com Docker local ativo e credenciais fictícias exclusivas de teste (portas restritas ao loopback; não apontar para recursos da equipe/demonstração):

```powershell
docker run --detach --rm --name p1-test-pg --env POSTGRES_USER=pedidos --env POSTGRES_PASSWORD=p1-teste-descartavel --env POSTGRES_DB=pedidos --publish 127.0.0.1:55432:5432 postgres:16-alpine
docker run --detach --rm --name p1-test-rmq --env RABBITMQ_DEFAULT_USER=p1teste --env RABBITMQ_DEFAULT_PASS=p1-teste-descartavel --publish 127.0.0.1:55672:5672 rabbitmq:4.2-alpine

$env:PEDIDOS_TEST_DATABASE_URL = 'postgresql://pedidos:p1-teste-descartavel@127.0.0.1:55432/pedidos'
$env:PEDIDOS_TEST_AMQP_URL = 'amqp://p1teste:p1-teste-descartavel@127.0.0.1:55672/%2F'
.\.venv\Scripts\python.exe -m pytest -v

Remove-Item Env:PEDIDOS_TEST_DATABASE_URL, Env:PEDIDOS_TEST_AMQP_URL
docker stop p1-test-pg p1-test-rmq
```

## Imagem Docker, Kubernetes e integração com P3

Na raiz do repositório (o contexto precisa incluir `docs/API/cardapio.proto`):

```powershell
docker build -f services/pedidos/Dockerfile -t restaurante/pedidos:p1 .
minikube image load restaurante/pedidos:p1
```

- `services/pedidos/Dockerfile` usa build multi-stage em `python:3.14.4-slim-bookworm`, gera os stubs gRPC no build, cria o usuário não-root `10001` e inicia `uvicorn` com `--workers 1`.
- `k8s/pedidos.yaml` define Deployment (`replicas: 1`, `strategy.type: Recreate`, `imagePullPolicy: IfNotPresent`, probes `/health` e `/ready`) e Service ClusterIP na porta `8000`.
- **Nota para P3:** atualmente `scripts/implantar-minikube.ps1` executa `docker build` e `minikube image load` apenas para `cardapio` e `gateway`. Até que o script seja ampliado com `pedidos` (ou enquanto reutilizar a tag `restaurante/pedidos:p1`), construir e carregar `restaurante/pedidos:p1` no Minikube antes de executar `scripts/implantar-minikube.ps1`.

As evidências de validação completa estão em [docs/Backend/evidencias/P1-pedidos.md](../../docs/Backend/evidencias/P1-pedidos.md) e o guia do painel em [frontend/src/features/garcom/README.md](../../frontend/src/features/garcom/README.md).
