# Coordenação de agentes — guia de uso

## Preparação única da equipe
1. Copiar esta documentação para a raiz do repositório, mantendo `AGENTS.md` e `docs/`. Escolher quem assume P1/P2/P3; não criar um quarto responsável fictício.
2. Revisar as questões Q1–Q5 em `../Requisitos/01-visao-negocio.md` e as ADRs propostas em `../Requisitos/09-decisoes-arquiteturais.md`. Registrar aprovação/alterações pela equipe. A revisão define uma baseline única para os agentes; ela não declara aprovação humana já realizada. Registrar ratificação única no quadro abaixo, antes da integração.
3. Estabelecer contrato REST/AMQP/Socket.IO, proto, portas, configuração e fronteiras de arquivos antes de desenvolver em paralelo. P3 coordena; P1 e P2 validam o que consomem. Usar estrutura e ownership definidos no AGENTS.md e guia Kubernetes.
4. Usar uma branch ou worktree isolada por integrante (por exemplo `feat/p1-pedidos`, `feat/p2-cozinha-notificacoes`, `feat/p3-cardapio-gateway-k8s`). Não executar múltiplos agentes no mesmo diretório de trabalho em paralelo.

## Registro de ratificação (preencher pela equipe)

| Acordo | Baseline documental | Registro de aceite/alteração |
|---|---|---|
| Q1 | Funções P1/P2/P3 | P1: Railton Araújo Mororó, confirmado pelo próprio integrante. P2: Humberto, confirmado pelo próprio integrante. P3: nome pendente |
| Q2 / ADR-006/009 | Comanda e lotes; retirada confirmada enquanto aguarda | Pendente de ratificação |
| Q3 / ADR-004/007 | Bancos lógicos separados; outbox simples e retry periódico | Pendente de ratificação |
| Q4 / ADR-003/010 | Kubernetes confirmado; Minikube e manifests locais | Detalhes a ratificar |
| Q5 / ADR-005/008 | SPA React/TS, Vite, React Router, Tailwind/shadcn Base UI, Axios, JWT, dois port-forwards | Pendente de ratificação |

Até ratificar, usar a baseline em protótipos/testes locais; não fundir contratos divergentes. Ao alterar acordo, atualizar fonte canônica, testes, diagramas e informar P1/P2/P3. Não reabrir questões já ratificadas.

## Fundação compartilhada do frontend
P2 iniciou o núcleo de Cozinha na branch `feat/p2-cozinha-notificacoes`, conforme [status](../Requisitos/13-status.md) e [instruções do serviço](../../services/cozinha/README.md). O incremento local não encerra as ratificações Q2–Q5 nem comprova integração com P1/P3.

Seguir a [organização por features](../../frontend/README.md#organização-por-features): P1 mantém `features/garcom/`, P2 `features/cozinha/`, P3 `features/auth/`, `features/gerente/`, `composition/` e `shared/`, exceto socket/alertas compartilhados de P2. Componentes, hooks, serviços, tipos e testes privados pertencem à respectiva feature. As interfaces de transporte e sessão compartilhadas conservam o contrato §7.3.

A organização interna do frontend foi adotada na [ADR-011](../Requisitos/09-decisoes-arquiteturais.md#adr-011-organização-do-frontend-por-features); isso não preenche a ratificação pendente de Q1–Q5. Features não importam detalhes privados umas das outras; `composition/` integra suas interfaces públicas. Sessão e transportes comuns permanecem em `shared`. Gerados pelo shadcn ficam em `shared/components/ui/` e componentes próprios em `shared/components/`. P3 mantém essa separação e os pontos de composição.
P3 cria a estrutura, dependências, alias, rotas, autenticação e componentes comuns; valida `npm ci`, `npm run typecheck` e `npm run build` e integra a base antes de P1/P2 criarem suas páginas. P2 acorda com P1 a assinatura do cliente socket; P3 e P1/P2 alinham DTOs compartilhados. Cada agente trabalha em sua própria branch e página. Só P3 altera o lockfile/configuração/rotas/UI comum, com acordo dos demais quando afetados. Não criar três projetos Vite ou frameworks de UI concorrentes.

## Como iniciar uma sessão
Abra o repositório no agente. Forneça `AGENTS.md` como instrução do projeto (se a ferramenta não o carregar automaticamente, mencione-o no prompt). Use o arquivo `P1-pedidos.md`, `P2-cozinha-notificacoes.md` ou `P3-cardapio-gateway-kubernetes.md` para definir o papel. Envie uma tarefa concreta por vez; os perfis não ordenam implementar tudo em uma única interação. Não pressupor suporte idêntico a arquivos de instruções em todas as ferramentas.

Modelo de solicitação:

> Assuma o papel P1/P2/P3. Leia AGENTS.md e o perfil correspondente. Tarefa: [funcionalidade]. Antes de editar, confira o estado do repositório, os RF/RN/CT e o contrato. Implemente apenas o necessário para esta tarefa, sem alterar contratos ou arquivos de outro domínio sem acordo. Execute testes e informe evidências e bloqueios reais.

## Acordos de integração (sem cronograma)
| Interface | Responsáveis | Conferência obrigatória |
|---|---|---|
| gRPC | P3 servidor, P1 cliente | proto único, porta 50051, preço em centavos, disponibilidade e mapeamento de erros |
| RabbitMQ | P2 topologia; P1 e P2 produtores/consumidores | exchange, filas, bindings, payload, ACK, duplicatas, versões e falhas |
| REST interno da retirada | P1 cliente, P2 servidor | autorização interna, atomicidade com início do preparo, snapshot/versão |
| Gateway REST | P3 e donos | rotas, JWT/perfis, códigos de erro, identidade e ausência de exposição de rota interna |
| Socket.IO | P2 servidor, P1 tela garçom, P3 autenticação | token, sala por sub, origem, payload, reconexão |
| Kubernetes | P3 coordena, todos entregam manifests próprios | DNS, portas, nomes/chaves de Secret e ConfigMap, imagens, probes e configuração de banco/broker |
| Frontend | P3 estrutura comum, P1/P2 telas, P2 socket | base React/TS inicializada e lockfile integrado, componentes e tema comuns, `useAuth`, Axios e cliente de alerta §7.3, rotas e build SPA |

Não fundir branches com conflitos contratuais não resolvidos. Se algum serviço ainda não existir, testar o contrato localmente com fixture controlada; deixar integração real pendente. Não criar um serviço falso permanente para contornar bloqueio.

## Aceite integrado e registro
Executar os CT-01–15 de `../Requisitos/10-testes.md` conforme aplicabilidade, incluindo CT-13 (cluster) e CT-15 (protocolos). P3 coordena a execução integrada, mas cada responsável corrige seu domínio e fornece evidência. Registrar em `../Requisitos/13-status.md` ou na seção de registro de testes somente resultados comprovados: commit/ambiente, comando, resultado e limitação. O núcleo inicial de Cozinha tem testes locais registrados; os CTs integrados permanecem pendentes.

## Entrega de cada tarefa pelo agente
- Implementado: comportamento e RF/RN/CT.
- Arquivos: alterações e por quê.
- Testes: comandos, saídas resumidas, falhas e o que não foi executado.
- Integração: contratos preservados, dependências ainda pendentes e decisões a alinhar.
- Revisão humana: itens que exigem aprovação. A equipe decide commits, merges e demonstração.
