# Status do Projeto

## Módulos

| Módulo | Responsável | Entregável | Situação |
|---|---|---|---|
| Mesas e Pedidos | P1 — Railton Araújo Mororó | API, regras, banco, gRPC cliente, AMQP, tela React garçom | Backend, mensageria, Dockerfile/k8s e painel React entregues nas branches P1; 31 testes backend (Postgres/RabbitMQ reais), 4 Playwright e ensaio ponta a ponta local no Minikube aprovados. Merge na main e CT-14 no cluster pendentes |
| Cozinha | P2 — Humberto | API, fila, eventos, painel React | Backend, imagem/manifests e painel entregues; 30 testes backend e 9 Playwright isolados aprovados. Composição frontend P3 e integração P1/P3 pendentes |
| Notificações | P2 — Humberto | Consumo AMQP e Socket.IO, cliente de alerta TypeScript com P1 | Servidor e cliente compartilhado implementados; 9 testes locais aprovados. Integração da tela P1 e cluster pendentes |
| Cardápio | P3 | CRUD REST e servidor gRPC | A verificar |
| Gateway | P3 | Autenticação, roteamento e build SPA, frontend comum/gerência | A verificar |
| Kubernetes | P3 coordena; cada dono entrega seus arquivos | Deployments, Services, PVCs, bootstrap privado de Secrets/configuração e execução real | A verificar |
| Documento e apresentação | Todos; P3 consolida | Contribuições, tecnologias, arquitetura, GitHub e demonstração | Minuta criada; evidências pendentes |

## Divisão de responsabilidades (sem cronograma)

- **P1 — Railton Araújo Mororó — Mesas, Pedidos e Dados (4/5):** domínio de atendimento, integridade transacional, preço por gRPC, publicação/consumo AMQP e interface React do garçom. Prova regras RN01–RN10 aplicáveis e fluxo de várias rodadas. Entrega testes, Dockerfile e configuração de Kubernetes do serviço.
- **P2 — Humberto — Cozinha e Notificações (4,5/5):** fila e transições, mensageria, alertas direcionados, painel React de cozinha e cliente Socket.IO. Coordena topologia de RabbitMQ, contratos de eventos com P1, Dockerfiles/manifests dos dois serviços e testes de comunicação.
- **P3 — Cardápio, Gateway e Kubernetes (4/5):** catálogo REST/gRPC, autenticação, estrutura React/Vite/Tailwind/shadcn, Axios, rotas/sessão, painel gerencial, infraestrutura Kubernetes, liderança técnica, integração Git e consolidação documental. Cada dono entrega sua própria configuração, não transfere todo deployment ou redação a P3.

Escala de dificuldade estimada, não medição de tempo. P1 tem maior densidade de regras; P2 maior complexidade assíncrona; P3 maior diversidade e responsabilidade de integração. A base frontend compartilhada é responsabilidade de P3; cada membro implementa sua própria tela. As estimativas anteriores continuam indicativas; React e Kubernetes podem aumentar o esforço de P3 se a equipe não tiver experiência. P1 e P2 confirmados pelos próprios integrantes; nome de P3 ainda será preenchido pela equipe.

## Critérios de conclusão

- [ ] P1/P2/P3 atribuídos nominalmente; todos contribuíram com código.
- [ ] Requisitos adotados e baseline ratificada pela equipe em docs/Agentes/00-coordenacao.md.
- [ ] `npm ci`, typecheck e build da SPA reproduzíveis; rotas diretas, sessão e UI responsiva verificadas.
- [ ] Rotas, proto e eventos reais correspondem ao contrato.
- [ ] REST, gRPC, RabbitMQ e Socket.IO exercitados no fluxo integrado.
- [ ] Kubernetes efetivamente executado; pods, Services e PVCs comprovados.
- [ ] CT-01–15 executados ou falhas/limitações explicitadas; evidências registradas.
- [ ] Documento final contém problema, funcionalidades, usuários, diagrama com direções e protocolos, tecnologias, GitHub e contribuições reais.
- [ ] README de execução testado em ambiente limpo; sem segredos no Git.
- [ ] Todos conhecem arquitetura, justificativas, mecanismos, contribuições e demonstram sistema ao vivo.

## Pendências

Atribuições de P1/P3, implementações restantes, manifests executáveis, credenciais de demonstração, integração distribuída, evidências de implantação e ratificação única da baseline continuam pendentes. A base frontend, dependências fixadas e código inicial de Cozinha já existem. Não há cronograma neste conjunto de documentos.

## Primeiro incremento P2 — evidência local

