# Decisões Arquiteturais

Cada ADR registra contexto, decisão, alternativas e consequências. Decisões propostas constituem a baseline técnica recomendada aos agentes; ratificar uma vez antes da integração, não a cada tarefa. Não equivalem a implementação concluída.

| ADR | Título | Status |
|---|---|---|
| ADR-001 | Microsserviços por domínio | Definida nos documentos |
| ADR-002 | Quatro mecanismos de comunicação | Definida nos documentos |
| ADR-003 | Kubernetes local | Escolhida pela equipe; detalhes propostos |
| ADR-004 | PostgreSQL único com bancos separados | Proposta |
| ADR-005 | Frontend web responsivo | Proposta |
| ADR-006 | Comanda e lotes | Proposta |
| ADR-007 | Consistência e publicação de eventos | Proposta |
| ADR-008 | JWT e perfis simples | Proposta |
| ADR-009 | Retirada antes do preparo | Proposta para cobrir F4 |
| ADR-010 | Implantação local sem observabilidade avançada | Proposta |

## ADR-001: Microsserviços por domínio

**Status:** Definida nos documentos.

**Contexto:** Enunciado exige serviços independentes; diagrama F2 define cinco.

**Decisão:** Manter Gateway, Pedidos, Cardápio, Cozinha e Notificações separados.

**Alternativas:** Monolito; juntar todos os serviços.

**Consequências:** Cada processo implantado de forma independente; contratos devem ser acordados.

## ADR-002: Quatro mecanismos de comunicação

**Status:** Definida nos documentos.

**Contexto:** F1 exige pelo menos três; F2 define quatro.

**Decisão:** REST para clientes/roteamento; gRPC para validar preço; AMQP para fluxo; Socket.IO WebSocket para avisos.

**Alternativas:** Somente REST; RMI; sockets TCP brutos.

**Consequências:** Demonstração precisa exercitar todos; integração real de três tecnologias exigidas independe de interpretação de Socket.IO como sockets.

## ADR-003: Kubernetes local

**Status:** Escolhida pela equipe; detalhes propostos.

**Contexto:** F1 oferece bônus quando efetivamente implantado; equipe escolheu Kubernetes.

**Decisão:** Usar Kubernetes local, Deployments, Services, PVCs, Secrets e ConfigMap. Minikube proposto.

**Alternativas:** Docker Compose; cluster gerenciado.

**Consequências:** Mais configuração; verificar pods e demonstração no cluster.

## ADR-004: PostgreSQL único com bancos separados

**Status:** Proposta.

**Contexto:** F2 explicita persistência de pedidos; catálogo e fila precisam manter estado.

**Decisão:** Uma instância com bancos lógicos e usuários separados por domínio.

**Alternativas:** Um banco compartilhado por todos; uma instância por serviço; memória para fila.

**Consequências:** Menor infraestrutura sem acesso cruzado; não simula alta disponibilidade.

## ADR-005: Frontend web responsivo

**Status:** Proposta.

**Contexto:** Garçom usa dispositivo móvel, cozinha painel web.

**Decisão:** React + TypeScript + Vite, React Router (modo declarativo, pacote `react-router`), Tailwind CSS, shadcn/ui com Base UI, Lucide React, Axios, Socket.IO Client e Context API para sessão. SPA única com telas por perfil e build estático servido pelo Gateway, sem servidor Vite em produção. P3 mantém dependências e módulos comuns; P1/P2 mantêm suas telas e P2 o cliente de alerta. Contrato §7.3 é canônico para sessão, Axios e socket. A revisão substitui a alternativa anterior de scripts avulsos.

**Alternativas:** HTML e JavaScript avulsos (baseline anterior, substituída); aplicativos nativos; Next.js, microfrontends ou SPA com gerenciamento de estado adicional (não necessários).

**Consequências:** Sem publicação em lojas; acesso por navegador. Maior padronização de componentes, com custo inicial de configuração e build. O Gateway preserva `/api`, `/interno`, probes e erros HTTP ao servir a SPA. Dependências compatíveis e lockfile versionado; verificar navegação direta, responsividade e autorização no CT-01/CT-11.

## ADR-006: Comanda e lotes

**Status:** Proposta.

**Contexto:** RN04/RN09/RN10 requerem várias rodadas e um atendimento por mesa.

**Decisão:** Separar comanda, rascunhos e lote de preparo; estados por lote.

**Alternativas:** Reenviar todos os itens da comanda; status único sem lote.

**Consequências:** Evita repetição e fechamento incorreto.

## ADR-007: Consistência e publicação de eventos

**Status:** Proposta.

**Contexto:** Broker e serviços falham independentemente.

**Decisão:** Evento pendente persistido, confirmação do publicador, ACK após persistência, idempotência por lote/versão; retry explícito e periódico no processo produtor (contrato seção 7).

**Alternativas:** Transação distribuída; exatamente uma vez; publicar sem controle.

**Consequências:** Consistência eventual; não promete HA; registrar falhas e recuperar.

## ADR-008: JWT e perfis simples

**Status:** Proposta.

**Contexto:** RF01/RNF04 exigem acesso autenticado.

**Decisão:** Usuários seed com hash bcrypt, token curto assinado, validação por perfil/posse e handshake.

**Alternativas:** OAuth externo; cadastro público; autenticar só na UI.

**Consequências:** Menos infraestrutura; segredo e credenciais fora do repositório.

## ADR-009: Retirada antes do preparo

**Status:** Proposta para cobrir F4.

**Contexto:** RF06 é mais ampla que descrição de remoção antes de confirmar.

**Decisão:** Autorizar rascunho local ou retirada de lote aguardando via REST interno, com estado checado na Cozinha.

**Alternativas:** Restringir a rascunho (exige alinhar RF06); aceitar remoção após iniciar.

**Consequências:** Uma rota adicional e snapshot versionado; tratar corrida e repetição.

## ADR-010: Implantação local sem observabilidade avançada

**Status:** Proposta.

**Contexto:** Projeto acadêmico com três integrantes.

**Decisão:** Uma réplica e estratégia Recreate nos Deployments, um processo de aplicação por serviço, logs, probes distintos /health e /ready, port-forward, sem Ingress obrigatório ou HPA.

**Alternativas:** Alta disponibilidade e monitoramento corporativo.

**Consequências:** Menor esforço; limitações explícitas; não demonstrar como produção.
