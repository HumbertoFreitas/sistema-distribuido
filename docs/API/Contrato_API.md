# Contrato de API — Sistema de Gestão de Cozinha e Restaurante

## 1. Objetivo

Baseline de integração para os agentes, sujeita à ratificação única da equipe. Este documento define os contratos REST/AMQP/Socket.IO; o arquivo proto define gRPC. Os exemplos são fictícios, não respostas capturadas. Antes da entrega comparar com a implementação/Swagger e ajustar divergências.

## 2. Convenções gerais

| Aspecto | Convenção |
|---|---|
| Entrada pública local | `http://localhost:8080/api` (Gateway via port-forward) |
| Formato | JSON, camelCase; IDs UUID, data/hora ISO 8601 UTC; valores monetários inteiros em centavos BRL, dentro da faixa inteira segura do JavaScript |
| Autenticação | `Authorization: Bearer <token>`; JWT HS256 com sub, role, exp; validade de 8 h na baseline, sem refresh |
| Perfis | `garcom`, `cozinha`, `gerente` |
| Erros | `{ "error": { "code": "...", "message": "..." } }` |
| Listagens | Arrays JSON sem paginação no recorte acadêmico |
| Exclusão | 204 quando bem-sucedida; catálogos/mesas desativados, preservando histórico |
| Campos sensíveis | Não retornar senhas, hashes, tokens de outros usuários ou detalhes internos |

| HTTP | Código | Situação |
|---|---|---|
| 400 | VALIDATION_ERROR | Body inválido, quantidade ou preço inválido |
| 401 | UNAUTHORIZED | Credencial/token inválido ou ausente |
| 403 | ACCESS_DENIED | Perfil ou titularidade incorretos |
| 404 | NOT_FOUND | Recurso ou rota inexistente |
| 405 | METHOD_NOT_ALLOWED | Método não permitido na rota |
| 409 | MESA_OCUPADA | Comanda aberta na mesma mesa |
| 409 | INVALID_STATE | Estado não permite operação, sem itens, pendência de entrega, lote ainda não recebido pela Cozinha na retirada interna, ou número de mesa duplicado |
| 409 | PRODUTO_INDISPONIVEL | Produto não pode ser adicionado |
| 503 | DEPENDENCY_UNAVAILABLE | Cardápio, broker ou outro serviço inacessível; não presumir operação concluída |
| 500 | INTERNAL_ERROR | Erro inesperado; detalhes só no log |

## 3. Tabela-resumo das rotas

Todas as rotas públicas passam pelo Gateway, preservando o prefixo `/api` até o serviço de destino; login e /me são atendidos pelo próprio Gateway. A rota `/interno` não é roteada externamente. G = garçom, C = cozinha, M = gerente. G opera apenas sua comanda. Serviços retornam 200 (consulta/mutação), 201 (criação), 204 (remoção pública), ou erro definido; retirada interna retorna 200. Gateway repassa status e JSON sem alterar semântica.

| Método e rota | Dono | Perfil | Entrada / saída |
|---|---|---|---|
| POST /api/auth/login | P3 | Público | login, senha → token, usuario |
| GET /api/auth/me | P3 | G/C/M | usuario autenticado |
| GET /api/mesas | P1 | G/M | lista de mesas com situação e pedidoId quando permitido |
| POST /api/mesas | P1 | M | numero → mesa |
| PATCH /api/mesas/{id} | P1 | M | numero, ativa (parciais) → mesa |
| DELETE /api/mesas/{id} | P1 | M | desativar mesa livre → 204 |
| GET /api/produtos | P3 | G/M | disponíveis para G; catálogo para M |
| POST /api/produtos | P3 | M | nome, precoCentavos, disponivel → produto |
| PATCH /api/produtos/{id} | P3 | M | campos parciais → produto |
| DELETE /api/produtos/{id} | P3 | M | desativar → 204 |
| POST /api/pedidos | P1 | G | mesaId → comanda; garçom vem do JWT |
| GET /api/pedidos | P1 | G/M | próprias para G; todas para M |
| GET /api/pedidos/{id} | P1 | G/M | comanda detalhada |
| POST /api/pedidos/{id}/itens | P1 | G | produtoId, quantidade → item |
| DELETE /api/pedidos/{id}/itens/{itemId} | P1 | G | retirar item elegível → 204 |
| POST /api/pedidos/{id}/lotes | P1 | G | loteId → lote confirmado; repetição retorna mesmo lote |
| POST /api/pedidos/{id}/lotes/{loteId}/entregar | P1 | G | sem corpo → lote entregue |
| POST /api/pedidos/{id}/encerrar | P1 | G/M | sem corpo → comanda finalizada |
| GET /api/cozinha/lotes | P2 | C | lotes confirmados aguardando/em preparo/prontos |
| POST /api/cozinha/lotes/{id}/iniciar | P2 | C | sem corpo → lote em preparação |
| POST /api/cozinha/lotes/{id}/finalizar | P2 | C | sem corpo → lote pronto |
| DELETE /interno/lotes/{id}/itens/{itemId} | P2 | Serviço Pedidos | retirada enquanto aguardando → snapshot versionado; não expor no Gateway |

