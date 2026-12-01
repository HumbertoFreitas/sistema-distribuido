# Rastreabilidade

Situação inicial: Pendente de verificação para todos. Matriz liga F4 ao contrato proposto.

## Requisitos funcionais

| RF | Caso de uso | Regras | Responsável | Interface | Teste |
|---|---|---|---|---|---|
| RF01 | UC-01 | RNF04 | P3 | `POST /api/auth/login` | CT-01 |
| RF02 | UC-02 | RN01, RN04 | P1 | `GET /api/mesas` | CT-02 |
| RF03 | UC-02 | RN01, RN04, RN06 | P1 | `POST /api/pedidos` | CT-02 |
| RF04 | UC-03 | RN03 | P3 | `GET /api/produtos` | CT-03 |
| RF05 | UC-03 | RN03, RN09 | P1 | `POST /api/pedidos/{id}/itens` | CT-03 |
| RF06 | UC-03 | RN07, RN08 | P1 + P2 | `DELETE /api/pedidos/{id}/itens/{itemId}`, `DELETE /interno/lotes/{id}/itens/{itemId}` | CT-04 |
| RF07 | UC-04 | RN02, RN07 | P1 + P2 | `POST /api/pedidos/{id}/lotes` | CT-05 |
| RF08 | UC-05 | RN07 | P2 | `GET /api/cozinha/lotes` | CT-05 |
| RF09 | UC-05 | RN08 | P2 | `POST /api/cozinha/lotes/{id}/iniciar` | CT-06 |
| RF10 | UC-05 | RN08 | P2 | `POST /api/cozinha/lotes/{id}/finalizar` | CT-06 |
| RF11 | UC-06 | RN06, RN08 | P2 | `Socket.IO: pedido.pronto` | CT-07 |
| RF12 | UC-07 | RN08, RN10 | P1 | `POST /api/pedidos/{id}/lotes/{loteId}/entregar` | CT-08 |
| RF13 | UC-08 | RN09 | P1 | `POST /api/pedidos/{id}/itens`, `POST /api/pedidos/{id}/lotes` | CT-09 |
| RF14 | UC-02 | RN01, RN06 | P1 | `GET /api/pedidos/{id}` | CT-02 |
| RF15 | UC-07 | RN10 | P1 (API), P3 (gerente) | `POST /api/pedidos/{id}/encerrar` | CT-08 |
| RF16 | UC-09 | RN03 | P3 | `POST/PATCH/DELETE /api/produtos` | CT-10 |
| RF17 | UC-10 | RN01, RN04 | P1 (API), P3 (gerente) | `POST/PATCH/DELETE /api/mesas` | CT-10 |

## Requisitos não funcionais e da disciplina

| ID | Componente/evidência | Caso de teste | Responsável |
|---|---|---|---|
| RNF01 | REST e tempos medidos | CT-12 | Todos |
| RNF02 | Interface React responsiva; navegação, teclado e build | CT-11 | P1/P2/P3 |
| RNF03 | Pods, readiness e persistência | CT-13 | P3 e donos |
| RNF04 | JWT, RBAC, posse, socket | CT-01, CT-07 | Todos |
| SD01 | Cinco processos independentes, diagrama e pods | CT-13 | Todos |
| SD02 | REST, gRPC, AMQP e WebSocket | CT-15 | Todos |
| SD03 | Kubernetes efetivamente utilizado | CT-13 | P3 |
| SD04 | Fluxo integrado e falhas | CT-05–09, CT-11, CT-14/15 | Todos |
| SD05 | GitHub, documento, responsabilidades e defesa | Checklist de entrega em 13-status | Todos |

## Casos de uso

| UC | Requisitos |
|---|---|
| UC-01 Autenticar funcionário | RF01 |
| UC-02 Abrir e consultar comanda | RF02, RF03, RF14 |
| UC-03 Gerenciar itens | RF04, RF05, RF06 |
| UC-04 Confirmar lote para cozinha | RF07 |
| UC-05 Preparar lote | RF08, RF09, RF10 |
| UC-06 Receber aviso | RF11 |
| UC-07 Entregar e encerrar | RF12, RF15 |
| UC-08 Adicionar nova rodada | RF13 |
| UC-09 Manter cardápio | RF16 |
| UC-10 Manter mesas | RF17 |
| UC-11 Consultar resumo | F3, complemento |
