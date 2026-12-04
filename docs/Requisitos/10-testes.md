# Testes

## Estratégia

Testes unitários pequenos para regras; testes de integração por HTTP/gRPC/AMQP; roteiro funcional via navegador e verificação Kubernetes. Preferir pytest nos serviços Python, testes simples Node quando úteis e curl/Postman para integração. No frontend, verificar instalação limpa, typecheck e build; usar testes manuais reproduzíveis de UI (não exigir suíte E2E adicional). Não exigir suíte de produção. Usar dados de demonstração, não dados pessoais reais. Todos os resultados estão **não executados** até evidência registrada.

## Pré-condições

Cluster e PVCs configurados, imagens reais, dependências saudáveis, seed com dois garçons, uma cozinha e um gerente, três mesas livres e ao menos dois produtos disponíveis e um indisponível. Credenciais configuradas privadamente; não registrar tokens. Registrar versão Git e ambiente. Preparar mesas livres e dados de teste independentes para cada cenário (ou concluir as comandas anteriores pelas operações normais); não presumir que o seed desfaz alterações de testes anteriores. Nunca apagar PVC de demonstração sem confirmar que é ambiente descartável.

## Casos essenciais

### CT-01: Autenticação e autorização

| Campo | Valor |
|---|---|
| Responsável | P3 + todos |
| Rastreia | RF01, RNF04 |
| Passos | Logar nos três perfis; senha inválida; token ausente; garçom A tenta acessar comanda B; cozinha tenta CRUD de produto; token expirado, algoritmo JWT indevido ou claim obrigatório ausente; tentar rota interna via Gateway; acessar diretamente tela React de perfil errado e recarregar rota privada; expirar sessão durante consulta; conferir 403 sem logout e 401 autenticado com limpeza de sessão/socket/polling; JSON malformado e tipo inválido em operação autorizada. |
| Esperado | Login válido 200; inválido/ausente 401; perfil/posse indevidos 403; rota interna não acessível; payload inválido 400 com envelope comum; nenhum dado alterado; rotas privadas não liberadas sem sessão válida; backend bloqueia acesso mesmo contornando a UI. |
| Obtido / evidência | Escopo P3 validado no Minikube (`docs/Backend/evidencias/P3-implantacao.md`) e fluxo completo com P1+P2+P3 no Minikube (`docs/Backend/evidencias/P1-pedidos.md`): login dos 4 perfis (`garcom1`, `garcom2`, `cozinha`, `gerente`) 200, senha inválida e acesso sem token 401, `garcom1` em `POST /api/produtos` 403, `garcom2` em comanda de `garcom1` 403, `/interno/test` 404 JSON sem fallback HTML; suítes automatizadas em `gateway` (12/12), `pedidos` (`test_api_rest.py`) e `frontend` (`qa/garcom-route.spec.ts` + Playwright P3). |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-02: Mesa e comanda

| Campo | Valor |
|---|---|
| Responsável | P1 |
| Rastreia | RF02, RF03, RF14; RN01/RN04–06 |
| Passos | Listar mesas; abrir comanda; repetir abertura (inclusive duas requisições concorrentes); consultar itens; abrir outra mesa pelo mesmo garçom. |
| Esperado | Mesa ocupada, segunda abertura 409, garçom pode atender mais de uma mesa; dados persistem. |
| Obtido / evidência | Validado em integração local P1+P2+P3 no Minikube e com PostgreSQL real (`docs/Backend/evidencias/P1-pedidos.md`): listagem das 3 mesas seed, abertura na Mesa 1 (`201`), tentativa concorrente por `garcom2` (`409 MESA_OCUPADA`), ocultação de `pedidoId` para outro garçom e cobertura em `test_postgres_real.py` (`pedidos`). |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-03: Catálogo e gRPC

