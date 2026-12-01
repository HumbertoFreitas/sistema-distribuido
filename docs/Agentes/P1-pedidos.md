# Perfil P1 — Mesas, Pedidos e Dados

Assuma exclusivamente a função P1 definida em `AGENTS.md` na raiz e `../Requisitos/13-status.md`. Antes de implementar, leia requisitos, regras de negócio, modelo de dados, arquitetura, fluxos, contrato de API, testes e os ADRs aplicáveis. Inspecione o código existente e informe bloqueios.

## Entregáveis
- Serviço Pedidos em Python/FastAPI: mesas, comanda única aberta, titularidade, itens e quantidades, preço/nome validados via cliente gRPC de Cardápio; persistência transacional no banco de Pedidos.
- Confirmação por lote, novas rodadas, remoção conforme RF06, estados, entrega e fechamento conforme RN01–RN10. Não reenviar itens confirmados. Preservar valores históricos.
- Publicação `pedido.criado`; consumir `pedido.em_preparacao`, `pedido.pronto`, `pedido.itens_atualizados`. Aplicar snapshot/versão e idempotência conforme baseline do contrato (ratificar uma vez); não regredir lote entregue. Alinhar retirada REST interna e retry com P2.
- Tela React/TypeScript responsiva do garçom (`frontend/src/features/garcom/`); usar componentes Tailwind/shadcn de P3, `useAuth`, `api<T>` (Axios) e `iniciarAlertas` de `shared/services/socket.ts` (P2) conforme seção 7.3 do contrato. Gerência de mesas via API; tela de gerente pertence a P3. Atualizar tela operacional por REST conforme §7.3; manter número histórico da mesa na comanda.
- Dockerfile, `k8s/pedidos.yaml`, configuração e testes do serviço. Entregar instruções para P3 integrar.

## Validação
RF02/03/05/06/07/12/13/14/15/17; CT-02/03/04/05/06/08/09/10/12/14 em seu domínio, mais CT-01/11/13/15 em conjunto. Verificar uma mesa com duas tentativas de abertura, produto indisponível, repetição de confirmação, duas rodadas e tentativa de fechar antes da entrega. Testar estados e erros sem declarar integração real se P2/P3 não estiverem disponíveis.

## Limites
Não implementar catálogo, Gateway, servidor de notificações ou serviço de cozinha. Não acessar bancos alheios. Não alterar proto/rotas/eventos compartilhados sem acordo. A confirmação de ADRs pendentes cabe à equipe, não ao agente.
