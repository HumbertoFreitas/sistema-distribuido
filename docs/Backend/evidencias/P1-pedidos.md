# Evidência de Implementação, Testes e Integração Minikube — P1

- **Data:** 2026-12-01
- **Responsável:** Railton Araújo Mororó (P1 — Mesas, Pedidos e Dados)
- **Branches avaliadas:** `feat/p1-infra` (`3d04806`, que inclui `feat/p1-pedidos` `40af0cf` e `feat/p1-mensageria` `a79f3ed`) + `feat/p1-garcom` (`75e5086` com correção local de preservação de erro em `useAtendimentoGarcom.ts` e asserção em `garcom-route.spec.ts`), combinadas em diretório temporário de integração sem alterar `main` nem `origin/main`.
- **Segurança:** nenhuma senha, hash, DSN ou token JWT consta neste documento.

## 1. Ambiente

- **Sistema:** Windows / PowerShell
- **Docker:** `29.6.2`
- **Minikube:** driver `docker` (`Control Plane` / `apiserver` ativos)
- **Python (host):** `3.13.6` (para execução da suíte `pytest` local) · **Imagem Docker:** `python:3.14.4-slim-bookworm`
- **Node:** `24.15.0` (frontend e Gateway)

## 2. Verificações isoladas P1

### Frontend (`feat/p1-garcom` em `frontend/`)
- `npm.cmd run typecheck` (`tsc -b --noEmit`): **PASS**
- `npm.cmd run build` (`tsc -b --noEmit && vite build`): **PASS**
- `npm.cmd run lint` (`oxlint`): **PASS** (`0 warnings`, `0 errors` em 71 arquivos)
- `npx.cmd playwright test qa/garcom-route.spec.ts --reporter=list`: **PASS** (`4 passed` em 13,2 s, com rotas `/api/*` e `/config.json` interceptadas pelo QA):
  - Fluxo completo do garçom (abrir, adicionar, enviar lote, entregar, encerrar) e parada de polling no logout;
  - Reutilização do mesmo `loteId` em `sessionStorage` após falha `503` (com verificação de visibilidade do erro `Publicação pendente.`) e bloqueio de edição de rascunhos até conciliação;
  - Fallback funcional do REST quando `/config.json` falha (`503`);
  - Layout responsivo em `360 px` sem overflow horizontal.

### Backend (`services/pedidos/` de `feat/p1-infra`)
- `python.exe -m pytest -v` com contêineres Docker descartáveis `postgres:16-alpine` e `rabbitmq:4.2-alpine` (`PEDIDOS_TEST_DATABASE_URL` e `PEDIDOS_TEST_AMQP_URL` efêmeros): **PASS — `31 passed, 0 skipped, 0 failed` in 5.77s**, incluindo:
  - `tests/integration/test_postgres_real.py::test_postgres_real_ct02_ct05_ct08_ct09_ct10` (abertura, índice único de mesa ocupada, titularidade, bloqueio de mesa ocupada, outbox na mesma transação, snapshot, entrega, segunda rodada, encerramento e preservação histórica de `mesa_numero`);
  - `tests/integration/test_amqp_real.py::test_publicacao_e_consumo_amqp_real_ct05_ct06_ct14` (publicação real de `pedido.criado` em `cozinha.pedidos`, consumo real de `pedido.em_preparacao` e `pedido.pronto`, rejeição sem requeue de mensagem inválida e descarte de versão antiga/repetida);
  - 29 testes unitários e de integração REST (`test_dominio.py`, `test_grpc_e_servico.py`, `test_publicador_outbox.py`, `test_consumidor_status.py`, `test_api_rest.py`).
- Contêineres descartáveis removidos ao término (`docker ps -a --filter "name=p1-test-"` vazio).

## 3. Builds Docker e implantação completa no Minikube (`namespace: restaurante`)

| Imagem | Dockerfile | Resultado | Tamanho |
|---|---|---|---|
| `restaurante/pedidos:p1` | `services/pedidos/Dockerfile` | PASS | `296MB` |
| `restaurante/cozinha:p2` | `services/cozinha/Dockerfile` | PASS | `234MB` |
| `restaurante/notificacoes:p2` | `services/notificacoes/Dockerfile` | PASS | `253MB` |
| `restaurante/cardapio:p3` | `services/cardapio/Dockerfile` | PASS | `290MB` |
| `restaurante/gateway:p3` | `services/gateway/Dockerfile` | PASS | `367MB` |