`GET /health` (liveness) e `GET /ready` (readiness) em cada serviço HTTP, sem autenticação, sem dados sensíveis, acessíveis no cluster; o Gateway pode expor seu próprio health/ready. A rota interna exige `X-Internal-Service-Token` com o segredo exclusivo de Pedidos/Cozinha. Não encaminhar esse cabeçalho enviado pelo navegador.

## 4. Contratos principais

### 4.1 Autenticação

```json
{"login":"garcom-a","senha":"<credencial de demonstração>"}
```

Resposta:

```json
{"token":"<JWT>","usuario":{"id":"11111111-1111-4111-8111-111111111111","login":"garcom-a","role":"garcom"}}
```

O cliente apresenta token nas rotas e no handshake Socket.IO. Não aceitar role/garcomId do corpo como identidade.

### 4.2 Mesas e cardápio

Mesa: `{ "id": "<uuid>", "numero": 1, "ativa": true, "ocupada": false, "pedidoId": null }`.
Produto: `{ "id": "<uuid>", "nome": "Suco", "precoCentavos": 800, "disponivel": true, "ativo": true }`.

`POST /api/pedidos` recebe `{ "mesaId": "<uuid>" }`; `POST .../itens` recebe `{ "produtoId": "<uuid>", "quantidade": 2 }`. Pedidos valida gRPC e grava preço/nome snapshot. Comanda detalhada:

```json
{
  "id":"<pedidoId>","mesaId":"<mesaId>","mesaNumero":1,"garcomId":"<garcomId>",
  "status":"aguardando_preparacao","totalCentavos":1600,
  "criadoEm":"2026-11-30T15:00:00Z","finalizadoEm":null,
  "itens":[{"id":"<itemId>","produtoId":"<produtoId>","nomeProduto":"Suco","quantidade":2,"precoUnitarioCentavos":800,"loteId":"<loteId>","removido":false}],
  "lotes":[{"id":"<loteId>","status":"aguardando_preparacao","envioPendente":false}]
}
```

Datas e IDs acima são ilustrativos. `POST .../lotes` recebe `{ "loteId": "<uuid gerado uma vez pela UI>" }`, confirma só itens ativos sem lote. Repetir o mesmo ID não confirma itens novos; tenta publicar pendência, se houver, e devolve estado do lote existente quando resolvida (ou 503 enquanto pendente). Em conflito de ID com outro pedido, 409 INVALID_STATE. Um lote existente só pode ser recuperado após validar a titularidade da comanda; repetir a confirmação de lote já criado não modifica a comanda, inclusive após seu fechamento. Em falha de publicação, 503 com mensagem para tentar novamente usando mesmo loteId; não gerar novo ID no retry. Entrega/fechamento validam estados e são idempotentes se a mesma ação já foi concluída, sempre após autorização. Repetir entrega de lote entregue ou fechamento de comanda finalizada retorna o estado existente (200), sem mutar nada. Novos itens, confirmações inéditas e novas retiradas em comanda finalizada retornam 409; retirada já aplicada pode retornar 204 sem mutação.

### 4.3 gRPC — Cardápio

Fonte única: [cardapio.proto](cardapio.proto). Gerar stubs Python a partir desse arquivo; não manter cópias manuais do proto nos serviços.

