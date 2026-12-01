# Modelo Entidade-Relacionamento — Restaurante

![MER](../Requisitos/diagrams/mer.png)

A definição canônica de atributos, restrições e propriedade consta de [Modelo de Dados](../Requisitos/06-modelo-dados.md). O diagrama é lógico, não esquema SQL verificado.

## Relacionamentos principais

Mesa (1) → Pedido (0..N), no máximo um aberto; número da mesa preservado como snapshot na comanda; Pedido (1) → ItemPedido (0..N); Pedido (1) → Lote (0..N); Lote (0..1 por item) → ItemPedido (1..N históricos, inclusive retirados). Produto e Funcionário são referências externas a Pedidos, sem FK cruzada; snapshot de produto preserva nome e preço. LotePreparo e ItemPreparo armazenam projeções próprias da Cozinha. EventoPendente pertence ao banco de cada produtor, com payload, ID estável, referência local do lote e marca de publicação.

## Integridade

FKs locais, índice único parcial para mesa aberta, transações de confirmação/encerramento, preço em centavos, quantidade positiva, estado/versionamento em Cozinha. PostgreSQL único com bancos lógicos separados; não fazer joins entre microsserviços. Notificações não possui banco próprio; credenciais de demonstração em configuração privada do Gateway.
