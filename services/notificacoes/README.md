# Notificações — P2

Responsável: Humberto. Fastify/TypeScript e Socket.IO, conforme [contrato §§5–7](../../docs/API/Contrato_API.md).

## Implementado

- Consumo de `pedido.pronto` com validação do envelope completo, IDs/UTC/limites/itens, rejeição de inválidas e ACK após tentativa de emissão.
- Topologia canônica durável, reconexão AMQP com espera de 2 s e readiness dependente do consumidor. Sem banco próprio ou armazenamento de alerta offline.
- JWT HS256 no handshake: sub UUID, role garcom e exp obrigatórios. Origem exata no handshake WebSocket por `allowRequest`, além do CORS; sala deriva do sub verificado. Expiração desconecta sessões ativas e impede emissão a sockets expirados.
- Payload Socket.IO reduzido do contrato, sem permitir que o cliente escolha sala. Reentregas podem produzir alertas repetidos com o mesmo eventId; não há garantia de exatamente uma vez.
- Cliente `frontend/src/shared/services/socket.ts`: assinatura contratual, deduplicação por eventId, callback de conexão/reconexão, limpeza idempotente, conexão própria por montagem e interrupção na expiração/rejeição de autenticação. O cliente não modifica estado de pedidos: P1 deve reconciliar via REST. Decodificação local de exp só limita retries; assinatura/perfil são validados pelo servidor.

## Executar

O ensaio adicional `npm.cmd run test:gateway` valida a SPA compilada, login/JWT do Gateway e preparo real em Cozinha/PostgreSQL/RabbitMQ. Requer dependências também em Gateway/frontend, build em `frontend/dist`, Chromium do Playwright e Docker local. Usa recursos exclusivos descartáveis; [reprodução, evidência e limites](../../docs/Backend/evidencias/P2-integracao-gateway.md). Não substitui Pedidos/P1 ou Kubernetes.

`npm.cmd run test:kubernetes` valida o mesmo recorte no Minikube, com todos os serviços exercitados em pods, JWT do Gateway e dois clientes Socket.IO. Requer implantação, port-forwards 8080/3001 e contas privadas conhecidas; reinicia Cozinha/PostgreSQL para conferir persistência e preservação dos PVCs. [Pré-condições, resultado e limites](../../docs/Backend/evidencias/P2-kubernetes.md). Não executar em ambiente com operações concorrentes.

Na pasta `services/notificacoes/`, Node/npm nas versões fixadas:

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run build
# Definir AMQP_URL e JWT_SECRET privadamente no ambiente.
$env:SOCKET_ALLOWED_ORIGIN = 'http://localhost:8080'
npm.cmd start
```

Porta padrão 3001, alterável por `PORT`. Apenas `GET /health` e `GET /ready` são públicos; Socket.IO usa `/socket.io` e transporte websocket. Health não depende do broker; readiness responde 503 enquanto consumidor desconectado. O navegador recebe a URL pública do serviço pela configuração de P3, sem DSN AMQP/segredo no bundle. Encerramento por SIGINT/SIGTERM fecha consumidor e sockets.

## Testes

Instalar também as dependências do frontend para testar seu cliente compartilhado. Usar o RabbitMQ **exclusivo descartável** descrito no [README da Cozinha](../cozinha/README.md); o teste limpa `notificacoes.prontos` e nunca deve usar broker da equipe/demonstração.

```powershell
$env:NOTIFICACOES_TEST_AMQP_URL = 'amqp://p2teste:p2-teste-descartavel@127.0.0.1:55672/%2F'
npm.cmd test
Remove-Item Env:NOTIFICACOES_TEST_AMQP_URL
```

Sem essa variável, testes de broker são explicitamente pulados; testes do cliente usam fixture Socket.IO local. A fixture testa transporte/limpeza; autenticação/origem são verificadas contra o servidor real, com RabbitMQ real.

Evidência em 01/12/2026: typecheck/build de Notificações e typecheck/lint do frontend aprovados; **9 testes aprovados sem skips**. Incluem dois garçons, tentativa de escolher sala, JWT inválido/perfil/algoritmo/claims, origem inválida/ausente, expiração ativa, rejeição de mensagens inválidas, duplicata, ausência de reprodução offline, deduplicação/limpeza/expiração do cliente e readiness com broker indisponível. Partes locais de RF11/RNF04 e CT-01/07/14/15; não conclui integração com P1/P3, navegador final ou Kubernetes.

P1 ainda precisa integrar `iniciarAlertas` à tela e reconsultar REST. P3 mantém configuração pública e sessão. Painel da Cozinha e execução no cluster continuam pendentes.

## Imagem e manifest P2

Na raiz: `docker build -f services/notificacoes/Dockerfile -t restaurante/notificacoes:p2 .`. Build multiestágio Node 24.15.0 Alpine; imagem final contém somente código compilado, package.json e dependências de produção. Executa um processo como usuário node/UID 1000. `k8s/notificacoes.yaml` contém Deployment/Service, uma réplica/Recreate, probes, Secret seletivo e origem do ConfigMap.

Construção Linux, usuário não root e readiness conferidos em 01/12/2026. Um teste adicional aprovou o fluxo real entre as duas imagens P2: AMQP → Cozinha/REST → Notificações → Socket.IO direcionado. Para reproduzir, executar ambas imagens com PostgreSQL/RabbitMQ exclusivos descartáveis e os mesmos segredos fictícios de teste; publicar portas somente em loopback. Na pasta deste serviço, definir privadamente:

```powershell
$env:P2_IMAGES_HTTP_URL = 'http://127.0.0.1:58000'
$env:P2_IMAGES_SOCKET_URL = 'http://127.0.0.1:53001'
# P2_IMAGES_JWT_SECRET: o mesmo segredo fictício das duas imagens.
# NOTIFICACOES_TEST_AMQP_URL: o broker descartável dessas imagens.
npm.cmd run test:imagens
```

O teste usa fixtures para JWT/publicação inicial; não é login no Gateway nem serviço Pedidos implementado. Executar separadamente de `npm test`, evitando consumidores concorrentes nas mesmas filas. Não modifica Kubernetes. O dry-run no contexto minikube falhou por API local indisponível; nenhuma implantação/validação pelo cluster é declarada. Namespace, ConfigMap, Secrets e infraestrutura comuns continuam dependências P3.

Referências de implementação: [origem WebSocket](https://socket.io/docs/v4/handling-cors/), [middleware Socket.IO](https://socket.io/docs/v4/middlewares/) e [ACK AMQP](https://amqp-node.github.io/amqplib/channel_api.html).

## Recuperação operacional P2

Os cenários de queda/retorno real do RabbitMQ e SIGKILL/reinício da Cozinha foram aprovados com os serviços reais, incluindo outbox pendente e alertas direcionados. Evidências, limites e tempos no [relatório de recuperação](../../docs/Backend/evidencias/P2-recuperacao.md).

Com Docker local e dependências deste serviço instaladas, executar `npm.cmd run test:recuperacao`. A suíte prepara suas próprias imagens, rede, volumes, contêineres, portas e credenciais efêmeras; não precisa das variáveis dos outros testes. Faz injeção de falhas somente nos recursos exclusivos da execução e os remove após conferir propriedade. Não usa o broker/banco da equipe e não aplica cluster. O relatório JSON sanitizado fica em `test-results/p2-recuperacao/` na raiz.

O teste é separado de `npm test` e de `test:imagens`; não é necessário preparar manualmente contêineres. Portas efêmeras são relidas após cada start para suportar a reatribuição feita pelo Docker. Não há garantia de alerta offline ou exatamente uma vez.
