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
| Obtido / evidência | Escopo P3 validado no Minikube (`docs/Backend/evidencias/P3-implantacao.md`): login `gerente`/`garcom1` 200, senha inválida e acesso sem token 401, `garcom1` em `POST /api/produtos` 403, `/interno/test` 404 JSON sem fallback HTML; cobertura automatizada em `gateway` (12/12) e `frontend` (Playwright). Aguarda integração P1/P2 para posse de comanda e perfil cozinha ponta a ponta. |
| Situação | Parcial (escopo P3 aprovado; aguarda integração P1/P2) |

### CT-02: Mesa e comanda

| Campo | Valor |
|---|---|
| Responsável | P1 |
| Rastreia | RF02, RF03, RF14; RN01/RN04–06 |
| Passos | Listar mesas; abrir comanda; repetir abertura (inclusive duas requisições concorrentes); consultar itens; abrir outra mesa pelo mesmo garçom. |
| Esperado | Mesa ocupada, segunda abertura 409, garçom pode atender mais de uma mesa; dados persistem. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

### CT-03: Catálogo e gRPC

| Campo | Valor |
|---|---|
| Responsável | P1/P3 |
| Rastreia | RF04, RF05; RN03 |
| Passos | Consultar produtos; adicionar quantidade 2; alterar preço no catálogo; tentar produto indisponível, desativado, inexistente e quantidade 0 ou acima de 2147483647; verificar, em teste isolado, resposta gRPC inválida e total monetário acima do limite seguro; parar Cardápio e tentar adicionar. |
| Esperado | Preço de item preservado; log gRPC real; rejeição de entradas inválidas e 503 se indisponível sem gravar item. |
| Obtido / evidência | Escopo P3 validado no Minikube (`docs/Backend/evidencias/P3-implantacao.md`): REST `/api/produtos` (garçom vê disponíveis, gerente vê todos e executa CRUD) e gRPC `ValidarProduto` (`:50051`) com produto disponível, indisponível, `NOT_FOUND` e `INVALID_ARGUMENT`; suíte `cardapio` (144 pytest + `test_postgres_real.py` no cluster). Aguarda integração P1 (`pedidos` chamando gRPC). |
| Situação | Parcial (escopo P3 aprovado; aguarda integração P1) |

### CT-04: Remoção e corrida de preparo

| Campo | Valor |
|---|---|
| Responsável | P1/P2 |
| Rastreia | RF06; RN07/RN08 |
| Passos | Retirar rascunho; confirmar dois itens; retirar um enquanto aguarda; repetir retirada; iniciar preparo e tentar retirar restante. Em outro lote retirar todos (cancelado); tentar início; simular resposta perdida e aplicar snapshot recebido posteriormente; tentar retirada antes de Cozinha receber o lote e verificar 409 sem remoção local. |
| Esperado | Cozinha e Pedidos concordam após convergência; retirada repetida sem efeito extra; em preparo/cancelado recusa início/retirada não elegível com 409; lote ainda não recebido retorna 409; lote cancelado não bloqueia fechamento se não há outras pendências. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

### CT-05: Envio assíncrono

| Campo | Valor |
|---|---|
| Responsável | P1/P2 |
| Rastreia | RF07, RF08; RN02/RN07 |
| Passos | Consultar fila antes de confirmar; confirmar lote vazio; confirmar lote válido; reenviar mesmo loteId; consultar fila. |
| Esperado | Rascunho invisível, vazio 409, um lote lógico aguardando e mensagem real AMQP. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

### CT-06: Estados de preparo

| Campo | Valor |
|---|---|
| Responsável | P2/P1 |
| Rastreia | RF09, RF10; RN08 |
| Passos | Tentar finalizar antes de iniciar; iniciar; consultar Pedidos; finalizar; aguardar consumo; repetir finalizar e iniciar já concluído; verificar versão estável e lista de prontos separada da fila ativa. |
| Esperado | Transição inválida 409; ambos serviços convergem em pronto sem duplicar lote. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

### CT-07: Alertas direcionados

| Campo | Valor |
|---|---|
| Responsável | P2/P1 |
| Rastreia | RF11, RNF04 |
| Passos | Conectar garçons A e B e token inválido; concluir lote de A; repetir evento enquanto A está conectado; desconectar A, concluir outro lote de A enquanto offline, reconectar e consultar via REST; testar também origem não autorizada e expiração em conexão ativa. |
| Esperado | Somente A recebe evento; token inválido/expirado e origem indevida recusados; sessão expirada desconectada; UI não duplica alerta na sessão; REST recupera o estado do lote concluído offline, sem exigir reprodução do alerta perdido. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

### CT-08: Entrega e encerramento