| Campo | Valor |
|---|---|
| Responsável | P1/P3 |
| Rastreia | RF04, RF05; RN03 |
| Passos | Consultar produtos; adicionar quantidade 2; alterar preço no catálogo; tentar produto indisponível, desativado, inexistente e quantidade 0 ou acima de 2147483647; verificar, em teste isolado, resposta gRPC inválida e total monetário acima do limite seguro; parar Cardápio e tentar adicionar. |
| Esperado | Preço de item preservado; log gRPC real; rejeição de entradas inválidas e 503 se indisponível sem gravar item. |
| Obtido / evidência | Escopo P3 validado no Minikube (`docs/Backend/evidencias/P3-implantacao.md`) e integração real `pedidos -> cardapio:50051` no Minikube (`docs/Backend/evidencias/P1-pedidos.md`): `GET /api/produtos` por perfil, inclusão de itens disponíveis via gRPC real preservando preços, produto indisponível `409 PRODUTO_INDISPONIVEL`, UUID inexistente `404` e quantidade `0` `400`; suítes `cardapio` (144 pytest + `test_postgres_real.py`) e `pedidos` (`31/31` pytest). |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-04: Remoção e corrida de preparo

| Campo | Valor |
|---|---|
| Responsável | P1/P2 |
| Rastreia | RF06; RN07/RN08 |
| Passos | Retirar rascunho; confirmar dois itens; retirar um enquanto aguarda; repetir retirada; iniciar preparo e tentar retirar restante. Em outro lote retirar todos (cancelado); tentar início; simular resposta perdida e aplicar snapshot recebido posteriormente; tentar retirada antes de Cozinha receber o lote e verificar 409 sem remoção local. |
| Esperado | Cozinha e Pedidos concordam após convergência; retirada repetida sem efeito extra; em preparo/cancelado recusa início/retirada não elegível com 409; lote ainda não recebido retorna 409; lote cancelado não bloqueia fechamento se não há outras pendências. |
| Obtido / evidência | Validado em integração local P1+P2+P3 no Minikube (`docs/Backend/evidencias/P1-pedidos.md`) e testes de unidade/domínio: retirada de item confirmado enquanto aguardando via `DELETE /interno/lotes/{id}/itens/{itemId}` (`204`) e recusa `409 INVALID_STATE` após início do preparo na Cozinha; cancelamento total/rascunho cobertos nos testes locais de `cozinha` e `pedidos`. |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-05: Envio assíncrono

| Campo | Valor |
|---|---|
| Responsável | P1/P2 |
| Rastreia | RF07, RF08; RN02/RN07 |
| Passos | Consultar fila antes de confirmar; confirmar lote vazio; confirmar lote válido; reenviar mesmo loteId; consultar fila. |
| Esperado | Rascunho invisível, vazio 409, um lote lógico aguardando e mensagem real AMQP. |
| Obtido / evidência | Validado no Minikube e contra RabbitMQ 4.2 real (`docs/Backend/evidencias/P1-pedidos.md`): confirmação `201`, retry idempotente com mesmo `loteId` `200`, publicação real de `pedido.criado` na fila `cozinha.pedidos` e `test_amqp_real.py` (`pedidos`) + `cozinha` aprovados. |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-06: Estados de preparo

| Campo | Valor |
|---|---|
| Responsável | P2/P1 |
| Rastreia | RF09, RF10; RN08 |
| Passos | Tentar finalizar antes de iniciar; iniciar; consultar Pedidos; finalizar; aguardar consumo; repetir finalizar e iniciar já concluído; verificar versão estável e lista de prontos separada da fila ativa. |
| Esperado | Transição inválida 409; ambos serviços convergem em pronto sem duplicar lote. |
| Obtido / evidência | Validado em integração local P1+P2+P3 no Minikube (`docs/Backend/evidencias/P1-pedidos.md`) e em `test_amqp_real.py` (`pedidos`): transições `aguardando_preparacao -> em_preparacao -> pronto` na Cozinha com consumo real em `pedidos.status` e convergência do status em `GET /api/pedidos/{id}`. |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-07: Alertas direcionados

| Campo | Valor |
|---|---|
| Responsável | P2/P1 |
| Rastreia | RF11, RNF04 |
| Passos | Conectar garçons A e B e token inválido; concluir lote de A; repetir evento enquanto A está conectado; desconectar A, concluir outro lote de A enquanto offline, reconectar e consultar via REST; testar também origem não autorizada e expiração em conexão ativa. |
| Esperado | Somente A recebe evento; token inválido/expirado e origem indevida recusados; sessão expirada desconectada; UI não duplica alerta na sessão; REST recupera o estado do lote concluído offline, sem exigir reprodução do alerta perdido. |
| Obtido / evidência | Validado no Minikube (`docs/Backend/evidencias/P1-pedidos.md`) e no recorte P2 (`P2-integracao-gateway.md`): handshake rejeita token inválido, apenas `garcom1` recebeu os 2 alertas `pedido.pronto` (`garcom2` recebeu 0) ao concluir lotes na Cozinha via RabbitMQ real. |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-08: Entrega e encerramento

