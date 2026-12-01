# Painel da Cozinha — P2

Interface React preparada para composição por P3. Reutiliza o tema vinho e as primitivas shadcn existentes; não altera App, rotas, sessão, transporte comum ou dependências.

## Integração por P3

Interface pública em `index.ts`: `PainelCozinha`, `criarServicoCozinha` e tipos privados do domínio. Quando `shared/services/api.ts` existir:

```tsx
// Na composição de P3; o api<T> deve seguir o contrato §7.3.
const servicoCozinha = criarServicoCozinha(api);

// Dentro do <main> da rota protegida de cozinha:
<PainelCozinha servico={servicoCozinha} chaveSessao={chaveDaSessaoValidada} />
```

Manter o serviço estável entre renders, criando-o fora do componente ou com memoização. `chaveSessao` é um identificador opaco estável durante uma sessão validada e diferente ao trocar sessão; não é nome para exibição nem credencial. Passar `null` no logout/enquanto a sessão não estiver validada. A feature esconde dados anteriores imediatamente, aborta leituras e encerra timers/listeners ao trocar a chave. P3 mantém a validação de perfil, a rota `/cozinha`, título da página e shell do restaurante. O backend continua autorizando cada operação.

`criarServicoCozinha` recebe uma função compatível com `api<T>` canônico. Não usa Fetch/Axios, URLs internas, tokens ou storage diretamente. Consulta `GET /api/cozinha/lotes` com signal; envia POST sem corpo para iniciar/finalizar. Retorno nulo ou snapshot inconsistente causa erro recuperável, sem renderizar dados inválidos. Não há endpoint público de remoção, entrega ou fechamento nesta feature.

## Comportamento

- Aguardando/em preparo formam a fila ativa; prontos ficam em coluna separada como histórico de preparo, sem afirmar entrega ou recebimento do alerta.
- Exibe mesa, horário local do instante UTC e todos os itens do snapshot, incluindo retirados identificados por texto. Não inventa nome do garçom ou número sequencial de lote que o endpoint não fornece.
- Atualiza ao abrir, após mutação, manualmente e por polling de 3 s após cada consulta, enquanto visível. Evita sobreposição e cancela/ignora respostas antigas. Voltar à aba retoma a leitura.
- Ações não são otimistas: usa resposta oficial e reconsulta REST. Bloqueia duplo envio; nenhum POST é repetido automaticamente. Falha/timeout pode ter ocorrido após commit: informa incerteza e confere a fila antes de outra ação.
- Falha transitória mantém a última visão identificada como desatualizada, com ações bloqueadas até consultar novamente. Em 401/403 limpa dados e interrompe consultas; o contexto comum de P3 trata logout/401.
- Foco acompanha o lote após a ação. Mensagens relevantes usam anúncio acessível; polling não anuncia cada atualização. Títulos/listas são semânticos e ações usam botões nativos via Base UI.

## Verificação isolada

Na pasta `frontend/`, iniciar o Vite em um terminal e manter aberto:

```powershell
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4177 --strictPort
```

Em outro terminal, também em `frontend/`:

```powershell
npx.cmd playwright test --config src/features/cozinha/tests/playwright.config.mjs
```

O servidor fica separado do runner para evitar o timeout de encerramento de servidor gerenciado observado no Windows. Fechá-lo com Ctrl+C após o teste. O Chromium do Playwright deve estar instalado conforme README do frontend.

`tests/fixture.html` identifica explicitamente o QA isolado; não é rota da aplicação. Playwright intercepta APIs com dados ilustrativos somente nesses testes. A opção de fixture que ignora abort exercita respostas fora de ordem deliberadamente; não altera o transporte de produto. Fixture, testes e helpers não são entradas do build de produção. O Tailwind pode detectar suas classes, sem publicar a página.

Evidência local em 01/12/2026: **9 testes Playwright aprovados**, typecheck/build/lint aprovados e detector Impeccable sem achados no painel. Verificados fluxo/duplo clique/foco, retirados, 503 após commit, erro transitório, resposta antiga após mutação, troca de sessão, pausa/retomada/encerramento do polling, 401/403, carregamento/vazio e resposta inválida. Capturas de 1920 px e 360 px com toque e texto longo foram inspecionadas; sem overflow horizontal e com alvos de toque de pelo menos 44 px.

Limites: recorte isolado de RF08–RF10 e CT-06/11/14; ainda não ligado ao AuthContext/API/rotas de P3 ou Gateway. A SPA continua vazia até a composição. Não comprova fluxo com P1/P3 nem Kubernetes. Leitor de tela, Firefox, Safari e dispositivo físico não foram testados.

Referências: [cleanup e respostas obsoletas em React](https://react.dev/reference/react/useEffect), [cancelamento de leitura](https://developer.mozilla.org/en-US/docs/Web/API/AbortController) e contrato §7.3. Modern Web Guidance `accessibility`: anúncios reservados a mensagens significativas, sem transformar cada polling em uma live region.
