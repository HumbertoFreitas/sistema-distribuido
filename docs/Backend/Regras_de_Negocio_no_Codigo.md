# Regras de negócio no código do backend

Mapa proposto para localizar implementação futura, não evidência de código existente. Ao implementar, comentar RN/RF e substituir o ponto sugerido por arquivo/função real.

| Regra | Dono | Ponto de aplicação sugerido | Teste | Estado |
|---|---|---|---|---|
| RN01 | P1 | Pedidos: abrir_comanda | CT-02 | A verificar |
| RN02 | P1 | Pedidos: confirmar_lote | CT-05 | A verificar |
| RN03 | P1/P3 | Pedidos: adicionar_item; Cardápio: ValidarProduto | CT-03 | A verificar |
| RN04 | P1 | Pedidos: índice parcial e abertura | CT-02 | A verificar |
| RN05 | P1 | Pedidos: listar_por_garcom | CT-02 | A verificar |
| RN06 | P1/P3 | Gateway: JWT; Pedidos: abrir_comanda | CT-02, CT-07 | A verificar |
| RN07 | P1/P2 | Cozinha: consumir_pedido_criado | CT-05 | A verificar |
| RN08 | P1/P2 | Cozinha: iniciar/finalizar; Pedidos: consumir_status/entregar | CT-06, CT-08 | A verificar |
| RN09 | P1 | Pedidos: adicionar_item/confirmar_lote | CT-09 | A verificar |
| RN10 | P1 | Pedidos: encerrar_comanda | CT-08, CT-09 | A verificar |

Validações adicionais: autorização no Gateway/serviços, retirada atômica em Cozinha, idempotência em consumidores, status de publicação pendente e retry periódico e valores em centavos. Referência canônica: [regras](../Requisitos/04-regras-negocio.md) e [contrato](../API/Contrato_API.md).
