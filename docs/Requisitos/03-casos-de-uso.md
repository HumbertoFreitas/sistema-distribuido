# Casos de Uso

![Diagrama de casos de uso](diagrams/casos-de-uso.png)
[fonte Graphviz](diagrams/casos-de-uso.dot)

## Atores

| Ator | Descrição |
|---|---|
| Garçom | Atendimento móvel, pedidos, entrega e alertas |
| Cozinha | Fila e preparo |
| Gerente | Cadastro, consulta operacional e encerramento |

## Matriz de acesso

| Caso | Garçom | Cozinha | Gerente |
|---|:---:|:---:|:---:|
| UC-01 Autenticar funcionário | ✓ | ✓ | ✓ |
| UC-02 Abrir e consultar comanda | ✓ | — | — |
| UC-03 Gerenciar itens | ✓ | — | — |
| UC-04 Confirmar lote para cozinha | ✓ | — | — |
| UC-05 Preparar lote | — | ✓ | — |
| UC-06 Receber aviso | ✓ | — | — |
| UC-07 Entregar e encerrar | ✓ | — | ✓ |
| UC-08 Adicionar nova rodada | ✓ | — | — |
| UC-09 Manter cardápio | — | — | ✓ |
| UC-10 Manter mesas | — | — | ✓ |
| UC-11 Consultar resumo | — | — | ✓ |

Gerente também pode consultar mesas e comandas em UC-11; não opera preparo nem entrega. Login é precondição, não repetido como include em cada caso. UC-08 reutiliza UC-03 e UC-04; UC-06 é consequência do fluxo de conclusão, não depende de intervenção da cozinha no dispositivo.

## Casos de uso — textual

### UC-01 — Autenticar funcionário

| Campo | Descrição |
|---|---|
| Ator | Todos |
| Requisitos | RF01 |
| Precondição | Credenciais predefinidas |
| Fluxo principal | Acessa login, informa credenciais, Gateway valida hash e emite JWT; navegador abre tela correspondente. |
| Alternativas | Credenciais inválidas ou token expirado: acesso negado. |
| Pós-condição | Sessão autenticada |

### UC-02 — Abrir e consultar comanda

| Campo | Descrição |
|---|---|
| Ator | Garçom |
| Requisitos | RF02, RF03, RF14 |
| Precondição | Mesa ativa; garçom autenticado |
| Fluxo principal | Consulta mesas, seleciona livre e abre comanda, ou consulta sua comanda já aberta e o total. |
| Alternativas | Mesa ocupada: 409; comanda alheia: 403. |
| Pós-condição | Uma comanda aberta por mesa |

### UC-03 — Gerenciar itens

| Campo | Descrição |
|---|---|
| Ator | Garçom |
| Requisitos | RF04, RF05, RF06 |
| Precondição | Comanda aberta própria |
| Fluxo principal | Consulta cardápio, seleciona produto e quantidade; Pedidos valida por gRPC, grava preço; permite remoção antes do preparo. |
| Alternativas | Produto indisponível, quantidade inválida ou lote em preparo: recusar. |
| Pós-condição | Itens e total atualizados |

### UC-04 — Confirmar lote para cozinha

| Campo | Descrição |
|---|---|
| Ator | Garçom |
| Requisitos | RF07 |
| Precondição | Ao menos um item novo |
| Fluxo principal | Confirma itens novos; Pedidos cria lote, publica pedido.criado; Cozinha registra fila. |
| Alternativas | Sem itens: 409; falha do broker: 503 após eventual commit local, retry periódico e repetição com mesmo loteId; não afirmar rollback. |
| Pós-condição | Lote confirmado e publicação registrada; fila aparece após consumo assíncrono |

### UC-05 — Preparar lote

| Campo | Descrição |
|---|---|
| Ator | Cozinha |
| Requisitos | RF08, RF09, RF10 |
| Precondição | Lote confirmado |
| Fluxo principal | Consulta fila, inicia preparo, finaliza; publica eventos de estado. |
| Alternativas | Transição inválida: 409; repetição mesma operação não duplica evento lógico. |
| Pós-condição | Lote pronto |

### UC-06 — Receber aviso

| Campo | Descrição |
|---|---|
| Ator | Garçom |
| Requisitos | RF11 |
| Precondição | Socket autenticado; lote pronto |
| Fluxo principal | Notificações consome pedido.pronto e envia à sala do responsável. |
| Alternativas | Desconectado: consulta REST recupera estado; nenhum aviso a outro garçom. |
| Pós-condição | Tentativa de alerta direcionado quando conectado; estado recuperável por REST sem garantia de replay do aviso |

### UC-07 — Entregar e encerrar

| Campo | Descrição |
|---|---|
| Ator | Garçom / Gerente (somente encerramento) |
| Requisitos | RF12, RF15 |
| Precondição | Para entrega: lote pronto; para encerrar: comanda aberta sem rascunhos ativos, lotes ativos entregues e nenhuma publicação inicial pendente (inclusive comanda vazia) |
| Fluxo principal | Garçom registra entrega de lote pronto; para encerrar, sistema verifica lotes, rascunhos e publicação inicial pendente; garçom ou gerente autorizado encerra. |
| Alternativas | Há item não entregue: 409; gerente não registra entrega. |
| Pós-condição | Entrega: lote marcado entregue, comanda permanece aberta. Encerramento: mesa livre, comanda finalizada e histórico preservado |

### UC-08 — Adicionar nova rodada

| Campo | Descrição |
|---|---|
| Ator | Garçom |
| Requisitos | RF13 |
| Precondição | Comanda aberta própria |
| Fluxo principal | Adiciona novos produtos e confirma novo lote; itens anteriores permanecem vinculados a seus lotes. |
| Alternativas | Comanda finalizada: 409. |
| Pós-condição | Novo lote sem repetir itens antigos |

### UC-09 — Manter cardápio

| Campo | Descrição |
|---|---|
| Ator | Gerente |
| Requisitos | RF16 |
| Precondição | Autenticado |
| Fluxo principal | Lista, cria, altera preço/disponibilidade e desativa produtos. |
| Alternativas | Dados inválidos: 400; histórico não muda. |
| Pós-condição | Catálogo atualizado |

### UC-10 — Manter mesas

| Campo | Descrição |
|---|---|
| Ator | Gerente |
| Requisitos | RF17 |
| Precondição | Autenticado |
| Fluxo principal | Lista, cria, altera identificação de mesas livres e desativa mesas livres. |
| Alternativas | Renumerar/desativar mesa ocupada: 409. |
| Pós-condição | Mesas atualizadas |

### UC-11 — Consultar resumo

| Campo | Descrição |
|---|---|
| Ator | Gerente |
| Requisitos | F3, complemento |
| Precondição | Autenticado |
| Fluxo principal | Consulta comandas e totaliza abertas/finalizadas e valor das contas fechadas. |
| Alternativas | Sem registros: zero e lista vazia. |
| Pós-condição | Resumo básico, sem módulo analítico |
