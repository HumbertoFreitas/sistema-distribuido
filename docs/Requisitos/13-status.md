# Status do Projeto

## Módulos

| Módulo | Responsável | Entregável | Situação |
|---|---|---|---|
| Mesas e Pedidos | P1 | API, regras, banco, gRPC cliente, AMQP, tela React garçom | A verificar |
| Cozinha | P2 | API, fila, eventos, painel React | A verificar |
| Notificações | P2 | Consumo AMQP e Socket.IO, cliente de alerta TypeScript com P1 | A verificar |
| Cardápio | P3 | CRUD REST e servidor gRPC | A verificar |
| Gateway | P3 | Autenticação, roteamento e build SPA, frontend comum/gerência | A verificar |
| Kubernetes | P3 coordena; cada dono entrega seus arquivos | Deployments, Services, PVCs, bootstrap privado de Secrets/configuração e execução real | A verificar |
| Documento e apresentação | Todos; P3 consolida | Contribuições, tecnologias, arquitetura, GitHub e demonstração | Minuta criada; evidências pendentes |

## Divisão de responsabilidades (sem cronograma)

- **P1 — Mesas, Pedidos e Dados (4/5):** domínio de atendimento, integridade transacional, preço por gRPC, publicação/consumo AMQP e interface React do garçom. Prova regras RN01–RN10 aplicáveis e fluxo de várias rodadas. Entrega testes, Dockerfile e configuração de Kubernetes do serviço.
- **P2 — Cozinha e Notificações (4,5/5):** fila e transições, mensageria, alertas direcionados, painel React de cozinha e cliente Socket.IO. Coordena topologia de RabbitMQ, contratos de eventos com P1, Dockerfiles/manifests dos dois serviços e testes de comunicação.
- **P3 — Cardápio, Gateway e Kubernetes (4/5):** catálogo REST/gRPC, autenticação, estrutura React/Vite/Tailwind/shadcn, Axios, rotas/sessão, painel gerencial, infraestrutura Kubernetes, liderança técnica, integração Git e consolidação documental. Cada dono entrega sua própria configuração, não transfere todo deployment ou redação a P3.

Escala de dificuldade estimada, não medição de tempo. P1 tem maior densidade de regras; P2 maior complexidade assíncrona; P3 maior diversidade e responsabilidade de integração. A base frontend compartilhada é responsabilidade de P3; cada membro implementa sua própria tela. As estimativas anteriores continuam indicativas; React e Kubernetes podem aumentar o esforço de P3 se a equipe não tiver experiência. Nomes serão preenchidos pela equipe.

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

Código-fonte, link GitHub, atribuição nominal, versões definitivas, manifests, credenciais de demonstração, testes, evidências de implantação e ratificação única da baseline das decisões propostas não foram fornecidos. Atualizar este status somente após verificar artefatos reais. Não há cronograma neste conjunto de documentos.