| Campo | Valor |
|---|---|
| Responsável | P1 |
| Rastreia | RF12, RF15; RN10 |
| Passos | Tentar entregar lote aguardando; encerrar com pendência; entregar pronto; encerrar; repetir entrega/encerramento; consultar mesa; tentar modificar finalizada; fechar comanda vazia sem pendências. |
| Esperado | 409 nos inválidos, 200 nos retries já concluídos, encerra somente sem pendências (incluindo comanda vazia), mesa livre e histórico mantido. |
| Obtido / evidência | Validado em integração local P1+P2+P3 no Minikube e em `test_postgres_real.py` (`docs/Backend/evidencias/P1-pedidos.md`): encerramento recusado com `409` antes da entrega, entrega `200` + retry idempotente `200`, encerramento `finalizado` (`totalCentavos: 3800`) e Mesa 1 liberada. |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-09: Nova rodada

| Campo | Valor |
|---|---|
| Responsável | P1/P2 |
| Rastreia | RF13; RN09/RN10 |
| Passos | Após entrega do lote A, adicionar itens e confirmar lote B; verificar fila, total e fechamento antes/depois da entrega. |
| Esperado | Lote B contém só novos itens; bloqueio até B entregue. |
| Obtido / evidência | Validado em integração local P1+P2+P3 no Minikube e em `test_postgres_real.py` (`docs/Backend/evidencias/P1-pedidos.md`): Lote 2 criado com apenas o novo item após entrega do Lote 1, processado por Cozinha/RabbitMQ/Socket.IO, entregue e encerrado. |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-10: Gerência

| Campo | Valor |
|---|---|
| Responsável | P3/P1 |
| Rastreia | RF16, RF17 |
| Passos | Criar/editar/desativar produto; criar/editar mesa; tentar desativar ou renumerar mesa ocupada; consultar resumo. |
| Esperado | CRUD autorizado; 409 para desativação/renumeração de mesa ocupada; referências históricas intactas (renumerar mesa livre depois de fechar uma comanda não muda seu mesaNumero); totais corretos. |
| Obtido / evidência | Escopo P3 validado no Minikube (`docs/Backend/evidencias/P3-implantacao.md`) para `/api/produtos` e UI do Gerente (34/34 Playwright); integração P1 no Minikube e `test_postgres_real.py` (`docs/Backend/evidencias/P1-pedidos.md`) aprovaram `GET /api/pedidos` como `gerente`, bloqueio `409` em mesa ocupada e preservação histórica de `mesaNumero`. |
| Situação | Parcial (validado em integração local P1+P2+P3 no Minikube; aguarda merge das branches P1 na main) |

### CT-11: Interface responsiva e fluxo integral

| Campo | Valor |
|---|---|
| Responsável | P1/P2/P3 |
| Rastreia | RNF02, SD04 |
| Passos | Executar `npm ci`, `npm run typecheck` e `npm run build` em frontend; servir build pelo Gateway no cluster; abrir diretamente/recarregar `/garcom`, `/cozinha`, `/gerente` com perfis apropriados; conferir `/api/rota-inexistente`, `/interno/...` e asset inexistente sem fallback HTML; conferir `/config.json` sem segredos; abrir telas em viewport 360 px e 1920 px, testar navegação por teclado, foco e rótulos; verificar logout/relogin, montagem/desmontagem e ausência de sockets/listeners/polling duplicados; executar pela UI os fluxos funcionais de CT-02–CT-09 (mesa, itens, confirmação, preparo, alerta, entrega e nova rodada); injeção de falhas, corridas, duplicatas e testes de protocolo dos mesmos CTs são executados separadamente por API/integração. |
| Esperado | Build bem-sucedido e SPA navegável; API/rotas internas/assets não são mascarados pelo fallback; sem edição de código; botões, estados e alertas legíveis; tela de garçom adaptada ao celular; fila e estados atualizam via REST mesmo sem recarregar a página, sem depender exclusivamente de alerta. |
| Obtido / evidência | Escopo P3 validado no Minikube (`docs/Backend/evidencias/P3-implantacao.md`) e integração do painel do garçom (`docs/Backend/evidencias/P1-pedidos.md`): build multi-stage `gateway` com `GarcomPage` compilado na imagem `restaurante/gateway:p3`, `/garcom` servindo SPA no cluster, `typecheck`/`build`/`lint` (`oxlint` 0 warnings/errors) e `qa/garcom-route.spec.ts` (`4/4` Playwright, incluindo `360 px` e erro `503`). |
| Situação | Parcial (validado localmente; aguarda merge de `feat/p1-garcom` na main e navegação interativa completa pela UI no cluster) |

