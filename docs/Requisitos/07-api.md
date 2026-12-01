# API

O [Contrato de API](../API/Contrato_API.md) é a referência única de integração; evita duplicação de payloads. Baseline proposta; Swagger/OpenAPI ainda não conferido. Proto canônico: [cardapio.proto](../API/cardapio.proto). Os tipos, retornos, recuperação AMQP e módulos compartilhados de frontend estão na seção 7 do contrato.

| Área | Interface | Dono |
|---|---|---|
| Auth | `/api/auth/login`, `/api/auth/me` | P3 |
| Mesas e pedidos | `/api/mesas`, `/api/pedidos` | P1 |
| Cardápio | `/api/produtos`, `Cardapio.ValidarProduto` | P3 |
| Cozinha | `/api/cozinha/lotes`, retirada interna | P2 |
| Mensageria | exchange `restaurante.eventos`, quatro routing keys | P1/P2 |
| Notificações | evento Socket.IO `pedido.pronto` | P2 |

JSON camelCase; datas UTC; erros padronizados; JWT Bearer. Swagger dos serviços FastAPI é ferramenta de verificação, não evidência de que as rotas propostas já existem. Atualizar contrato e rastreabilidade quando implementação divergir.