Humberto assumiu P2 e iniciou `services/cozinha/` na branch `feat/p2-cozinha-notificacoes`. Foram implementados validação de snapshot/evento inicial, transições idempotentes, retirada lógica/cancelamento, proteção de identidade, persistência PostgreSQL e estado/evento pendente na mesma transação. Os testes exercitam banco real descartável, inclusive concorrência e rollback. Reprodução e limites no [README do serviço](../../services/cozinha/README.md).

Isso cobre partes isoladas de RF06–RF10, RN07/RN08 e CT-04/05/06/14. Os CT completos continuam não executados: não houve REST/Gateway, publicação ou consumo AMQP, Socket.IO, painel ou cluster. A outbox apenas grava e lista pendências; ainda não publica nem executa retry. Sem declaração de entrega integrada ou aceite humano final.

## Segundo incremento P2 — API e AMQP

API da Cozinha e trabalhadores RabbitMQ implementados; 30 testes locais aprovados com HTTP, PostgreSQL e RabbitMQ reais. Verificação inclui JWT/perfis, retirada interna, ACK após commit, confirmação/mandatory, duplicatas, 503 com commit explícito e retomada automática no reinício. Fonte, reprodução e limites em `services/cozinha/README.md`. Não conclui CTs integrados P1/P3, Socket.IO ou Kubernetes.

## Terceiro incremento P2 — Notificações e cliente

Servidor Socket.IO/Fastify e consumidor RabbitMQ implementados, com origem exata, JWT/perfil/expiração e alertas à sala do responsável. Cliente compartilhado implementa assinatura contratual, deduplicação, reconexão e limpeza idempotente. Nove testes locais aprovados, com Socket.IO/RabbitMQ reais e fixture isolada para o cliente; typecheck/build de Notificações e typecheck/lint do frontend aprovados. Evidências e limites em `services/notificacoes/README.md`. Integração das telas P1/P3, painel de cozinha e cluster seguem pendentes.

## Quarto incremento P2 — imagens e manifests

Imagens Cozinha/Python 3.14.4 e Notificações/Node 24.15.0 construídas e executadas sem root. Readiness das duas aprovada; teste adicional do fluxo P2 entre contêineres aprovou AMQP → Cozinha/REST → Notificações/Socket.IO direcionado. Deployments/Services P2 preparados conforme nomes/Secrets/ConfigMap canônicos. A API local do contexto minikube estava indisponível; dry-run não validou schemas e nenhum recurso foi aplicado. Infraestrutura comum P3 e CT-13 continuam pendentes; teste Docker não substitui Kubernetes. Frontend também teve build aprovado.

## Quinto incremento P2 — painel da Cozinha

Feature React implementada com serviço injetado compatível com `api<T>` de P3: fila em três colunas, itens retirados, início/conclusão, polling visível de 3 s, cancelamento e descarte de respostas antigas, reconciliação de falhas incertas e limpeza ao trocar sessão/401. Sem novos clientes/sessões/rotas compartilhados ou dependências. Nove testes Playwright isolados aprovados; typecheck/build/lint e inspeção visual 360/1920 px aprovados. Reprodução e interface pública no [README da feature](../../frontend/src/features/cozinha/README.md). APIs simuladas somente no QA; a SPA ainda não monta o painel. Composição AuthContext/API/rotas P3, integração com P1 e CTs completos/Kubernetes continuam pendentes.

## Sexto incremento P2 — recuperação operacional

Os dois cenários solicitados foram aprovados em Docker real: queda/retorno de RabbitMQ com serviços/sockets ligados e SIGKILL/reinício de Cozinha, incluindo crash com broker fora e cinco eventos pendentes. Verificados preservação de fila/retiradas/cancelamento/outbox, identidade e ordem dos eventos, retomada sem novo HTTP, consumidores reconectados e alertas ao garçom correto. Sem mudanças no código de produção; a fixture foi corrigida para reler portas efêmeras após start do Docker. Suíte reproduzível em `npm run test:recuperacao`, typecheck/build aprovados e recursos exclusivos removidos. [Relatório e JSON de evidência](../Backend/evidencias/P2-recuperacao.md). Recorte P2 de CT-13/14 concluído em Docker; CTs completos com Kubernetes/P1/P3 permanecem separados.

## Sétimo incremento P2 — composição com P3 e Gateway real

Após incorporar as quatro branches P3 à main, `/cozinha` passou a montar `PainelCozinha` com `AppShell`, `ProtectedRoute`, `useAuth` e `criarServicoCozinha(api)`. Serviço estável e chave opaca por geração de sessão; sem novo transporte, credencial na feature ou mudança de contrato. Quatro cenários de composição e regressões de autenticação/gerência aprovados (33 cenários), além de build/typecheck/lint do frontend.