P3 mantém servidor em `cardapio:50051`; P1 cliente interno com deadline de 2 s. UUID inválido: gRPC INVALID_ARGUMENT → HTTP 400 VALIDATION_ERROR; produto inexistente: gRPC NOT_FOUND → HTTP 404 NOT_FOUND; produto desativado ou indisponível: disponivel=false → HTTP 409 PRODUTO_INDISPONIVEL; erro de transporte: UNAVAILABLE/DEADLINE_EXCEEDED, convertido em 503. Validar também a resposta gRPC: produto_id corresponde ao solicitado, nome não vazio e preco_centavos entre 0 e 9007199254740991; o int64 do proto comporta essa faixa, mas também valores fora dela. Resposta inconsistente é falha de dependência (503 DEPENDENCY_UNAVAILABLE), sem inserir item. Não inserir item quando a validação falhar. Não retornar preço ao cliente como autoridade do cálculo: Pedidos usa resposta do serviço.

### 4.4 Cozinha

`GET /api/cozinha/lotes` retorna snapshots com `loteId`, `pedidoId`, `mesaNumero`, `garcomId`, `status`, `versao`, `criadoEm`, `itens` (id, nomeProduto, quantidade, removido). Ordenar aguardando por criadoEm e ID. Mudanças de estado válidas incrementam versão; repetição de operação já aplicada tenta republicar pendências do lote e retorna snapshot se resolvidas (ou 503 se persistirem), sem incrementar novamente. Retirada interna valida o estado aguardando atomicamente; se todos itens removidos, status cancelado. Retirada repetida do mesmo item retorna snapshot mesmo se preparo avançou posteriormente, sem nova mutação, observada a regra de pendência da seção 7.2. Antes de modificar localmente o item, Pedidos usa resposta/versão válida da Cozinha; eventos podem reconciliar a resposta perdida.

## 5. RabbitMQ — contrato de eventos

Exchange topic durável `restaurante.eventos`; mensagem JSON persistente. Filas duráveis:

| Fila | Binding | Consumidor |
|---|---|---|
| cozinha.pedidos | pedido.criado | Cozinha |
| pedidos.status | pedido.em_preparacao, pedido.pronto, pedido.itens_atualizados | Pedidos |
| notificacoes.prontos | pedido.pronto | Notificações |

`pedido.criado` (versao=0) leva snapshot inicial. Cozinha inicia sua versão em 0; início, conclusão e retirada incrementam a versão. Eventos de estado levam snapshot completo de itens, de modo que um evento mais recente possa reconciliar uma retirada anterior. Exemplo de `pedido.pronto`:

```json
{
  "eventId":"<uuid estável da operação>","tipo":"pedido.pronto","ocorridoEm":"2026-11-30T15:05:00Z",
  "pedidoId":"<pedidoId>","loteId":"<loteId>","mesaNumero":1,"garcomId":"<garcomId>",
  "versao":2,"status":"pronto","criadoEm":"2026-11-30T15:00:00Z",
  "itens":[{"id":"<itemId>","nomeProduto":"Suco","quantidade":2,"removido":false}]
}
```

| Evento | Produtor | Consumidor | Efeito |
|---|---|---|---|
| pedido.criado | Pedidos | Cozinha | inserir lote aguardando se inexistente |
| pedido.em_preparacao | Cozinha | Pedidos | projetar início e snapshot |
| pedido.pronto | Cozinha | Pedidos, Notificações | projetar conclusão e alertar |
| pedido.itens_atualizados | Cozinha | Pedidos | projetar retirada/cancelamento |

Declarar toda a topologia idempotentemente antes da primeira publicação, inclusive se os consumidores ainda não estiverem ativos. Usar confirmação do publicador e publicação obrigatoriamente roteável; ACK após persistência/efeito, retry de evento pendente com mesmo ID, versões antigas ignoradas; ver detalhes na seção 7. Pedidos não regride lote entregue por reentrega de pronto. Mensagens inválidas: registrar e rejeitar sem requeue infinito; falhas transitórias: tentar com controle. Não usar fila única compartilhada por Pedidos e Notificações, pois ambos precisam receber o evento pronto. Notificações não garante recebimento offline.

## 6. Socket.IO