### CT-12: Tempo de resposta

| Campo | Valor |
|---|---|
| Responsável | Todos |
| Rastreia | RNF01 |
| Passos | Com cluster pronto e seed pequeno, medir 10 consultas autenticadas de cada rota de mesas, produtos e fila; registrar ambiente, valores e máximos. |
| Esperado | Cada consulta normal ≤2 s conforme RNF01; se exceder registrar falha e condições, sem ocultar. |
| Obtido / evidência | Medido contra o Minikube via `port-forward` (`docs/Backend/evidencias/P1-pedidos.md` e consolidação integrada final em `docs/Backend/evidencias/P3-integracao-final.md`, 10 amostras autenticadas por rota): `GET /api/mesas` máx. **45,04 ms** (média `32,46 ms`), `GET /api/produtos` máx. **57,52 ms** (média `33,56 ms`), `GET /api/cozinha/lotes` máx. **42,36 ms** (média `30,93 ms`) — todas `<= 2000 ms`. |
| Situação | Aprovado (validado na base integrada P1+P2+P3 no Minikube em 2026-12-03) |

### CT-13: Kubernetes, reinício e reprodução

| Campo | Valor |
|---|---|
| Responsável | P3 + todos |
| Rastreia | RNF03, SD01, SD03, SD04 |
| Passos | Instalar no cluster limpo pelo README, construir imagem Gateway com build Vite e dependências npm fixadas; kubectl get pods,svc,pvc; reiniciar pod de Pedidos/Cozinha; consultar registros; repetir fluxo; verificar persistência do catálogo e da fila, identidade do broker e impedimento de acesso de cada usuário aos outros dois bancos de domínio. |
| Esperado | Serviços e PVC prontos; dados persistidos; comunicação volta após restart; anotar downtime. |
| Obtido / evidência | [Recorte P2 em Docker aprovado](../Backend/evidencias/P2-recuperacao.md), [recorte P3 em Minikube aprovado](../Backend/evidencias/P3-implantacao.md), [integração P1](../Backend/evidencias/P1-pedidos.md), [validação K8s P2](../Backend/evidencias/P2-kubernetes.md) e [integração final unificada](../Backend/evidencias/P3-integracao-final.md): `scripts/implantar-minikube.ps1` sobe os 5 serviços (`pedidos:p1`, `cardapio:p3`, `cozinha:p2`, `notificacoes:p2`, `gateway:p3`), `7/7` pods `1/1 Running`, `2/2` PVCs `Bound` e persistência preservada após reinícios controlados. |
| Situação | Aprovado (implantação completa dos 7 pods reproduzida na base integrada em 2026-12-03) |

### CT-14: Falhas e reentrega

| Campo | Valor |
|---|---|
| Responsável | P1/P2 |
| Rastreia | SD02, SD04 |
| Passos | Interromper broker em ambiente de teste; confirmar lote; restabelecer broker e verificar retomada automática sem retry; repetir com mesmo ID; enviar duplicata e evento de versão anterior. Repetir falha na publicação de pronto após commit e verificar recuperação; entregar um snapshot mais recente antes do anterior, verificar que snapshots incompletos ou que alterem IDs/campos imutáveis não são aplicados; simular timeout HTTP na confirmação, repetir mesmo loteId, confirmar que não reenvia novos itens; verificar 503 de retirada interna após commit e reconciliação; simular resposta perdida de inclusão de item, confirmar que a interface Axios não repete POST automaticamente e reconsulta a comanda; confirmar que respostas REST antigas não sobrescrevem estado após mutação ou troca de sessão. |
| Esperado | 503 informa commit local/publicação pendente; retry periódico recupera com mesmo eventId; uma entrada lógica, nenhuma regressão, snapshots inválidos rejeitados, nenhuma nova versão em retry, convergência após broker retornar. |
| Obtido / evidência | [Recuperação operacional P2 aprovada](../Backend/evidencias/P2-recuperacao.md), recorte P1 (`test_amqp_real.py` + `test_publicador_outbox.py` + `qa/garcom-route.spec.ts`) e **queda real do pod `rabbitmq` no Minikube aprovada** em [P3-integracao-final.md](../Backend/evidencias/P3-integracao-final.md) (`P2_K8S_INTEGRADO=1 P2_K8S_FALHAS=1 npm run test:integrado`: `1 pass, 0 fail`, `82,67s`, validando `503` + retry autônomo em `pedidos` na confirmação e `503` + drenagem de outbox na `cozinha` na finalização sem nova versão). |
| Situação | Aprovado (recortes P1/P2 e queda real do pod `rabbitmq` no Minikube aprovados em 2026-12-03) |

