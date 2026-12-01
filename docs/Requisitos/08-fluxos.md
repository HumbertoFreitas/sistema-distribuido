# Fluxos

## Login

```mermaid
sequenceDiagram
 actor U as Funcionário
 participant G as Gateway
 U->>G: POST /api/auth/login
 G->>G: Valida credencial e perfil
 G-->>U: JWT + perfil
 U->>G: Requisição Bearer
 G-->>U: Resposta autorizada ou 401/403
```

## Adicionar e confirmar itens

```mermaid
sequenceDiagram
 actor G as Garçom
 participant A as Gateway
 participant P as Pedidos
 participant C as Cardápio
 participant B as RabbitMQ
 participant K as Cozinha
 G->>A: Abrir comanda e adicionar produto
 A->>P: REST + JWT
 P->>C: gRPC ValidarProduto
 C-->>P: nome, preço, disponível
 P-->>G: Via Gateway: item gravado
 G->>A: Confirmar itens novos (loteId estável)
 A->>P: POST lote
 P->>P: Transação lote + evento pendente
 P->>B: pedido.criado
 B-->>P: Confirmação do broker (não prova consumo)
 P-->>G: Via Gateway: lote confirmado
 B->>K: Entrega AMQP (independente da resposta HTTP)
 K->>K: Persistir lote e itens; deduplicar loteId
 K-->>B: ACK
```

## Preparo, alerta e entrega

```mermaid
sequenceDiagram
 actor C as Cozinha (usuário)
 participant K as Serviço Cozinha
 participant B as RabbitMQ
 participant P as Pedidos
 participant N as Notificações
 actor G as Garçom
 C->>K: Via Gateway REST: iniciar lote
 K->>B: pedido.em_preparacao
 B->>P: Atualizar estado/versão
 C->>K: Via Gateway REST: finalizar
 K->>B: pedido.pronto
 par Atualização de estado
 B->>P: Atualizar lote pronto
 and Aviso em tempo real
 B->>N: evento pronto
 N-->>G: Socket.IO (sala do garçom)
 end
 G->>P: Via Gateway: consultar/entregar lote
 G->>P: Encerrar quando todos entregues
```

Os dois consumidores de `pedido.pronto` são independentes: o alerta pode chegar antes da projeção de Pedidos. A UI recarrega, consulta REST a cada 3 s enquanto visível e permite atualização manual; não presume entrega automaticamente.

## Retirada e novas rodadas

Rascunho: Pedidos remove diretamente. Lote aguardando: Pedidos solicita retirada a Cozinha por REST interno; Cozinha serializa retirada/início, atualiza versão, publica `pedido.itens_atualizados` e retorna snapshot. Pedidos aplica versão recebida; se a operação estiver em preparo, rejeita. Se mensagem ou resposta falhar, consultar/repetir a mesma retirada de modo idempotente; aplicar snapshots pela versão, nunca presumir sucesso. Novas rodadas criam lote distinto com itens novos, sem reenviar anteriores; encerramento bloqueado até todos os ativos entregues.

## Falha de comunicação

- gRPC indisponível: não inserir item com preço não validado; informar erro recuperável.
- Broker indisponível: manter evento pendente persistido, mostrar falha de envio; repetir com mesmo loteId/eventId ou retomar ao iniciar serviço e por retry periódico. Não confundir commit local, confirmação de publicação pelo broker, consumo pela Cozinha e entrega à mesa. A confirmação do broker não prova consumo.
- Evento duplicado: Cozinha não cria segunda fila; Pedidos não regride versão/estado entregue; Notificações envia eventId e UI deduplica na sessão.
- Socket desconectado: estado consultável em REST; reconexão autentica e atualiza as comandas. Não garantir alertas offline.

## Diagrama de atividades (complemento da modelagem F4)

![Realização e preparação do pedido](diagrams/atividade.png)
[fonte](diagrams/atividade.dot)

O fluxo termina na entrega de um lote, conforme a atividade de modelagem; novas rodadas e encerramento são tratados nos fluxos textuais anteriores.