- As 5 imagens foram carregadas no Minikube via `minikube image load`.
- Aplicados `namespace`, Secret efêmero de demonstração (13 chaves de `k8s/secret.example.yaml`, 4 usuários seed com IDs `00000000-0000-4000-8000-000000000001..0004`), ConfigMaps `postgres-bootstrap`, `rabbitmq-config` e `restaurante-config`, e os 7 Deployments/Services (`postgres`, `rabbitmq`, `pedidos`, `cardapio`, `cozinha`, `notificacoes`, `gateway`).
- **Estado observado:** 7/7 pods `1/1 Running` (`cozinha` teve 1 restart inicial durante o rollout e estabilizou em `1/1 Running`) e 2/2 PVCs `Bound` (`postgres-data` e `rabbitmq-data`).

## 4. Roteiro real ponta a ponta no cluster (`port-forward` `8080` e `3001`)

Ensaio executado contra `http://localhost:8080` (Gateway + SPA compilada) e `http://localhost:3001` (Notificações Socket.IO), sem mocks:

- **CT-01 / CT-11:** `/health` e `/ready` (`200`), `/config.json` (`{"socketUrl":"http://localhost:3001"}`), `/` e `/garcom` servindo SPA HTML (`200`), `/interno/test` e `/api/rota-inexistente` retornando `404` JSON, login dos 4 perfis (`200`), senha inválida/sem token (`401`), `garcom1` em `POST /api/produtos` e `garcom2` em comanda alheia (`403`).
- **CT-02:** listagem das 3 mesas seed, abertura na Mesa 1 (`pedidoId: 22a685a1-28fc-4eff-9914-167e58efc7b6`), tentativa duplicada por `garcom2` (`409 MESA_OCUPADA`) e `pedidoId: null` na visão de `garcom2`.
- **CT-03:** inclusão de 2 itens disponíveis validados via gRPC real em `cardapio:50051`, produto indisponível (`409 PRODUTO_INDISPONIVEL`), inexistente (`404`) e quantidade `0` (`400`).
- **CT-04 / CT-05 / CT-06 / CT-07:**
  - Confirmação do Lote 1 (`83eeb657-18c6-4727-acd7-5bcb79cca2e2`, `201`) e retry idempotente (`200`);
  - Recepção pela Cozinha via RabbitMQ, retirada de 1 item confirmado via `DELETE /interno/lotes/.../itens/...` (`204`), início do preparo (`em_preparacao`), recusa de retirada após início (`409`) e recusa de encerramento antes da entrega (`409`);
  - Finalização (`pronto`), recebimento de `pedido.pronto` via Socket.IO exclusivamente por `garcom1` (`alertasGarcom1: 2`, `alertasGarcom2: 0`), rejeição de token inválido no handshake e projeção `pronto` em Pedidos.
- **CT-08 / CT-09:** entrega do Lote 1 (`200` + retry `200`), nova rodada com Lote 2 (`5f3925b9-a6e4-40ba-9279-556290b71fff`, contendo apenas o novo item), preparo/alerta/entrega do Lote 2 e encerramento da comanda (`status: "finalizado"`, `totalCentavos: 3800`), liberando a Mesa 1.
- **CT-10 / CT-12:** consulta histórica por `gerente` em `GET /api/pedidos` aprovada; latências máximas em 10 consultas autenticadas por rota:
  - `GET /api/mesas`: **78,9 ms**
  - `GET /api/produtos`: **105,7 ms**
  - `GET /api/cozinha/lotes`: **100,3 ms** (todas `<= 2000 ms`, `RNF01`).
- **CT-13 (persistência pós-restart):** `kubectl rollout restart deployment/pedidos -n restaurante` concluído (`1/1 Running`); nova consulta via Gateway retornou a comanda `22a685a1-28fc-4eff-9914-167e58efc7b6` com `status: "finalizado"`, `totalCentavos: 3800`, `mesaNumero: 1` e `lotes: 2`.

## 5. Limites e pendências

- O cenário de queda/retorno do pod `rabbitmq` dentro do próprio Minikube durante operação ativa (`CT-14` integrado no cluster) não foi exercitado neste ensaio; a recuperação com broker real foi validada no recorte P1 via `test_amqp_real.py` e testes unitários de outbox.
- Os logs padrão `INFO` de aplicação Python/Fastify (`logger.info`) não são emitidos sem configuração explícita de nível `INFO` no logger raiz; os 4 protocolos foram comprovados pela execução real entre os pods e registros HTTP/internos observados (`kubectl logs`).
- Merges de `feat/p1-infra` e `feat/p1-garcom` na `main`, ratificação coletiva Q1–Q5 e atualização nominal em `README.md`, `00-coordenacao.md`, `10-testes.md` e `13-status.md` dependem de coordenação com P2 e P3.