O ensaio `npm.cmd run test:gateway` em Notificações aprovou Chromium com build SPA, login/JWT e proxy Gateway, Cozinha/PostgreSQL e RabbitMQ reais: fila AMQP, início/conclusão com versão 2 persistida, reload direto com `/me`, perfil negado no backend, rota interna inacessível e logout. Notificações aceitou JWTs emitidos pelo Gateway e alertou somente o garçom responsável, com segundo cliente conectado sem receber o evento. Desktop 1920 px e móvel 360 px inspecionados; recursos Docker exclusivos removidos. [Evidência e reprodução](../Backend/evidencias/P2-integracao-gateway.md). Recorte RF08–RF11/UC-05/06 e CT-01/06/07/11/14; produtor Pedidos ainda é fixture, fluxo completo P1/tela de alertas/entrega e Kubernetes seguem pendentes. Não altera ratificação nem aceite humano.

## Oitavo incremento P2 — Kubernetes local

Infraestrutura P3 incorporada na branch P2 por fast-forward. Script `implantar-minikube.ps1` estendido para construir/carregar Cozinha/Notificações e selecionar `TagP2`, preservando `Tag` P3. Imagens atuais dos quatro serviços construídas; implantação local no Minikube aprovada com seis pods Ready e dois PVCs Bound. Nenhum PVC/dado existente foi removido; o cluster estava vazio e recebeu configuração privada própria.

`npm.cmd run test:kubernetes` em Notificações aprovou cenário com Chromium/build SPA no pod Gateway, login/reload `/me`, fila por AMQP entre pods, início/conclusão e Socket.IO somente ao garçom correto. Após reinícios controlados de Cozinha e PostgreSQL, o snapshot completo continuou igual e os dois PVCs preservaram seus UIDs. Desktop/móvel inspecionados. [Evidência sanitizada, comandos e limites](../Backend/evidencias/P2-kubernetes.md). Recorte P2 CT-13 agora exercitado no cluster, além de CT-01/06/07/11/14; Pedidos, confirmação gRPC, entrega/fechamento e aceite completo continuam pendentes. Ambiente local/port-forwards mantidos para inspeção humana; credenciais fora do Git.

## Entrega P1 — Pedidos, painel do garçom e integração local no Minikube

Railton Araújo Mororó assumiu P1 e entregou o backend `services/pedidos/` (domínio, migrations/seeds, API REST, JWT, cliente gRPC Cardápio, retirada interna Cozinha, outbox/RabbitMQ, Dockerfile e `k8s/pedidos.yaml` em `feat/p1-pedidos` → `feat/p1-mensageria` → `feat/p1-infra`), além do painel React do garçom em `feat/p1-garcom` ([README da feature](../../frontend/src/features/garcom/README.md) e [README do serviço](../../services/pedidos/README.md)).

Na verificação local em 01/12/2026 ([evidência P1](../Backend/evidencias/P1-pedidos.md)):
- `services/pedidos/` aprovou `31/31` testes em `pytest -v` (`0` falhas, `0` pulados) contra contêineres descartáveis reais de PostgreSQL 16 e RabbitMQ 4.2 (`test_postgres_real.py` e `test_amqp_real.py` incluídos).
- `frontend/` em `feat/p1-garcom` aprovou `typecheck`, `build`, `lint` (`oxlint`: `0` warnings/errors) e `4/4` cenários Playwright (`qa/garcom-route.spec.ts` com APIs interceptadas).
- As 5 imagens (`restaurante/pedidos:p1`, `cozinha:p2`, `notificacoes:p2`, `cardapio:p3`, `gateway:p3`) subiram no Minikube (`7/7` pods `1/1 Running`, `2/2` PVCs `Bound`) e aprovaram o fluxo real ponta a ponta via Gateway e Socket.IO (`CT-01–CT-13`, latências `<= 105,7 ms` e persistência pós-restart do pod `pedidos`).
- Limites pendentes: merge das branches P1 na `main`, ensaio `CT-14` de queda do pod `rabbitmq` no próprio cluster, atribuição nominal de P3 e ratificação coletiva Q2–Q5.

## Reconciliação das entregas P1/P2 — 03/12/2026

As branches P1 já foram incorporadas à `main`. A branch `feat/p2-integracao-gateway` reúne essa main atualizada e o incremento Kubernetes P2, preservando os registros de ambas as entregas acima. As referências anteriores a Pedidos ausente ou merge P1 pendente descrevem o estado nas respectivas rodadas de teste, não o estado atual do código. Permanecem pendentes a validação conjunta atualizada, CT-14 no cluster, ratificação Q2–Q5 e aceite completo. Nenhuma evidência de execução anterior é substituída por esta reconciliação Git.