### CT-15: Evidência de mecanismos

| Campo | Valor |
|---|---|
| Responsável | Todos |
| Rastreia | SD02, SD04 |
| Passos | Executar fluxo com REST, log da chamada gRPC, eventos publicados/consumidos e Socket.IO WebSocket ativo. |
| Esperado | Evidências correlacionadas por pedidoId/loteId/eventId; não substituir por mock ou simulação. |
| Obtido / evidência | Fluxo real correlacionado entre os 7 pods no Minikube (`docs/Backend/evidencias/P3-integracao-final.md`) para `pedidoId=e9b5dc80-...`, `loteId=461bb7db-...` e `eventId=2bab04e9-...` cobrindo REST (`gateway`/`pedidos`), gRPC (`pedidos -> cardapio:50051 ValidarProduto`), AMQP (`rabbitmq`/`cozinha`: `pedido.criado` → `pedido.em_preparacao` → `pedido.pronto`) e Socket.IO (`notificacoes`: `socket_emitido`). Nota: loggers `app.*` de `cardapio`/`pedidos` não emitem `INFO` no stdout padrão (evidenciado via chamada gRPC direta + HTTP `201`). |
| Situação | Aprovado com observação (comunicação real correlacionada nos 4 protocolos sem mocks em 2026-12-03) |

## Registro de execução

| Campo | Preenchimento |
|---|---|
| Commit e data | Base integrada `main` (`2120a0f`) + branch `feat/integracao-final` · 2026-12-03 |
| Ambiente Kubernetes e versões | Windows/PowerShell · Docker `29.4.0` · Minikube `v1.39.0` (`docker`) · `kubectl` `v1.34.1` · Kubernetes `v1.37.0` |
| Testes aprovados/reprovados | Integração final P1+P2+P3 aprovada no Minikube: `frontend` (`typecheck`/`lint`/`build` 0 erros), `7/7` pods `1/1 Running`, `2/2` PVCs `Bound`, `P2_K8S_INTEGRADO=1 P2_K8S_FALHAS=1 npm run test:integrado` (`1 pass, 0 fail`, `82,67s`), `CT-12` (`10/10` por rota, máx. `57,52 ms`), `CT-15` (correlação REST + gRPC + AMQP + Socket.IO). Somam-se às suítes individuais (`cardapio` 144 pytest, `gateway` 12/12, `pedidos` 31/31, `cozinha`/`notificacoes`, `frontend` Playwright P1/P2/P3). |
| Evidências | `docs/Backend/evidencias/P3-integracao-final.md`, `docs/Backend/evidencias/P3-implantacao.md`, `docs/Backend/evidencias/P2-kubernetes.md`, `docs/Backend/evidencias/P2-recuperacao.md`, `docs/Backend/evidencias/P2-integracao-gateway.md`, `docs/Backend/evidencias/P1-pedidos.md` (sem segredos) |
| Problemas encontrados e correções | `scripts/implantar-minikube.ps1` estendido para incluir build/load/restart de `pedidos:p1`; observado cold-start inicial do canal gRPC em `pedidos` (`3,02s` vs default `2,0s`, com chamadas seguintes em `13–14 ms`). |

O teste CT-13 é necessário para sustentar a implantação Kubernetes; entregar apenas manifests não basta. CT-15 exige comunicação observada entre processos reais. Não declarar bônus, disponibilidade ou desempenho sem evidência.
