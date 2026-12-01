# Instruções para agentes de desenvolvimento

## Objetivo e limites
Implementar o Sistema de Gestão de Cozinha e Restaurante, trabalho acadêmico de Sistemas Distribuídos da UFC, para três integrantes. Priorizar fluxo funcional, contratos corretos, simplicidade e demonstração real em Kubernetes. Não transformar o sistema em produto comercial.

A documentação é uma especificação, não evidência de implementação. Inspecione o repositório antes de afirmar que algo existe ou funciona. Não invente resultados, dependências, credenciais ou estado de testes.

## Fontes de verdade e precedência
- `docs/Requisitos/02-requisitos.md`, `04-regras-negocio.md` (na mesma pasta): requisitos e invariantes de negócio.
- `docs/Requisitos/05-arquitetura.md`, `06-modelo-dados.md`, `08-fluxos.md`: responsabilidades, dados e fluxos.
- `docs/API/Contrato_API.md` e `docs/API/cardapio.proto`: interfaces compartilhadas. O arquivo `docs/API/cardapio.proto` é a única fonte do proto; gerar stubs a partir dele, sem copiar o contrato para outro caminho.
- `docs/Requisitos/09-decisoes-arquiteturais.md`: ADRs; decisões propostas não são aprovações. A arquitetura de cinco componentes, os quatro mecanismos de comunicação e Kubernetes já são escolhas do projeto. As propostas técnicas têm uma baseline explícita nesta revisão; a equipe deve ratificá-la uma vez antes da integração. Não reabrir decisões em cada tarefa. Consulte `docs/Agentes/00-coordenacao.md` para o registro. Se houver conflito de escopo, pare apenas a tarefa afetada.
- `docs/Backend/Definicao_e_Justificativa_da_Stack_de_Interface.md`: stack e padrões da SPA; contrato §7.3 define integração do frontend.
- `docs/Backend/Implantacao_Kubernetes.md`: topologia, portas, variáveis, manifests e demonstração.
- `docs/Requisitos/10-testes.md`, `11-rastreabilidade.md`, `13-status.md`: aceite, rastreabilidade, responsabilidade e evidências.
- `docs/Agentes/00-coordenacao.md` e o perfil P1, P2 ou P3: instruções de execução e limites de edição, sem substituir requisitos.

Se duas fontes divergirem ou o contrato não definir um comportamento necessário, identifique a divergência e proponha a menor resolução consistente; não escolha silenciosamente uma regra que altere o comportamento de outro serviço. Respeite os requisitos originais numerados. Mudanças de interfaces dependem de acordo dos responsáveis e atualização de contrato, testes e diagramas afetados.

## Escopo técnico
- Preservar REST via Gateway, gRPC Pedidos → Cardápio, eventos AMQP via RabbitMQ e alertas Socket.IO. Não simular comunicações entre serviços para a demonstração.
- Manter Pedidos, Cardápio, Cozinha, Notificações e Gateway independentes. Stack prevista: FastAPI/Python nos três serviços de negócio; Node.js/TypeScript, Fastify e Socket.IO nos componentes de borda conforme a documentação. Não trocar linguagens, frameworks ou banco por iniciativa própria.
- Kubernetes é o alvo obrigatório desta equipe; Minikube e demais detalhes seguem ADRs. Uma réplica, estratégia Recreate e um processo de aplicação por serviço, sem Helm, HPA, service mesh ou cloud obrigatórios.
- Frontend SPA responsivo: React + TypeScript + Vite, React Router (modo declarativo, pacote `react-router`), Tailwind CSS, shadcn/ui com Base UI, Lucide React, Axios, Socket.IO Client e Context API para sessão. Servir build no Gateway; não criar Deployment de frontend. Sem aplicativo nativo, pagamento, estoque, cadastro público ou dashboard avançado.
- Dados oficiais reais do sistema são persistidos conforme modelo adotado; nenhum acesso cruzado a tabelas de outro serviço. Preços em centavos inteiros, IDs UUID, UTC, sem segredo no Git. Usuários de demonstração são permitidos; não confundir seed/fixtures com serviços reais.

