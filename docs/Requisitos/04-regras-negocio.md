# Regras de Negócio

## 1. Catálogo (F4, RN01–RN10)

| Regra | Enunciado | Responsável | Aplicação proposta | Teste |
|---|---|---|---|---|
| RN01 | Todo pedido pertence a uma mesa. | P1 | FK mesa_id e validação de mesa ativa | CT-02 |
| RN02 | Todo pedido possui pelo menos um item antes de confirmar. | P1 | Lote com ao menos um item novo ativo; confirmar vazio é conflito | CT-05 |
| RN03 | Cada item indica produto e quantidade. | P1/P3 | Quantidade inteira positiva; gRPC valida disponibilidade, grava preço em centavos | CT-03 |
| RN04 | Uma mesa pode ter várias comandas ao longo do tempo, somente uma aberta. | P1 | Índice único parcial de mesa_id para comandas abertas | CT-02 |
| RN05 | Garçom pode ser responsável por várias mesas. | P1 | Nenhuma unicidade em garcom_id; filtro por responsável | CT-02 |
| RN06 | Cada pedido aberto possui garçom responsável. | P1/P3 | garcom_id obrigatório, obtido do sub do JWT | CT-02, CT-07 |
| RN07 | Cozinha só vê pedido confirmado. | P1/P2 | Criar fila exclusivamente a partir de pedido.criado | CT-05 |
| RN08 | Estados do pedido: criado, aguardando preparação, em preparação, pronto, entregue, finalizado. | P1/P2 | Máquina de estados por lote e comanda agregada; ver seção 2 | CT-06, CT-08 |
| RN09 | Garçom pode adicionar itens enquanto pedido não finalizado. | P1 | Novos itens em rascunho; novo lote sem reenviar os anteriores | CT-09 |
| RN10 | Encerrar somente após entrega dos itens enviados. | P1 | Todos lotes ativos entregues; nenhum rascunho ativo; total calculado sem cancelados | CT-08, CT-09 |

## 2. Transições de estado

![Máquina de estados da comanda e dos lotes](diagrams/estados.png)
[fonte](diagrams/estados.dot)

- Comanda criada: não há itens enviados ativos; pode conter rascunhos.
- Lote: aguardando_preparacao → em_preparacao → pronto → entregue (última transição em Pedidos). Retirada de item confirmado só é admitida quando aguardando; lote totalmente retirado vira cancelado, estado técnico não listado na RN08. Rascunho removido é marcado como removido, para preservar idempotência da retirada; não é contado nem enviado.
- Comanda finalizada não recebe novos itens. A comanda mostra estado agregado: finalizado se fechada; caso contrário, em_preparacao se há lote nesse estado, senão aguardando_preparacao se há lote aguardando, senão pronto se há lote pronto, senão criado se há rascunho ou nenhum lote ativo, senão entregue se todos os lotes ativos foram entregues. A UI lista estados individuais para não esconder lotes prontos. Estado técnico de publicação pendente é exibido como “envio pendente”, não como recebido pela cozinha.
- Nova rodada: criar itens em rascunho mesmo quando há lote anterior pronto/entregue, confirmar apenas itens sem lote. A máquina do lote anterior não retorna ao estado inicial.
- Fechamento é transacional, verifica ausência de rascunhos, de lotes não entregues e de publicação pendente. Comanda sem itens ativos pode ser encerrada com total zero, liberando a mesa; não é contabilizada como venda com valor.

## 3. Matriz de permissões

| Operação | Garçom | Cozinha | Gerente |
|---|:---:|:---:|:---:|
| Login | ✓ | ✓ | ✓ |
| Consultar mesas e catálogo disponível | ✓ | — | ✓ |
| Abrir, alterar, confirmar e entregar própria comanda | ✓ | — | — |
| Consultar comanda | Própria | — | Todas |
| Encerrar comanda (RN10) | Própria | — | Todas |
| Consultar fila e alterar preparo | — | ✓ | — |
| Receber aviso próprio | ✓ | — | — |
| Manter mesas e produtos | — | — | ✓ |
| Resumo operacional | — | — | ✓ |

## 4. Validações adicionais propostas

- Login com hash de senha; não retornar senha/hash; JWT expira. Rota autenticada exige perfil e, em Pedidos, propriedade da comanda. Sala Socket.IO definida pelo `sub` verificado no servidor.
- Preços e totais inteiros em centavos de 0 a 9007199254740991; quantidade e número de mesa inteiros de 1 a 2147483647 (limites do contrato); total = soma(precoUnitarioCentavos × quantidade) dos itens não removidos. Mudança posterior no catálogo não altera preço registrado.
- Exclusão de mesa/produto é desativação, para preservar referência histórica; não desativar nem renumerar mesa ocupada (preserva identificação durante o preparo). Registrar o número da mesa na abertura da comanda; renumerações futuras de mesas livres não alteram comandas históricas. Catálogo indisponível é recusado por gRPC.
- RF06: rascunho removido localmente; lote aguardando permite retirada por chamada REST interna à Cozinha, que checa estado atomicamente. Se preparo já começou ou lote ainda não recebido, negar (409). Pedidos aplica o snapshot retornado; novas mensagens de estado levam o snapshot/versionamento dos itens ativos para reconciliação. Se houver falha, repetir a mesma retirada ou consultar estado; não presumir sucesso. O fechamento exige todos os lotes ativos entregues e nenhuma publicação inicial pendente. Ver Q2 e seção 7 do contrato.
- Confirmação, retirada, início, conclusão, entrega e fechamento são idempotentes conforme seção 7 do contrato; consumidores ignoram duplicatas e não regridem estados. Evento não substitui validação de negócio.