Servidor local `http://localhost:3001`, path `/socket.io`, CORS limitado à origem local do Gateway, cliente com `auth: { token }`, transporte `websocket`. Validar JWT e role garcom no handshake, entrar em sala `garcom:<sub>`. O servidor emite `pedido.pronto` somente à sala derivada do garcomId do evento. Payload: `eventId`, `pedidoId`, `loteId`, `mesaNumero`, `status: "pronto"`. Cliente deduplica eventId na sessão e consulta REST ao conectar, reconectar ou receber alerta. A reconexão não reproduz eventos perdidos: ela recupera somente o estado atual consultável por REST; o alerta é uma tentativa de entrega em tempo real. Não permitir que o cliente escolha sala de outro garçom. Após expiração do token, exigir nova autenticação/conexão. Não é WebSocket bruto: cliente e servidor usam protocolo Socket.IO.

## 7. Detalhes normativos de integração (baseline)

### 7.1 REST: tipos, retornos e erros

- Quando houver corpo, o formato é JSON (Content-Type application/json); rotas sem corpo não exigem JSON. Rejeitar campos desconhecidos e PATCH vazio; não aceitar null nos campos obrigatórios. UUIDs canônicos, strings não vazias após trim (senha não é aparada); valores monetários e totais devem caber no inteiro seguro JSON/JavaScript (até 9007199254740991 centavos), sem arredondamento. Usar BIGINT para preço e cálculo inteiro, validar o total antes de gravar. UUID inválido, campo obrigatório ausente, tipo inválido ou validação FastAPI (422 por padrão) são convertidos para HTTP 400 VALIDATION_ERROR com o envelope da seção 2. `numero` e `quantidade` são inteiros positivos de 1 a 2147483647 (compatíveis com INTEGER do PostgreSQL e inteiros seguros JSON); `precoCentavos` inteiro não negativo; nomes/login não vazios. PATCH aceita somente campos listados, sem `id` editável. O contrato usa booleanos JSON verdadeiros, não strings; não aceitar valores negativos, fracionários ou booleanos como inteiros. `DELETE` retorna 204 sem corpo, exceto retirada interna que retorna 200. Erro 409 de número de mesa duplicado usa INVALID_STATE.
- 401 para autenticação ausente/inválida/expirada, 403 para perfil/posse proibidos, 404 para recurso inexistente. Verificar autorização antes de mutar inclusive em retries. Gateway preserva status/corpo e encaminha Bearer; serviços de domínio validam JWT localmente. Roteamento por prefixo de segmento exato (`/api/mesas`, `/api/pedidos`, `/api/produtos`, `/api/cozinha`), preservando caminho e query; somente rotas públicas listadas são autorizadas. Não usar destino fornecido pelo cliente; não encaminhar `/interno`, `/health` ou `/ready` de upstreams. Adaptar erros do framework ao envelope comum, inclusive JSON malformado e método/rota desconhecido (405 METHOD_NOT_ALLOWED / 404 NOT_FOUND). Timeout/falha de conexão upstream → 503 DEPENDENCY_UNAVAILABLE; não concluir que uma mutação remota falhou só porque houve timeout.
- `POST /api/auth/login` → 200 com `token, usuario`; `GET /api/auth/me` → 200 com o objeto `usuario` diretamente (`id,login,role`). JWT HS256, `sub` é UUID do funcionário, `role` é enum, `exp` em segundos Unix obrigatório. Fixar HS256 como único algoritmo aceito; verificar assinatura, exp, sub e role, sem confiar em cabeçalhos de identidade do navegador. Login compara hash bcrypt de senha (`AUTH_USERS_JSON`, formato do guia Kubernetes); nenhuma rota cadastra funcionários. Gateway lê credenciais privadas com IDs estáveis.
- `GET /api/mesas` → 200 array de Mesa; gerente vê ativas e inativas, garçom somente ativas. `pedidoId` só aparece como UUID ao proprietário ou gerente, senão null; `ocupada` continua verdadeiro. `POST /api/mesas` → 201 Mesa ativa; `PATCH` → 200 Mesa. DELETE, PATCH `ativa:false` ou alteração do número só em mesa livre, validação transacional; reativação permitida. DELETE repetido de mesa já inativa retorna 204. Número da mesa é único inclusive entre inativas.
- `GET /api/produtos` → 200 array de Produto; garçom recebe somente ativo e disponível, gerente recebe todos. POST → 201 Produto ativo (disponivel obrigatório); PATCH → 200 Produto, aceita `nome,precoCentavos,disponivel` apenas; produto desativado não pode ser alterado (409 INVALID_STATE). DELETE desativa (`ativo=false,disponivel=false`) e é idempotente; nesta baseline não há reativação de produto excluído. Catálogo indisponível nunca autoriza inclusão.
- `GET /api/pedidos` → 200 array de comandas detalhadas, incluindo histórico, filtradas por proprietário para G, todas para M. `GET /api/pedidos/{id}` → 200 mesma estrutura. POST com `mesaId` → 201 comanda detalhada, mesa ativa e livre; garcomId vem do JWT. Mesa inativa → 409 INVALID_STATE. `POST .../itens` → 201 objeto Item (estrutura de 4.2, loteId=null, removido=false); não aceitar preço/nome/garçom vindos do cliente. Rascunhos removidos ficam marcados `removido=true` (não são somados, nem enviados); repetir DELETE retorna 204, sem efeito adicional.
- `POST .../lotes` → 201 na primeira confirmação bem-sucedida, 200 na repetição, objeto Lote (`id,status,envioPendente`); mesma chave não cria segundo lote. Em falha após commit, usar erro 503 com `error.code`, `error.message` e, quando conhecido, `error.loteId` e `error.envioPendente=true` (estes dois campos são opcionais). A UI conserva o loteId por par (sub autenticado, comanda) em sessionStorage enquanto a confirmação não estiver resolvida: reutiliza-o após 503/timeout, inclusive se GET ainda não localizar o lote; se localizar o lote e envioPendente=false, encerra o retry. Não libera nova confirmação ou edição de rascunhos enquanto o resultado anterior for incerto; permite descartar a chave após uma rejeição definitiva sem commit (por exemplo, 400 ou 409 de lote vazio). O servidor valida loteId antes de coletar itens novos; bloqueia a linha da comanda ao confirmar, modificar rascunhos ou fechar, e a mesa ao abrir/alterar (além do índice único). Não manter transação aberta durante chamadas gRPC/AMQP; revalidar comanda após obter preço. Requisições de retirada confirmada não mantêm lock de Pedidos durante a chamada interna; aplicar snapshot em transação posterior. `POST .../entregar` → 200 objeto Lote; `POST .../encerrar` → 200 comanda detalhada. Nenhum corpo nesses dois POSTs. `GET /api/pedidos/{id}` permite recuperar resultado em caso de resposta perdida. A abertura e a inclusão de itens não são operações idempotentes por chave: após timeout/503 com resultado incerto, não repetir automaticamente esses POSTs; consultar mesas/comanda e exibir o estado observado antes de permitir nova ação deliberada. A UI deve bloquear duplo clique enquanto a requisição estiver em curso.
- `GET /api/cozinha/lotes` → 200 array de SnapshotCozinha; inclui aguardando, em preparação e prontos (prontos são histórico de preparo, não fila ativa nem prova de entrega). Não inclui cancelados. Iniciar/finalizar → 200 SnapshotCozinha; retirada interna → 200 SnapshotCozinha, inclusive cancelado. Cozinha não recebe estado entregue/finalizado; Pedidos é fonte de verdade da entrega. O painel separa aguardando/em preparo de prontos, sem exigir evento adicional.
- SnapshotCozinha tem `loteId,pedidoId,mesaNumero,garcomId,status,versao,criadoEm,itens`; `itens` inclui todos os itens do lote, inclusive os retirados, com `id,nomeProduto,quantidade,removido`. `status` é `aguardando_preparacao|em_preparacao|pronto|cancelado`. O Lote de Pedidos também admite `entregue`. Datas ISO 8601 UTC; nulos JSON, nunca string "null". `criadoEm` do lote permanece constante; timestamps do evento não o substituem. Listas de itens/lotes ordenadas deterministicamente (ID ou criadoEm/ID); listagens de fila por criadoEm/ID.
- Comanda.status é calculado conforme [RN08](../Requisitos/04-regras-negocio.md), não é estado da cozinha. `totalCentavos` inclui rascunhos e itens enviados ativos; fechamento só sem rascunhos, sem lotes ativos não entregues e sem envio inicial pendente. Gerência deriva resumo via GET /api/pedidos, sem novo endpoint. `mesaNumero` na comanda e nos eventos é o número registrado na abertura da comanda (snapshot imutável); `GET /api/mesas` mostra o número atual. Uma renumeração depois de fechar não altera o histórico. Não há CRUD de usuário, endpoint de pagamento, endpoint de entrega em Cozinha ou chamada direta do frontend aos microsserviços de domínio.

