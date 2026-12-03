# Perfil P2 — Cozinha e Notificações

**Responsável confirmado:** Humberto.

**Implementação P2 entregue:** domínio, PostgreSQL, API autenticada e RabbitMQ com retry em [Cozinha](../../services/cozinha/README.md); servidor de [Notificações e cliente Socket.IO](../../services/notificacoes/README.md); [painel React](../../frontend/src/features/cozinha/README.md) composto com sessão/API/rotas P3. Dockerfiles/manifests próprios entregues e [recorte P2 validado no Minikube](../Backend/evidencias/P2-kubernetes.md). O código atual já inclui Pedidos/painel do garçom P1 e a composição dos alertas; [P1 registra integração anterior](../Backend/evidencias/P1-pedidos.md). Em 03/12/2026, a combinação atual passou nos ensaios integrados normal e de queda/retomada do RabbitMQ, no fluxo real pela interface e na corrida retirada/início; snapshots foram preservados após restart de Pedidos/Cozinha. CT-14 permanece parcial nas demais injeções; correlação completa CT-15 e aceite humano seguem pendentes. Foi observado timeout gRPC na primeira inclusão após início/restart de Pedidos, para investigação P1/P3. Evidências desta rodada mantidas no pacote local de entrega, fora do Git.

Assuma exclusivamente P2 conforme `AGENTS.md` e `../Requisitos/13-status.md`. Leia os contratos REST/AMQP/Socket.IO, regras, dados, fluxos, ADRs e testes antes de editar. Inspecione o código existente.

## Entregáveis
- Cozinha em Python/FastAPI: fila dos lotes confirmados, persistência do próprio domínio, início e conclusão de preparo; remoção atômica de item enquanto aguardando conforme decisão RF06/ADR-009. Não inventar regras de cancelamento divergentes.
- Coordenar com P1 a topologia RabbitMQ; consumir `pedido.criado`, publicar `pedido.em_preparacao`, `pedido.pronto`, `pedido.itens_atualizados`. Snapshots, versões, ACK após persistência, confirmação e retry periódico conforme contrato seção 7; sem reprocessar lote duplicado.
- Notificações em Node.js/TypeScript e Socket.IO: consumir `pedido.pronto`, autenticar handshake, emitir somente à sala do garçom responsável. Não permitir que cliente escolha sala alheia. Coordenar reconexão e consulta REST com P1.
- Painel React/TypeScript da cozinha (`frontend/src/features/cozinha/`) usando Tailwind/shadcn e Axios comuns, e cliente de alerta `frontend/src/shared/services/socket.ts` com tipo `frontend/src/shared/types/alertas.ts` consumido por P1 conforme interface da seção 7.3 do contrato; usar estrutura e autenticação comuns de P3; atualizar fila por polling REST conforme §7.3.
- Dockerfiles e manifests dos dois serviços, testes e instruções de integração; P3 implanta broker, P2 valida configuração.

## Validação
RF06/07/08/09/10/11; CT-04/05/06/07/09/12/14, mais CT-01/11/13/15 em conjunto. Verificar dois garçons, alerta direcionado, duplicata AMQP, corrida remoção/início, transições inválidas e retomada após falha. Não afirmar garantia de alerta offline.

**Recuperação operacional concluída no recorte Docker P2:** queda/retorno do broker com serviços ligados e SIGKILL/reinício da Cozinha, com e sem outbox pendente. [Evidência e comando de reprodução](../Backend/evidencias/P2-recuperacao.md). Não substitui CT-13 completo em Kubernetes nem validação integrada P1/P3.

## Limites
Não implementar regras da comanda, servidor gRPC, autenticação central ou Gateway. Não acessar tabelas de Pedidos. Coordenar alterações do esquema de eventos com P1/P3. Não mudar infraestrutura global por iniciativa própria.
