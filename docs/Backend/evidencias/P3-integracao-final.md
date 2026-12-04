# Evidência — Integração Final da Equipe no Minikube (P1 + P2 + P3)

- **Data:** 2026-12-03
- **Branch / Base Git:** `feat/integracao-final` (a partir de `origin/main` @ `2120a0f`, com ajuste em `scripts/implantar-minikube.ps1` para incluir `pedidos:p1`)
- **Ambiente:** Windows 11 Pro · PowerShell · Docker `29.4.0` · Minikube `v1.39.0` (`driver=docker`) · `kubectl` `v1.34.1` · Kubernetes `v1.37.0`
- **Responsável pela consolidação (P3):** Cainã Farias da Silva

> Nenhum segredo, senha, hash ou token JWT consta neste arquivo. Credenciais locais de teste permaneceram apenas em `.secrets/acessos-minikube.json` (ignorado pelo Git) e no Secret `restaurante-secrets` do cluster.

---

## 1. Validação do Frontend Integrado (Garçom + Cozinha + Gerente)

Executado em `frontend/` sobre a base unificada (`2120a0f`):
- `npm run typecheck` (`tsc -b --noEmit`): **PASS**
- `npm run lint` (`oxlint`): **PASS** (`0` warnings, `0` errors em `71` arquivos)
- `npm run build`: **PASS** (`dist/` gerado em `1.49s`)

---

## 2. Implantação Completa no Minikube (7 Pods + 2 PVCs)

Comando executado na raiz do repositório após ajuste de `scripts/implantar-minikube.ps1` (`-TagP1 p1`, `-TagP2 p2`, `-Tag p3`):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/implantar-minikube.ps1
```

Resultado confirmado via `kubectl get pods,svc,pvc -n restaurante`:
- **7/7 pods `1/1 Running`**: `postgres`, `rabbitmq`, `pedidos` (`restaurante/pedidos:p1`), `cardapio` (`restaurante/cardapio:p3`), `cozinha` (`restaurante/cozinha:p2`), `notificacoes` (`restaurante/notificacoes:p2`), `gateway` (`restaurante/gateway:p3`).
- **7/7 Services ativos** nas portas contratuais (`postgres:5432`, `rabbitmq:5672`, `pedidos:8000`, `cardapio:8000/50051`, `cozinha:8000`, `notificacoes:3001`, `gateway:8080`).
- **2/2 PVCs `Bound`**: `postgres-data` e `rabbitmq-data` (UIDs e dados preservados).

---

## 3. Ensaio Integrado Ponta a Ponta + Queda Real de RabbitMQ (CT-01–CT-10, CT-13, CT-14)

Executado em `services/notificacoes/` com `port-forward` ativo em `svc/gateway` (`8080`) e `svc/notificacoes` (`3001`):

```powershell
$env:P2_K8S_INTEGRADO = '1'
$env:P2_K8S_FALHAS = '1'
npm.cmd run test:integrado
```

- **Resultado:** **APROVADO** (`1 pass, 0 fail`, `82.67s`, exit code `0`).
- **Identificadores do ensaio (`resultado.json`):**
  - `pedidoId`: `e9b5dc80-5329-4d2c-b951-9546274d72f9`
  - `lotes`: `461bb7db-8d49-416e-a232-d402dcda90ee` (rodada 1) e `5cbd203b-6dd4-4856-8dab-f85db2fdd970` (rodada 2)
  - `verificações`: `6/6` aprovadas — login multi-perfil, 2 clientes Socket.IO autenticados, abertura de comanda exclusiva + bloqueio `403` do 2º garçom, inclusão de item via gRPC `cardapio:50051`, **escala de `rabbitmq` a `0` na confirmação (`503` + retry autônomo de `pedidos`) e na finalização (`503` + drenagem de outbox na `cozinha` sem nova versão)**, entrega de alerta `pedido.pronto` somente ao garçom responsável, reconexão Socket.IO + reconsulta REST, entrega/encerramento idempotentes e preservação dos PVCs.

---

## 4. Medição de Latência — CT-12 / RNF01 (limite ≤ 2000 ms)

10 consultas autenticadas consecutivas em cada rota via `http://localhost:8080` (`port-forward` para `svc/gateway`):

| Rota | Perfil | Amostras | HTTP 200 | Mín. (ms) | Média (ms) | Máx. (ms) | Status RNF01 |
|---|---|---:|---:|---:|---:|---:|---|
| `GET /api/mesas` | `gerente` | 10 | 10/10 | 26,93 | 32,46 | 45,04 | **APROVADO** |
| `GET /api/produtos` | `gerente` | 10 | 10/10 | 23,78 | 33,56 | 57,52 | **APROVADO** |
| `GET /api/cozinha/lotes` | `cozinha` | 10 | 10/10 | 25,60 | 30,93 | 42,36 | **APROVADO** |

---

## 5. Correlação de Mecanismos Distribuídos — CT-15 (REST + gRPC + AMQP + Socket.IO)

Fluxo correlacionado observado nos logs dos pods para `pedidoId=e9b5dc80-5329-4d2c-b951-9546274d72f9` e `loteId=461bb7db-8d49-416e-a232-d402dcda90ee`:
- **REST (`gateway` → `pedidos` / `cozinha`):** `POST /api/pedidos/e9b5dc80-.../itens` (`201`), `POST .../lotes` (`503` durante queda simulada do broker + retry), `POST /api/cozinha/lotes/461bb7db-.../iniciar` (`200`), `POST .../finalizar` (`503` + drenagem outbox), `POST /api/pedidos/e9b5dc80-.../lotes/461bb7db-.../entregar` (`200`), `POST .../encerrar` (`200`).
- **gRPC (`pedidos` → `cardapio:50051`):** `ValidarProduto` executado com sucesso no canal gRPC real (`disponivel=True`, latência pós-aquecimento `13–14 ms`).
- **AMQP (`pedidos` ↔ `rabbitmq` ↔ `cozinha`):** `INFO cozinha.amqp recebido ... tipo=pedido.criado versao=0` → `operacao_gravada acao=iniciar versao=1` → `publicado tipo=pedido.em_preparacao versao=1` → `acao=finalizar versao=2` (`eventId=2bab04e9-...`, `tipo=pedido.pronto`).
- **Socket.IO (`notificacoes`):** `acao="socket_emitido" pedidoId="e9b5dc80-..." loteId="461bb7db-..." eventId="2bab04e9-..." tipo="pedido.pronto" versao=2`.

---

## 6. Observações e Limitações Registradas

- **Cold-start gRPC em `pedidos`:** na primeira chamada gRPC imediatamente após a subida do pod `pedidos`, a abertura inicial do canal levou `3,02s` e atingiu `DEADLINE_EXCEEDED` frente ao valor padrão `GRPC_TIMEOUT_SECONDS=2.0` em `services/pedidos/app/config.py`; todas as chamadas subsequentes no mesmo canal levaram `13–14 ms`. Recomenda-se expor `GRPC_TIMEOUT_SECONDS=5.0` no `k8s/pedidos.yaml` em revisão conjunta com P1.
- **Logs `INFO` em `cardapio`/`pedidos`:** o `uvicorn.access` registra HTTP `200`/`201`, enquanto loggers `app.*` desses dois serviços permanecem sem handler `INFO` no stdout padrão (evidência gRPC complementada por chamada direta `pedidos -> cardapio:50051` e status `201` de inclusão de item).
- **Limitações arquiteturais previstas:** cluster local de 1 réplica por serviço (`strategy: Recreate`), consistência eventual entre Pedidos e Cozinha, e ausência de fila offline durável para alertas Socket.IO (recuperados via REST).