### 7.2 AMQP: envelope, versão e recuperação

Todos os quatro eventos têm exatamente os campos do envelope da seção 5 (incluindo `criadoEm` do lote); `tipo` deve coincidir com routing key. `itens` contém a lista completa do lote, inclusive retirados, nunca só o delta. Campos de IDs são UUID, `versao` inteiro de 0 a 2147483647, `mesaNumero` e `quantidade` inteiros de 1 a 2147483647. Incrementar versão sem ultrapassar o limite; nenhuma mutação deve produzir versão inválida. Cada produtor deve permitir localizar os eventos de um lote (campo `lote_id` no registro de evento pendente, além do payload; sem FK cruzada). O evento `pedido.criado` tem versao=0, status=aguardando_preparacao e todos removido=false; os demais são produzidos pela Cozinha com versão ≥1: `pedido.em_preparacao` → em_preparacao, `pedido.pronto` → pronto, `pedido.itens_atualizados` → aguardando_preparacao ou cancelado. Nunca publicar rascunhos, entrega ou fechamento como eventos de preparo. Um exemplo válido deve usar UUIDs reais; os placeholders da seção 5 são ilustrativos.

- Cada produtor (Pedidos/Cozinha) grava a mudança e evento pendente na mesma transação. `eventId` é gerado uma vez, guardado no registro e no payload; `ocorridoEm` também é fixado uma vez. Publicar após commit com publisher confirm e mandatory=true; somente depois de confirmação sem retorno por falta de rota marcar `publicado_em`. Em timeout, manter pendente. Se houver confirmação positiva do broker mas falha ao gravar publicado_em, manter pendente e aceitar eventual duplicata. Um laço simples por processo tenta pendentes periodicamente (ex.: a cada 2 s) e ao iniciar; tentativa imediata/retry HTTP usa o mesmo mecanismo serializado (lock por evento no processo) para evitar corridas. Não precisa de serviço de outbox separado.
- Se publicação imediata falhar após commit, retornar 503 com mensagem explícita de operação gravada e publicação pendente. Isso não significa rollback. Repetir a operação idempotente ou consultar o estado; o laço retoma mesmo sem retry do usuário. Para iniciar/finalizar/retirada, a versão original e o evento pendente são preservados. Repetição de operação já aplicada tenta todos os eventos pendentes do mesmo lote em ordem de versão, sem criar versão adicional; se a publicação continuar pendente, responde 503 novamente. Se não houver pendência, devolve snapshot atual. A publicação imediata e o laço de retry usam a mesma rotina; pendências de um lote não impedem tentativa de outros lotes. Iniciar após pronto é repetição apenas se já houve início; iniciar lote cancelado e finalizar lote aguardando/cancelado retornam 409. Uma operação de retirada já efetivada é idempotente mesmo após avanço do estado.
- Cozinha insere lote e itens uma única vez (PK loteId); duplicata de `pedido.criado` não reseta estado nem itens removidos. Pedidos aplica snapshot somente se `versao > versao_cozinha`, dentro de transação, validando lote/pedido/itens conhecidos. Eventos fora de ordem podem pular versões porque snapshot é completo; versão antiga/igual é ACK sem efeito. Lote entregue nunca regride; snapshots posteriores incompatíveis com entrega são registrados e rejeitados. Cozinha é a única autoridade para versão de preparo. Validar também identidade imutável do lote (pedidoId, garcomId, mesaNumero, criadoEm), conjunto exato de IDs dos itens originais e campos imutáveis nomeProduto/quantidade. Um snapshot mais recente pode pular versões, mas nunca reativar item removido ou regredir estado; a lista deve incluir também retirados. Cancelado exige todos removidos; demais estados exigem ao menos um item ativo. Não aplicar snapshot parcial/incompatível. Para snapshots antigos/iguais válidos, não alterar estado; comparar monotonicidade com o estado atual somente se a versão recebida for maior (um snapshot antigo pode naturalmente conter itens que foram removidos depois). Retirada interna usa a mesma rotina de aplicação de snapshot em Pedidos, independentemente da ordem da resposta e do evento.
- ACK após commit do consumidor; falhas transitórias podem ser reentregues com espera limitada (ex.: reconectar após 2 s, sem loop imediato). Mensagem inválida ou referência impossível no protocolo é registrada e rejeitada sem requeue. Notificações ACK após tentativa de emissão aos sockets ativos; não há garantia durável de recepção nem exatamente uma vez. UI deduplica alertas por eventId.
- Na retirada interna, lote ainda não materializado em Cozinha retorna 409 INVALID_STATE (mensagem para consultar/tentar novamente); item inexistente em lote conhecido retorna 404. Se Cozinha informa 503 com commit local, Pedidos repassa 503 sem inventar snapshot; se houver timeout sem resposta, informa resultado incerto, sem afirmar commit ou rollback. A reconciliação posterior usa os eventos/snapshot.
- Pedidos expõe envioPendente com base no evento inicial `pedido.criado` ainda não confirmado; confirmação do broker não equivale a consumo. Ao perder resposta da retirada, não remover item localmente por suposição; reconsulta ou retry e snapshots reconciliam. Enquanto o lote estiver aguardando/em preparo/pronto, fechamento permanece bloqueado; após convergência, entrega e fechamento usam estado local versionado. Não implementar transação distribuída.