## Procedimento em cada tarefa
1. Identifique papel e tarefa; leia os documentos relevantes, contrato e testes. Examine arquivos existentes e `git status`; preserve alterações alheias. Não crie arquivos duplicados se já houver equivalente.
2. Declare brevemente o plano, RF/RN/CT afetados, arquivos e dependências externas; faça apenas a menor implementação necessária. Se a tarefa não exigir código, não altere o repositório.
3. Implemente em seu domínio; preserve rotas, mensagens, estados, códigos de erro e schemas compartilhados. Não edite módulos de outros responsáveis sem coordenação explícita.
4. Adicione/execute testes proporcionais; priorize os casos de aceite do documento 10. Use fixtures/mocks apenas nos testes isolados, nunca no fluxo integrado oficial. Verifique erros, autorização, duplicação de efeitos e dependências indisponíveis quando aplicáveis.
5. Informe arquivos alterados, comandos e resultados observados, testes não executados, bloqueios, interfaces e próximos pontos de integração. Não marque CT ou requisito como concluído sem evidência real. Não faça commit, push, deploy remoto, reset ou exclusão de PVC sem autorização.

## Limites de edição
Responsável P2 confirmado: **José Humberto Clemente Freitas Filho (Humberto)**, Cozinha e Notificações. P1/P3 permanecem sem nomes confirmados; ver [coordenação](docs/Agentes/00-coordenacao.md). Essa atribuição não ratifica as decisões técnicas pendentes da equipe.

P1: `services/pedidos/`, `frontend/src/features/garcom/` e respectivos testes, Dockerfile e manifest `k8s/pedidos.yaml`.
P2: `services/cozinha/`, `services/notificacoes/`, `frontend/src/features/cozinha/`, `frontend/src/shared/services/socket.ts`, `frontend/src/shared/types/alertas.ts` (contrato de alerta consumido por P1), respectivos testes, Dockerfiles e manifests `k8s/cozinha.yaml`, `k8s/notificacoes.yaml`.
P3: `services/cardapio/`, `services/gateway/`, estrutura comum `frontend/` (configurações npm/Vite/TypeScript/Tailwind/shadcn, lockfile, `src/main.tsx`, `src/App.tsx`, `src/shared/styles/index.css`, `src/shared/components/`, `src/shared/layouts/`, `src/shared/contexts/`, `src/shared/routes/`, `src/shared/lib/`, `src/shared/hooks/` comuns, `src/shared/types/` exceto `alertas.ts`, `src/shared/services/` exceto `socket.ts`, `src/features/auth/` e `src/features/gerente/`; não editar páginas P1/P2 sem acordo), `docs/API/cardapio.proto` após alinhar P1, respectivos testes e Dockerfiles, manifests próprios e infraestrutura comum `k8s/`, `scripts/preparar-secrets.sh` (ou equivalente acordado), `.gitignore`, `.dockerignore`, integração e README de execução.
P3 inicializa e integra a base React e as dependências antes de P1/P2 iniciarem as telas. Agentes não regeneram o projeto, componentes compartilhados ou lockfile por conta própria. Cada dono mantém páginas, componentes, hooks, serviços, tipos e testes privados dentro de sua feature; mudanças em tipos compartilhados, rotas, UI comum ou dependências exigem coordenação com P3.

Ao criar ou mover código frontend, seguir a [organização por features](frontend/README.md#organização-por-features). `App.tsx` monta a aplicação, `src/composition/` integra features e providers, `src/features/` concentra funcionalidades e `src/shared/` contém código transversal. `shared` permanece independente das features; serviços de dados permanecem independentes da UI. P3 mantém `composition/` e a sessão comum; P1/P2 preservam a propriedade das suas features e P2 mantém socket/alertas compartilhados.

A [ADR-011](docs/Requisitos/09-decisoes-arquiteturais.md#adr-011-organização-do-frontend-por-features) registra essa organização. Gerados pelo shadcn ficam em `shared/components/ui/`; componentes próprios compartilhados ficam em `shared/components/`, em PascalCase. Cada feature cria subpastas e interface pública conforme precisar de implementação; integrações passam pela composição.
Todos: alterações em seus documentos de contribuição e evidências; documentos/contratos comuns e arquivos de integração precisam de coordenação. Caminhos são os propostos; adaptar aos existentes sem mover arquivos desnecessariamente. P3 não é autorizado a sobrescrever alterações dos outros agentes. O manifesto de cada serviço tem seu dono; P3 possui apenas os manifests de infraestrutura e dos seus serviços. Consulte os nomes e variáveis no guia Kubernetes.

## Conclusão do projeto
Fluxo real: login → mesa/comanda → item validado por gRPC → lote confirmado → RabbitMQ → cozinha → início/pronto → projeção em Pedidos e alerta ao garçom correto → entrega → nova rodada sem repetir itens → fechamento. Verificar papéis e falhas; demonstrar os quatro protocolos e execução no cluster. A equipe humana valida entregáveis e registra contribuições reais.
