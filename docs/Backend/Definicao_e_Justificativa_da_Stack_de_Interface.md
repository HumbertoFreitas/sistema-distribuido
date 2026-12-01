# Definição e Justificativa da Stack de Interface

## 1. Dispositivos e público-alvo

Garçom utiliza celular/tablet; cozinha, monitor/terminal; gerente, navegador. Uma única SPA responsiva atende os três, sem aplicativos nativos. A revisão adota React e TypeScript no frontend, substituindo a implementação em páginas HTML e scripts avulsos. O Gateway e os serviços de negócio conservam suas tecnologias originais. A aplicação continua dependente do backend para autenticação e operações reais.

## 2. Tecnologias e justificativas

### 2.1. Core da aplicação

| Tecnologia | Uso e justificativa |
|---|---|
| React + TypeScript | Componentes e contratos tipados; estado local para telas e formulários |
| Vite | Ambiente de desenvolvimento e build estático da SPA; não é servidor de produção |
| React Router | Navegação declarativa (`BrowserRouter`, `Routes`, `Route`, `Navigate`, `Outlet`), pacote `react-router`; não misturar imports de versões diferentes |
| Context API | Sessão, perfil e ciclo de autenticação centralizados; não armazenar estado de negócio global desnecessário |

### 2.2. Estilização e acessibilidade (RNF02 e RNF04)

| Tecnologia | Uso e justificativa |
|---|---|
| Tailwind CSS v4 | Layout responsivo, utilitários e tokens de tema; integração Vite via `@tailwindcss/vite` |
| shadcn/ui + Base UI | Componentes copiados para o repositório, com primitivas acessíveis; P3 escolhe preset Base UI e mantém `components.json`; não combinar primitivas Radix na mesma baseline |
| Lucide React | Ícones consistentes, complementados por texto ou rótulo acessível |

Meta de implementação: conferir layout em 360 px e 1920 px (largura de viewport), além do uso por teclado. Esses valores são critérios propostos de teste, não novos RNFs do professor. Componentes devem manter foco visível, campos rotulados, contraste legível, feedback de carregamento/erro e confirmação de ações destrutivas. Não depender apenas de cor ou ícone para indicar estados. O uso das bibliotecas não garante acessibilidade automaticamente. RNF02 é usabilidade; RNF04 é segurança. Não existe RNF05 nesta especificação. Autorização efetiva permanece no backend.

P3 instala apenas os componentes shadcn necessários (por exemplo, Button, Input, Label, Card, Badge, Table e Dialog; alertas com componente adequado ou Sonner se adotado). Preservar navegação por teclado e rótulos mesmo ao customizar. P1/P2 reutilizam os componentes existentes e solicitam acréscimos compartilhados a P3. Não gerar dashboards ou temas avançados.

### 2.3. Comunicação e sessão

| Tecnologia | Uso e justificativa |
|---|---|
| Axios | Uma instância compartilhada para REST no Gateway, token Bearer, timeout, normalização de erros e cancelamento |
| Socket.IO Client | Avisos em tempo real para o garçom, via WebSocket e servidor compatível; dependência npm local no bundle |

Contrato operacional único: [seção 7.3 do Contrato de API](../API/Contrato_API.md#73-socketio-e-frontend). A interface não possui acesso direto aos serviços de domínio, PostgreSQL ou RabbitMQ. Não usar retentativas automáticas de mutações. O token fica em sessionStorage, nunca em localStorage, log ou URL; o servidor valida JWT e permissões. Não há refresh token nesta baseline.

### 2.4. Tecnologias distribuídas preservadas

| Tecnologia | Uso |
|---|---|
| Fastify/Node.js/TypeScript | Gateway e Notificações; Gateway também serve build estático |
| FastAPI/Python | Pedidos, Cozinha e Cardápio |
| gRPC/Protocol Buffers | Validação de produto e preço |
| RabbitMQ/AMQP | Eventos de preparo |
| PostgreSQL | Dados transacionais dos domínios |
| Docker/Kubernetes | Imagens e implantação real no cluster |

## 3. Telas e organização

Adotar a [organização por features](../../frontend/README.md#organização-por-features): `features/auth/`, `features/garcom/`, `features/cozinha/` e `features/gerente/` concentram o código privado de cada funcionalidade; `shared/` reúne código transversal e `composition/` integra features, rotas e providers. Os caminhos são relativos a `frontend/src/`. Componentes, hooks, serviços, tipos e testes privados acompanham sua feature; DTOs comuns ficam em `shared/types/`. `App.tsx` permanece enxuto e serviços de dados independentes da UI.

A decisão está registrada na [ADR-011](../Requisitos/09-decisoes-arquiteturais.md#adr-011-organização-do-frontend-por-features). Sessão e cliente HTTP permanecem em `shared`, acessíveis a todas as features. Arquivos gerados pelo shadcn mantêm sua nomenclatura convencional em `shared/components/ui/`; componentes próprios ficam em `shared/components/`, em PascalCase, ou dentro da feature quando forem privados. A biblioteca usada internamente não determina a origem do componente.

Login e navegação (P3); mesas/comanda/itens e alerta (P1 com P2); fila e botões iniciar/finalizar (P2); gerente com CRUD de produtos, mesas via API P1 e resumo básico (P3). Estrutura canônica e propriedade de arquivos em [guia Kubernetes](Implantacao_Kubernetes.md) e `AGENTS.md` na raiz. Rotas e módulos compartilhados são definidos no contrato §7.3. O frontend permanece um projeto npm único, não microfrontends.

O estado do servidor é consultado por REST ao abrir, após mutações e a cada 3 s nas telas operacionais visíveis, sem sobreposição; alertas aceleram atualização, não substituem a fonte de verdade. Consultar contrato §7.3 para cancelamento, expiração e reconexão.

## 4. Versões e reprodução

P3 inicializa o template React/TypeScript do Vite, configura Tailwind v4 e shadcn com Base UI, alias `@/` para `src/` no Vite e TypeScript, instala React Router, Axios, Lucide e socket.io-client (versão compatível com servidor P2). Manter `package.json`, `package-lock.json`, `components.json` e componentes gerados no Git. Escolher uma versão Node LTS compatível com todas as dependências e fixar a imagem; não usar `latest` no Dockerfile. Fixar versões após verificar instalação, typecheck e build. Usar npm em todo o frontend, `npm ci` no build/reprodução. P3 define scripts `dev`, `typecheck`, `build`; o build deve falhar se a checagem TypeScript falhar. Não instalar componentes ou atualizar lockfile em paralelo sem coordenação.

Sem Next.js, Redux, biblioteca adicional de estado, microfrontends ou infraestrutura de frontend exclusiva. CSS/Tailwind e componentes locais suficientes. Não fixar números de versão não testados; registrar versões efetivas e evidências após implementação. O build do Vite é servido pelo Gateway conforme [guia Kubernetes](Implantacao_Kubernetes.md).

Referências técnicas consultadas em 01/12/2026: [shadcn/ui com Vite](https://ui.shadcn.com/docs/installation/vite), [Base UI](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default) e [React Router declarativo](https://reactrouter.com/start/declarative/installation). Referências de implementação: [Axios](https://axios-http.com/docs/intro), [Socket.IO Client](https://socket.io/docs/v4/client-api/). As instruções são especificação, não resultado de instalação.
