# Sistema de Gestão de Cozinha e Restaurante

**Universidade Federal do Ceará — Campus de Crateús**  
Ciência da Computação · Sistemas Distribuídos · Prof. Anderson Almada · 2026.2

Equipe (conforme documentos fornecidos): Cainã Farias da Silva (571482), Humberto (566061) e Railton Araújo Mororó (570404).

**Documento consolidado após integração P1 + P2 + P3 no Minikube (03/12/2026).**

## 1. Descrição da aplicação

O sistema informatiza o atendimento do restaurante Sabor e Arte. Garçons consultam mesas e cardápio, abrem comandas, adicionam itens e os confirmam para a cozinha. A cozinha acompanha os lotes de preparo, inicia e finaliza o trabalho; o garçom responsável recebe alerta em tempo real e registra a entrega. Novos itens podem ser enviados durante o atendimento; a conta somente encerra quando todos os itens enviados tiverem sido entregues. Gerentes mantêm mesas e produtos e consultam dados operacionais básicos. A interface proposta é uma SPA React/TypeScript responsiva com acesso autenticado por perfil.

## 2. Arquitetura da solução

![Arquitetura](Requisitos/diagrams/arquitetura.png)

Gateway serve o build estático da SPA e recebe HTTP/REST e roteia para Mesas e Pedidos, Cardápio e Cozinha. Pedidos valida produto e preço por gRPC, persiste comandas e publica `pedido.criado` no RabbitMQ. Cozinha consome o evento, controla o preparo e publica mudanças de estado. Pedidos recebe as mudanças para manter a comanda consistente; Notificações consome `pedido.pronto` e emite Socket.IO ao garçom autenticado. PostgreSQL preserva os dados de cada domínio em bancos lógicos separados, conforme baseline proposta. Kubernetes é a implantação escolhida.

## 3. Tecnologias utilizadas (planejadas; conferir versões reais)

Python/FastAPI, Node.js/TypeScript/Fastify, HTTP/REST, gRPC/Protocol Buffers, RabbitMQ/AMQP, Socket.IO/WebSocket, PostgreSQL, Docker e Kubernetes. Frontend: React + TypeScript + Vite, React Router (modo declarativo, pacote `react-router`), Tailwind CSS, shadcn/ui com Base UI, Lucide React, Axios, Socket.IO Client e Context API para sessão. Justificativas no [documento de arquitetura](Requisitos/05-arquitetura.md) e [ADRs](Requisitos/09-decisoes-arquiteturais.md).

## 4. Repositório GitHub e execução

- **Link:** `https://github.com/HumbertoFreitas/sistema-distribuido`
- **Base integrada:** `main` (`2120a0f`) + consolidação final em `feat/integracao-final` (03/12/2026)
- **Ambiente Kubernetes validado:** Windows 11 · Docker `29.4.0` · Minikube `v1.39.0` (`--driver=docker`) · `kubectl` `v1.34.1` · Kubernetes `v1.37.0`
- **Execução reproduzível:**
  1. `minikube start --driver=docker`
  2. `kubectl apply -f k8s/namespace.yaml`
  3. `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/preparar-secrets.ps1`
  4. `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/implantar-minikube.ps1`
  5. Expor acesso local com `kubectl port-forward -n restaurante svc/gateway 8080:8080` e `kubectl port-forward -n restaurante svc/notificacoes 3001:3001`.

## 5. Participação dos integrantes

| Função | Integrante | Contribuições previstas | Contribuições efetivamente realizadas |
|---|---|---|---|
| P1 | Railton Araújo Mororó (570404) | Mesas, Pedidos, banco, tela React do garçom | Implementou `services/pedidos` (migrations, seeds, domínio, REST, JWT, cliente gRPC Cardápio, outbox/consumidor RabbitMQ, Dockerfile, `k8s/pedidos.yaml`, `31/31` testes pytest com Postgres/RabbitMQ reais) e `frontend/src/features/garcom/` + `GarcomPage.tsx` (`4/4` Playwright), com evidência em `docs/Backend/evidencias/P1-pedidos.md`. |
| P2 | Humberto (566061) | Cozinha, Notificações, mensageria, cliente Socket.IO e painel React | Implementou `services/cozinha`, `services/notificacoes` (Socket.IO autenticado, AMQP), `frontend/src/features/cozinha/`, `socket.ts`, Dockerfiles, `k8s/{cozinha,notificacoes}.yaml`, suítes de recuperação e integração K8s (`test:gateway`, `test:kubernetes`, `test:integrado`), com evidências em `docs/Backend/evidencias/P2-*.md`. |
| P3 | Cainã Farias da Silva (571482) | Cardápio, Gateway, autenticação, base React e painel gerente, Kubernetes e liderança técnica/integração | Implementou `services/cardapio` (REST + gRPC `:50051`, migrations/seeds, `144` pytest + `test_postgres_real.py`), `services/gateway` (Fastify, JWT/bcrypt, RBAC, proxy, host SPA, `12/12` testes), base compartilhada/auth/painel do gerente (`48` Playwright), infra comum K8s (`postgres`, `rabbitmq`, `namespace`, `configmap`, `secret.example`, `scripts/{preparar-secrets,implantar-minikube}.ps1`) e consolidação integrada final (`docs/Backend/evidencias/P3-implantacao.md` e `P3-integracao-final.md`). |

## 6. Demonstração e validação

- **Implantação efetiva (CT-13 / RNF03):** `7/7` pods `1/1 Running` (`postgres`, `rabbitmq`, `pedidos:p1`, `cardapio:p3`, `cozinha:p2`, `notificacoes:p2`, `gateway:p3`), `7/7` Services ativos e `2/2` PVCs `Bound` (`postgres-data`, `rabbitmq-data`), com persistência validada após reinícios controlados de `pedidos`, `cozinha`, `cardapio` e `postgres`.
- **Fluxo distribuído completo e falha real de broker (CT-01–CT-10, CT-14):** `P2_K8S_INTEGRADO=1 P2_K8S_FALHAS=1 npm run test:integrado` aprovado (`1 pass, 0 fail`, `82,67s`), cobrindo login multi-perfil, mesa exclusiva, bloqueio `403` de 2º garçom, validação gRPC no Cardápio, 2 rodadas completas via RabbitMQ, **queda real do pod `rabbitmq`** (`503` + retry/outbox autônomo em Pedidos e Cozinha), alerta Socket.IO direcionado apenas ao garçom responsável, entrega e encerramento idempotentes.
- **Tempo de resposta (CT-12 / RNF01 ≤ 2000 ms):** 10 consultas autenticadas por rota via Gateway no Minikube — `GET /api/mesas` máx. **45,04 ms** (média `32,46 ms`), `GET /api/produtos` máx. **57,52 ms** (média `33,56 ms`), `GET /api/cozinha/lotes` máx. **42,36 ms** (média `30,93 ms`).
- **Evidência de mecanismos (CT-15):** correlação ponta a ponta registrada em `docs/Backend/evidencias/P3-integracao-final.md` (sem segredos) entre REST (`gateway`/`pedidos`), gRPC (`cardapio:50051`), AMQP (`rabbitmq`/`cozinha`) e Socket.IO (`notificacoes`).
- **Limitações registradas:** cluster local de 1 réplica por serviço (`strategy: Recreate`), consistência eventual entre Pedidos e Cozinha, ausência de fila offline durável para alertas Socket.IO (estado recuperado via REST) e cold-start da 1ª chamada gRPC em `pedidos` (`~3,02s` frente ao timeout padrão `2,0s`; chamadas subsequentes em `13–14 ms`).
