# Evidência de Implantação e Testes — P3 (Minikube)

- **Data:** 2026-12-01
- **Branch:** `feat/p3-infra` (base `d3bd96b` + Entrega 5)
- **Escopo validado:** P3 (`infra/`, `k8s/` comuns + `cardapio` + `gateway`, Dockerfiles `cardapio` e `gateway`, SPA React compilada no Gateway)
- **Pendência de integração:** `pedidos` (P1) e `cozinha`/`notificacoes` (P2) ainda não integrados na `main`; os cenários que dependem desses serviços estão registrados como parciais em [10-testes.md](../../Requisitos/10-testes.md).
- **Segurança:** nenhuma senha, DSN, token JWT ou segredo bruto consta neste documento.

## 1. Ambiente e Versões

- **Docker Server:** `29.4.0`
- **Minikube:** `v1.39.0` (driver `docker`, base image `v0.0.51`)
- **kubectl Client:** `v1.34.1` (`Kustomize v5.7.1`)
- **Kubernetes Server:** `v1.37.0`
- **Imagens base:** `python:3.14.4-slim-bookworm`, `node:24.15.0-bookworm-slim`, `postgres:16-alpine`, `rabbitmq:4.2-alpine` (`v4.2.9`)

## 2. Builds Docker (contexto: raiz do repositório)

| Imagem | Dockerfile | Resultado | Tamanho | Observação |
|---|---|---|---|---|
| `restaurante/cardapio:p3` | `services/cardapio/Dockerfile` | PASS | `290MB` | Stubs gRPC gerados no build a partir de `docs/API/cardapio.proto` |
| `restaurante/gateway:p3` | `services/gateway/Dockerfile` | PASS | `367MB` | Build multi-stage com `frontend` (`tsc -b` + `vite build`) e `gateway` (`tsc`) |

## 3. Implantação no Minikube (`namespace: restaurante`)

Comandos executados:
1. `minikube start --driver=docker`
2. `kubectl apply -f k8s/namespace.yaml`
3. Criação do Secret `restaurante-secrets` com as 13 chaves de `k8s/secret.example.yaml` e os 4 usuários seed (`garcom1`, `garcom2`, `cozinha`, `gerente`, UUIDs fixos `00000000-0000-4000-8000-000000000001..0004`, hashes bcrypt `$2b$12$`).
4. `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/implantar-minikube.ps1 -SemBuild`

Resultado do rollout (`kubectl rollout status` — todos `successfully rolled out`):
- `deployment/postgres`
- `deployment/rabbitmq`
- `deployment/cardapio`
- `deployment/gateway`

Estado observado (`kubectl get pods,svc,pvc -n restaurante -o wide`):

```text
pod/cardapio-697d67874-hmbzt   1/1   Running   0   10.244.0.9    minikube
pod/gateway-67f9db784f-7kxzn   1/1   Running   0   10.244.0.10   minikube
pod/postgres-86dd6f459c-65k4x  1/1   Running   0   10.244.0.11   minikube
pod/rabbitmq-7f45ccf849-kl2lp  1/1   Running   0   10.244.0.12   minikube

service/cardapio   ClusterIP   10.109.176.45   8000/TCP,50051/TCP
service/gateway    ClusterIP   10.104.233.235  8080/TCP
service/postgres   ClusterIP   10.108.214.226  5432/TCP
service/rabbitmq   ClusterIP   10.98.212.194   5672/TCP

pvc/postgres-data   Bound   1Gi   RWO   standard
pvc/rabbitmq-data   Bound   1Gi   RWO   standard
```

## 4. Casos de Teste Executados (Escopo P3)

### CT-13 — Isolamento PostgreSQL e Persistência pós-restart
- **Isolamento de bancos:**
  - Role `cardapio`: conectou em `cardapio` (OK); negado em `pedidos` e `cozinha` (`FATAL: permission denied for database`).
  - Role `pedidos`: conectou em `pedidos` (OK); negado em `cardapio` e `cozinha`.
  - Role `cozinha`: conectou em `cozinha` (OK); negado em `cardapio` e `pedidos`.
- **Persistência pós-restart (`kubectl rollout restart deployment/postgres deployment/rabbitmq -n restaurante`):**
  - Pré-restart: `3` produtos seed em `cardapio`; RabbitMQ `Node name: rabbit@localhost`.
  - Pós-restart: PVCs `postgres-data` e `rabbitmq-data` permaneceram `Bound`; `3` produtos mantidos; RabbitMQ manteve `Node name: rabbit@localhost`.

### CT-01, CT-10, CT-11 — Gateway, Autenticação, RBAC e SPA (`port-forward svc/gateway`)
- `GET /health` → `200 {"status":"ok"}`
- `GET /ready` → `200 {"status":"ok"}`
- `GET /config.json` → `200 {"socketUrl":"http://localhost:3001"}`
- `GET /` → `200 text/html; charset=utf-8` com `<div id="root">`
- `POST /api/auth/login` (`gerente` e `garcom1`) → `200` com JWT; senha inválida → `401`
- `GET /interno/test` (`Accept: text/html`) → `404 application/json` (sem fallback HTML)
- `GET /api/rota-inexistente` (`Accept: text/html`) → `404 application/json` (sem fallback HTML)

### CT-03 — Cardápio REST (`/api/produtos`) e gRPC (`:50051`)
- **REST via Gateway:**
  - `GET /api/produtos` sem token → `401`
  - `GET /api/produtos` (`garcom1`) → `200` (`count=2`, somente disponíveis)
  - `GET /api/produtos` (`gerente`) → `200` (`count=3`, todos os seed)
  - `POST /api/produtos` (`garcom1`) → `403`
  - `POST` (`201`) → `PATCH` (`200`) → `DELETE` (`204`) como `gerente` (item sintético limpo ao final)
- **gRPC (`restaurante.cardapio.v1.Cardapio/ValidarProduto` via `port-forward svc/cardapio 50051:50051`):**
  - UUID `11111111-1111-4111-8111-111111111111` → OK (`Suco`, `800`, `disponivel=True`)
  - UUID `33333333-3333-4333-8333-333333333333` → OK (`Sopa`, `1200`, `disponivel=False`)
  - UUID inexistente → `NOT_FOUND`; UUID malformado → `INVALID_ARGUMENT`

### Integração PostgreSQL real (`services/cardapio`)
- Executado contra o PostgreSQL do Minikube via `port-forward svc/postgres`:
  - `.\.venv\Scripts\python.exe -m pytest tests/integration/test_postgres_real.py -v` → **`1 passed in 1.34s`** (`test_postgres_bootstrap_and_concurrency`).