### 7.3 Socket.IO e frontend

SPA React/TypeScript com Vite, Tailwind CSS, shadcn/ui (Base UI), React Router, Axios e Socket.IO Client; ver [stack](../Backend/Definicao_e_Justificativa_da_Stack_de_Interface.md). Nenhuma alteração nas rotas REST de negócio, proto, payloads AMQP ou alerta da seção 6.

**Navegação e sessão (P3):** rotas públicas `/login`; privadas `/garcom`, `/cozinha`, `/gerente` (uma por perfil homônimo); `/` redireciona para login ou tela do perfil validado. `ProtectedRoute.tsx` usa o contexto, aguarda validação inicial e impede acesso visual a perfil incorreto (mensagem de acesso negado ou redirecionamento para o próprio painel). Rota desconhecida apresenta tela de não encontrado; acesso direto/reload funciona pelo fallback SPA do Gateway. O backend autoriza cada operação; rotas protegidas não são controle de segurança suficiente. Ao restaurar a sessão, consultar `GET /api/auth/me` e usar o perfil retornado, não confiar em dados editáveis no browser. Se falha transitória impedir validar sessão inicial, mostrar erro e opção de tentar novamente, sem liberar tela privada nem confundir com credencial inválida.

**Contrato TypeScript compartilhado:** caminhos relativos a `frontend/src/`, conforme a [organização por features](../../frontend/README.md#organização-por-features). P3 mantém tipos de sessão, erro e DTOs comuns em `shared/types/` a partir deste documento; P1/P2 mantêm tipos privativos em suas features e alinham mudanças de DTO comum com P3. UUID e datas são strings; valores em centavos são números inteiros seguros, sem arredondamento nos payloads.

```ts
// shared/types/auth.ts (P3)
export type Role = "garcom" | "cozinha" | "gerente";
export type Usuario = { id: string; login: string; role: Role };
export type Sessao = { token: string; usuario: Usuario };
// shared/types/api.ts (P3)
export type ApiError = { status: number | null; code: string; message: string; details?: unknown };
// shared/types/alertas.ts (P2, contrato acordado com P1/P3)
export type AlertaPronto = { eventId: string; pedidoId: string; loteId: string; mesaNumero: number; status: "pronto" };
```

- `shared/services/auth.ts` (P3): `getSession(): Sessao | null`, `login(login: string, senha: string): Promise<Sessao>`, `logout(): void`. Guardar sessão validada em sessionStorage; limpar dados e propagar alteração à `shared/contexts/AuthContext.tsx`. Contexto exporta `useAuth()` com `session` (sessão validada ou null), `loading` (validação inicial), `error` (ApiError ou null), `retrySession(): Promise<void>`, `login`, `logout`; é a única fonte reativa da sessão. Implementar recuperação de sessão com `/api/auth/me`, expiração por timer e limpeza de efeitos no logout. Não registrar nem expor tokens. Sem refresh token.
- `shared/services/api.ts` (P3): uma instância Axios, baseURL relativa `/` (mesma origem do Gateway), timeout padrão de 10 s como baseline proposta, sem retry automático. Exportar `api<T>(path: string, options?: Pick<AxiosRequestConfig, "method" | "data" | "params" | "signal" | "timeout">): Promise<T | null>`; aceitar apenas caminhos relativos `/api/...`, validar o caminho normalizado (sem segmentos `..` ou barras invertidas); aplicar somente as opções permitidas, sem override de URL/baseURL e sem destino externo; anexar Bearer da sessão (exceto login), retornar `response.data`, `null` em 204. `options` permite `method`, `data`, `params`, `signal` e timeout acordado, sem sobrescrever identidade. Erros normalizados como `ApiError`; em HTTP, preservar `status`, `error.code`, `error.message` e campos adicionais do objeto `error` em `details` (inclusive informação de commit local/publicação pendente em 503). Sem resposta: `status: null`, `code: NETWORK_ERROR` ou `TIMEOUT`; cancelamento identificável (`CANCELED`), sem toast de falha. Em 401 autenticado, invalidar apenas a sessão associada à requisição, sem apagar nova sessão por resposta antiga; 401 do login mostra credencial inválida. 403 não faz logout. Login e chamadas de sessão usam a mesma camada HTTP sem dependência circular entre módulos.
- `shared/services/config.ts` (P3): carregar `GET /config.json` público no Gateway, sem Bearer, via Axios, resposta `{ "socketUrl": "http://localhost:3001" }` na implantação local. Validar URL HTTP(S) de configuração; cache apenas em memória e expor falha/retry. Não usar DNS de pod, segredos, valores sensíveis ou URL Socket.IO compilada no bundle. API REST continua relativa à origem. Ausência de configuração de socket deve deixar REST funcional e indicar alerta indisponível.
- `shared/services/socket.ts` (P2): exportar `iniciarAlertas(socketUrl: string, token: string, onPronto: (payload: AlertaPronto) => void, onReconectar: () => void): () => void`; função de limpeza idempotente. `onReconectar` roda a cada conexão autenticada, inclusive a primeira; P1 recarrega por REST. Deduplicar `eventId` durante a sessão (não prometer entrega durável); limpar ao trocar sessão. Cliente npm `socket.io-client` importado no bundle, compatível com servidor; sem CDN nem global `io`. Path `/socket.io`, `auth: { token }`, `transports: ["websocket"]`.

**Ciclo operacional:** servidor restringe origem exata `http://localhost:8080`, inclusive no handshake WebSocket (CORS sozinho não basta), valida assinatura, exp e role; sala derivada de `sub`. Cliente abre socket apenas para garçom autenticado. P1 integra alertas à página do garçom; P2 mantém cliente e servidor. Em desmontagem/troca de sessão/logout, remover listeners, desligar socket e cancelar consultas/timers. Efeitos React devem suportar montagem/limpeza repetida (inclusive StrictMode) sem conexões ou listeners duplicados. Expiração do token exige nova autenticação; não insistir em reconectar com token inválido. Falha de conexão transitória não impede REST. Na reconexão ou alerta, recarregar comanda; se alerta chegar antes da projeção, manter estado retornado por REST. Não marcar pronto/entregue por alerta isolado; não repetir alertas offline como se entregues.

Garçom (mesas/comanda selecionada) e cozinha (fila) consultam ao abrir, após mutações e por polling de 3 s enquanto visíveis; gerência ao abrir, após mutação ou sob demanda. Oferecer atualização manual, evitar sobreposição, cancelar leituras obsoletas com AbortController/signal e descartar respostas antigas que sobrescreveriam estado recente. Retomar atualização ao voltar à tela. Em falha transitória manter última visão identificada como desatualizada; nunca usar cancelamento de mutação como prova de rollback. Bloquear clique repetido durante mutação. Ao timeout, reconsultar estado; confirmação conserva o mesmo loteId por sessão/comanda, bloqueia nova confirmação e edição dos rascunhos enquanto incerta e reutiliza o ID mesmo se o GET ainda não localizar o lote, conforme seções 4 e 7.1, e inclusão de item nunca é repetida automaticamente. Logout/401 interrompem polling e socket. Não é necessário outro protocolo ou biblioteca de cache.

## 8. Status da implementação

As rotas da Cozinha e os transportes AMQP/Socket.IO de P2 foram implementados e testados localmente, incluindo fluxo entre imagens Docker. Evidências e limitações em [Cozinha](../../services/cozinha/README.md), [Notificações](../../services/notificacoes/README.md) e [status](../Requisitos/13-status.md). Os demais serviços e a integração P1/P3/Kubernetes continuam pendentes; nenhum CT-01–15 integrado é declarado concluído. Essa evidência não substitui a ratificação coletiva da baseline.
