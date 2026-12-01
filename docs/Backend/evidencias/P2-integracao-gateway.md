# P2/P3 — painel conectado ao Gateway

Verificado em 01/12/2026 após integrar as branches P3 à main. A conexão está em `frontend/src/composition/CozinhaPage.tsx` e `AppRoutes.tsx`. Foram reutilizados o painel P2 e sessão/HTTP/shell P3, sem alterações de contrato ou código de produção dos serviços.

## Evidência observada

- Frontend: `npm.cmd run build` (inclui typecheck) e `npm.cmd run lint` aprovados.
- Chromium com Vite: `npx.cmd playwright test qa/cozinha-route.spec.ts qa/auth-and-routes.spec.ts qa/gerente.spec.ts --workers=2`, 33 testes aprovados. APIs interceptadas somente nesse QA. Composição verifica Bearer, POST sem corpo, ações, logout/relogin com mesmo JWT, perfil restaurado e limpeza/interrupção em 401/403.
- Chromium com build de produção servido pelo Gateway: `npm.cmd run test:gateway` em `services/notificacoes/`, um cenário aprovado, zero skips. Usa Gateway/JWT reais no host, Cozinha e Notificações em imagens Docker, PostgreSQL e RabbitMQ descartáveis. Não intercepta requisições do navegador. Somente o produtor `pedido.criado` é fixture AMQP.
- O navegador autenticou, recebeu a mesa 07 pela fila AMQP, restaurou sessão após reload direto de `/cozinha`, iniciou e concluiu o lote; consulta real pelo Gateway confirmou `pronto`, versão 2. A rota interna retornou 404, token do garçom recebeu 403 na Cozinha, logout removeu sessão. Zero erros JavaScript observados.
- Dois clientes Socket.IO de teste autenticaram com JWTs emitidos pelo Gateway; após finalizar, somente o responsável recebeu `pedido.pronto`, com o lote correto. Notificações e RabbitMQ reais, sem alterar a tela P1 ainda ausente.
- Capturas desktop 1920×1080 e móvel 360×800 inspecionadas; sem overflow horizontal em 360 px. Banco/broker/serviços e volumes exclusivos do teste foram removidos com conferência de labels pelo helper P2.

[Resultado sanitizado do ensaio](P2-integracao-gateway.json). Os PNGs e a saída executável ficam localmente em `test-results/cozinha-gateway/`, ignorado pelo Git; credenciais são efêmeras e não entram no relatório.

## Reprodução

Dependências de frontend, Gateway e Notificações instaladas; Docker local em execução e Chromium do Playwright disponível. Nenhum recurso da equipe deve ser usado como banco/broker do ensaio. Na raiz, em PowerShell:

```powershell
Push-Location frontend
npm.cmd run build
Pop-Location
Push-Location services/notificacoes
npm.cmd run test:gateway
Pop-Location
```

O teste constrói imagens P2 atuais, cria ambiente exclusivo com portas loopback efêmeras, abre Gateway em porta aleatória e serve `frontend/dist`. Reutiliza o helper de ambiente de recuperação P2 e recusa daemon Docker remoto. A limpeza ocorre ao final, inclusive quando há falha; conferir `limpeza` no resultado.

Para reproduzir os testes com APIs interceptadas, iniciar Vite separado em `frontend/` com `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4175 --strictPort`; em outro terminal executar o comando Playwright acima e encerrar Vite ao terminar. O servidor separado evita o problema de teardown observado no Windows.

## Limites

Recorte RF08–RF11, UC-05/06 e CT-01/06/07/11/14. Não executa Pedidos/P1, gRPC do fluxo de confirmação, projeção em Pedidos, alertas pela tela do garçom, entrega/fechamento ou Kubernetes. Não conclui os CTs completos nem substitui ratificação Q2–Q5 ou aceite humano. Firefox, Safari, leitor de tela e dispositivo físico não testados. Recuperação de broker/SIGKILL permanece documentada na evidência própria; não foi repetida nesta conexão.
