# Modelo de Dados

## Entidades e propriedade

![MER lógico](diagrams/mer.png)
[fonte Graphviz](diagrams/mer.dot)

| Serviço / banco | Entidade | Campos essenciais | Restrições |
|---|---|---|---|
| Pedidos | mesa | id UUID PK, numero, ativa | numero único; desativação só se livre |
| Pedidos | pedido | id UUID PK, mesa_id FK, mesa_numero (snapshot), garcom_id, criado_em, finalizado_em nullable | índice único parcial em mesa_id onde finalizado_em IS NULL; garcom_id obrigatório; mesa_numero imutável |
| Pedidos | item_pedido | id UUID PK, pedido_id FK, lote_id nullable FK, produto_id, nome_produto, quantidade, preco_unitario_centavos, removido | quantidade > 0; preço ≥ 0; lote pertence à mesma comanda; produto_id externo (sem FK cruzada) |
| Pedidos | lote | id UUID PK, pedido_id FK, status, versao_cozinha (inicial 0), criado_em | status conforme estados técnicos de lote abaixo; id gerado uma vez pelo cliente para confirmação/retry; versão monotônica |
| Pedidos | evento_pendente | event_id UUID PK, lote_id UUID, tipo, payload JSONB, publicado_em nullable, criado_em | mesma transação que mudança; reenvio preserva event_id |
| Cardápio | produto | id UUID PK, nome, preco_centavos, disponivel, ativo | preço ≥ 0; remoção lógica; nome não vazio |
| Cozinha | lote_preparo | id UUID PK (= lote.id externo), pedido_id, mesa_numero, garcom_id, status, versao, criado_em | um registro por lote; status aguardando_preparacao/em_preparacao/pronto/cancelado; versão aumenta a cada mutação |
| Cozinha | item_preparo | id UUID PK (= item_pedido.id externo), lote_id FK, nome_produto, quantidade, removido | snapshot do item confirmado; atualização atômica com lote |
| Cozinha | evento_pendente | event_id UUID PK, lote_id UUID, tipo, payload JSONB, publicado_em nullable, criado_em | estado e publicação pendente na mesma transação |
| Gateway (config privada) | funcionario | id, login, senha_hash (bcrypt), perfil | login único, perfil garcom/cozinha/gerente; seed de demonstração sem senha em Git |

Notificações guarda somente conexões/salas em memória. O estado de pronto pode ser consultado em Pedidos após reconexão; não há caixa de mensagens durável. Não criar FK entre bancos. Se o frontend exibir dados do gerente, derive métricas simples das comandas do serviço Pedidos (abertas/finalizadas e valores fechados).

## Relacionamentos

- Mesa 1:0..N Pedido; máximo um Pedido aberto por mesa.
- Funcionário garçom 1:0..N Pedido (referência externa autenticada).
- Pedido 1:0..N ItemPedido e 1:0..N Lote (uma comanda recém-aberta pode não ter nenhum); cada Lote possui 1..N ItemPedido históricos, mesmo se todos forem removidos; cada item pertence a 0..1 Lote (rascunho sem lote).
- Produto 1:0..N ItemPedido por referência externa, snapshot de preço/nome preservado.
- LotePreparo 1:1..N ItemPreparo (incluindo retirados); seus IDs correspondem aos de Pedidos; não compartilhamento de tabelas.

## Domínios

IDs UUID em texto nos contratos, timestamps ISO 8601 UTC, número de mesa e quantidade inteiros de 1 a 2147483647; versão de preparo de 0 a 2147483647; preços e totais em centavos BRL de 0 a 9007199254740991 (BIGINT e validação do limite do contrato antes de gravar). Estados do lote em Pedidos: `aguardando_preparacao`, `em_preparacao`, `pronto`, `entregue`, `cancelado`; estado agregado da comanda calculado conforme RN08, não armazenado como estado de preparo. Retirada é lógica também nos rascunhos. `mesa.numero` não muda enquanto ocupada na baseline (evita divergência de snapshots); `publicado_em` nulo sinaliza evento pendente e não substitui estado de preparo. O índice parcial e as transações de abertura/fechamento evitam dupla comanda; estado da cozinha e retirada de item usam atualização condicional ou lock da linha do lote. Não usar float para preços.

## Diagrama de classes (complemento da modelagem F4)

![Classes de domínio](diagrams/classes.png)
[fonte](diagrams/classes.dot)

Modelo conceitual; não implica que classes residam no mesmo processo nem que relações externas sejam FKs.