| Campo | Valor |
|---|---|
| Responsável | P1 |
| Rastreia | RF12, RF15; RN10 |
| Passos | Tentar entregar lote aguardando; encerrar com pendência; entregar pronto; encerrar; repetir entrega/encerramento; consultar mesa; tentar modificar finalizada; fechar comanda vazia sem pendências. |
| Esperado | 409 nos inválidos, 200 nos retries já concluídos, encerra somente sem pendências (incluindo comanda vazia), mesa livre e histórico mantido. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

### CT-09: Nova rodada

| Campo | Valor |
|---|---|
| Responsável | P1/P2 |
| Rastreia | RF13; RN09/RN10 |
| Passos | Após entrega do lote A, adicionar itens e confirmar lote B; verificar fila, total e fechamento antes/depois da entrega. |
| Esperado | Lote B contém só novos itens; bloqueio até B entregue. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

### CT-10: Gerência

| Campo | Valor |
|---|---|
| Responsável | P3/P1 |
| Rastreia | RF16, RF17 |
| Passos | Criar/editar/desativar produto; criar/editar mesa; tentar desativar ou renumerar mesa ocupada; consultar resumo. |
| Esperado | CRUD autorizado; 409 para desativação/renumeração de mesa ocupada; referências históricas intactas (renumerar mesa livre depois de fechar uma comanda não muda seu mesaNumero); totais corretos. |
| Obtido / evidência | Escopo P3 validado no Minikube (`docs/Backend/evidencias/P3-implantacao.md`) para CRUD de produtos via `/api/produtos` e UI do Gerente (34/34 Playwright). Aguarda integração P1 (`/api/mesas` e `/api/pedidos`) para fluxo de mesas/comandas no cluster. |
| Situação | Parcial (escopo P3 aprovado; aguarda integração P1) |

### CT-11: Interface responsiva e fluxo integral

| Campo | Valor |
|---|---|
| Responsável | P1/P2/P3 |
| Rastreia | RNF02, SD04 |
| Passos | Executar `npm ci`, `npm run typecheck` e `npm run build` em frontend; servir build pelo Gateway no cluster; abrir diretamente/recarregar `/garcom`, `/cozinha`, `/gerente` com perfis apropriados; conferir `/api/rota-inexistente`, `/interno/...` e asset inexistente sem fallback HTML; conferir `/config.json` sem segredos; abrir telas em viewport 360 px e 1920 px, testar navegação por teclado, foco e rótulos; verificar logout/relogin, montagem/desmontagem e ausência de sockets/listeners/polling duplicados; executar pela UI os fluxos funcionais de CT-02–CT-09 (mesa, itens, confirmação, preparo, alerta, entrega e nova rodada); injeção de falhas, corridas, duplicatas e testes de protocolo dos mesmos CTs são executados separadamente por API/integração. |
| Esperado | Build bem-sucedido e SPA navegável; API/rotas internas/assets não são mascarados pelo fallback; sem edição de código; botões, estados e alertas legíveis; tela de garçom adaptada ao celular; fila e estados atualizam via REST mesmo sem recarregar a página, sem depender exclusivamente de alerta. |
| Obtido / evidência | Escopo P3 validado no Minikube (`docs/Backend/evidencias/P3-implantacao.md`): build multi-stage `gateway` (`frontend` `tsc -b` + `vite build`), `/` servindo SPA, `/config.json` sem segredos, `/api/rota-inexistente` e `/interno/test` retornando 404 JSON; UI `auth` + `gerente` validadas (34/34 Playwright desktop/mobile). Aguarda integração P1/P2 para fluxos CT-02–CT-09 pela UI. |
| Situação | Parcial (escopo P3 aprovado; aguarda integração P1/P2) |

### CT-12: Tempo de resposta

| Campo | Valor |
|---|---|
| Responsável | Todos |
| Rastreia | RNF01 |
| Passos | Com cluster pronto e seed pequeno, medir 10 consultas autenticadas de cada rota de mesas, produtos e fila; registrar ambiente, valores e máximos. |
| Esperado | Cada consulta normal ≤2 s conforme RNF01; se exceder registrar falha e condições, sem ocultar. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

### CT-13: Kubernetes, reinício e reprodução

