# Feature Garçom (`features/garcom/`)

Interface operacional do garçom (P1) em React/TypeScript integrada ao Gateway via `api<T>` e alertas em tempo real via `iniciarAlertas`.

## Interface pública (`index.ts`)
- `PainelGarcom`: componente principal de atendimento (mesas, abertura de comanda, rascunhos, envio por lote idempotente, entrega e encerramento).
- `criarServicoGarcom(requisitar)`: fábrica de acesso REST (`/api/mesas`, `/api/produtos`, `/api/pedidos`, `/itens`, `/lotes`, `/entregar`, `/encerrar`).

## Comportamento operacional (§7.3)
- Polling de 3 s enquanto a aba está visível com `AbortController`, bloqueio de sobreposição e descarte de respostas antigas.
- Idempotência na confirmação de lote: persiste `loteId` em `sessionStorage` por `(usuarioId, pedidoId)` até conciliação (`envioPendente: false`) ou rejeição definitiva (400/409).
- Alertas `pedido.pronto` deduplicados por `eventId` que acionam atualização REST sem alterar estado localmente por suposição.