| Campo | Valor |
|---|---|
| Responsável | P3 + todos |
| Rastreia | RNF03, SD01, SD03, SD04 |
| Passos | Instalar no cluster limpo pelo README, construir imagem Gateway com build Vite e dependências npm fixadas; kubectl get pods,svc,pvc; reiniciar pod de Pedidos/Cozinha; consultar registros; repetir fluxo; verificar persistência do catálogo e da fila, identidade do broker e impedimento de acesso de cada usuário aos outros dois bancos de domínio. |
| Esperado | Serviços e PVC prontos; dados persistidos; comunicação volta após restart; anotar downtime. |
| Obtido / evidência | [Recorte P2 em Docker aprovado](../Backend/evidencias/P2-recuperacao.md): SIGKILL/reinício de Cozinha preservou fila, retiradas, cancelamento e outbox, inclusive sem broker na partida. [Recorte P3 em Minikube aprovado](../Backend/evidencias/P3-implantacao.md): builds Docker `cardapio`/`gateway`, deploy via `implantar-minikube.ps1`, 4 pods `1/1 Running` (`postgres`, `rabbitmq`, `cardapio`, `gateway`), PVCs `Bound`, isolamento estrito entre roles/bancos `pedidos`/`cardapio`/`cozinha`, persistência e identidade `rabbit@localhost` mantidas após `kubectl rollout restart` de Postgres e RabbitMQ, e `test_postgres_real.py` aprovado contra o cluster. Aguarda integração P1 (`pedidos`) para CT integrado completo no cluster. |
| Situação | Parcial — recortes P2 (Docker) e P3 (Minikube/PVCs/isolamento) aprovados; CT integrado completo aguarda P1 |

### CT-14: Falhas e reentrega

| Campo | Valor |
|---|---|
| Responsável | P1/P2 |
| Rastreia | SD02, SD04 |
| Passos | Interromper broker em ambiente de teste; confirmar lote; restabelecer broker e verificar retomada automática sem retry; repetir com mesmo ID; enviar duplicata e evento de versão anterior. Repetir falha na publicação de pronto após commit e verificar recuperação; entregar um snapshot mais recente antes do anterior, verificar que snapshots incompletos ou que alterem IDs/campos imutáveis não são aplicados; simular timeout HTTP na confirmação, repetir mesmo loteId, confirmar que não reenvia novos itens; verificar 503 de retirada interna após commit e reconciliação; simular resposta perdida de inclusão de item, confirmar que a interface Axios não repete POST automaticamente e reconsulta a comanda; confirmar que respostas REST antigas não sobrescrevem estado após mutação ou troca de sessão. |
| Esperado | 503 informa commit local/publicação pendente; retry periódico recupera com mesmo eventId; uma entrada lógica, nenhuma regressão, snapshots inválidos rejeitados, nenhuma nova versão em retry, convergência após broker retornar. |
| Obtido / evidência | [Recuperação operacional P2 aprovada](../Backend/evidencias/P2-recuperacao.md): queda/retorno real de RabbitMQ com serviços ligados, 503 após commit, múltiplos eventos pendentes, retomada sem novo HTTP, identidade/ordem estáveis, duplicatas e alertas direcionados. Confirmação/projeção e demais cenários de Pedidos/P1 continuam pendentes. |
| Situação | Parcial — recorte de Cozinha/Notificações aprovado; CT integrado P1/P2 pendente |

### CT-15: Evidência de mecanismos

| Campo | Valor |
|---|---|
| Responsável | Todos |
| Rastreia | SD02, SD04 |
| Passos | Executar fluxo com REST, log da chamada gRPC, eventos publicados/consumidos e Socket.IO WebSocket ativo. |
| Esperado | Evidências correlacionadas por pedidoId/loteId/eventId; não substituir por mock ou simulação. |
| Obtido / evidência | A preencher após execução |
| Situação | Não executado |

## Registro de execução

| Campo | Preenchimento |
|---|---|
| Commit e data | Branch `feat/p3-infra` (base `d3bd96b`) · 2026-12-01 |
| Ambiente Kubernetes e versões | Windows/PowerShell · Docker `29.4.0` · Minikube `v1.39.0` (`docker`) · `kubectl` `v1.34.1` · Kubernetes `v1.37.0` |
| Testes aprovados/reprovados | Escopo P3 aprovado (`CT-01`, `CT-03`, `CT-10`, `CT-11`, `CT-13` parciais por aguardarem integração P1/P2; 0 reprovações; `test_postgres_real.py` 1/1 no cluster) |
| Evidências | `docs/Backend/evidencias/P3-implantacao.md`, `docs/Backend/evidencias/P2-recuperacao.md`, `docs/Backend/evidencias/P2-integracao-gateway.md` (sem segredos) |
| Problemas encontrados e correções | Ajustes pré-deploy via revisão adversarial: proteção de PVC `rabbitmq-data`/Secret existente e UUIDs estáveis em `scripts/preparar-secrets.ps1`, restart automático pós-rebuild em `scripts/implantar-minikube.ps1` e `.gitattributes` com LF para `.sh`. |

O teste CT-13 é necessário para sustentar a implantação Kubernetes; entregar apenas manifests não basta. CT-15 exige comunicação observada entre processos reais. Não declarar bônus, disponibilidade ou desempenho sem evidência.
