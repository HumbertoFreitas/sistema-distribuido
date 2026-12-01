# Frontend do restaurante

SPA React/TypeScript/Vite organizada conforme o contrato §7.3. A base P3 fornece login, sessão validada, HTTP/configuração, proteção das rotas e gerência. O [painel da Cozinha](src/features/cozinha/README.md) está conectado em `/cozinha` pela composição, usando o transporte e a sessão comuns. Atendimento/Pedidos e a integração de alertas à tela do garçom continuam pendentes. [Evidência da conexão real com o Gateway](../docs/Backend/evidencias/P2-integracao-gateway.md).

## Ambiente e comandos

Node **24.15.0** (LTS), npm **11.12.1**. As dependências diretas têm versões exatas no `package.json`; `package-lock.json` fixa a árvore resolvida. No PowerShell, dentro de `frontend/`:

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run build
npm.cmd run lint
npm.cmd run dev
```

`build` executa a checagem TypeScript antes de gerar `dist/`. `dev` inicia o Vite e encaminha `/api` e `/config.json` para o Gateway em `localhost:8080`. O Gateway implementado em `services/gateway/` serve `dist/` e o fallback SPA. Credenciais e configuração dos serviços devem ser fornecidas em ambiente privado; iniciar Vite sozinho não disponibiliza os backends.

## Estrutura e propriedade

| Caminho em `src/` | Uso | Responsável |
|---|---|---|
| `main.tsx`, `App.tsx` | Entrada enxuta e montagem da aplicação | P3 |
| `composition/` | Integração entre features, rotas e providers | P3 |
| `shared/components/ui/` | Primitivas geradas pelo shadcn/Base UI | P3 |
| `shared/components/`, `shared/layouts/`, `shared/hooks/`, `shared/lib/` | Componentes e utilitários transversais | P3 |
| `shared/styles/index.css` | Tema e estilos globais | P3 |
| `shared/contexts/`, `shared/routes/` | Sessão e proteção das rotas | P3 |
| `shared/services/`, `shared/types/` | Clientes e DTOs; socket/alertas pertencem a P2 | P3/P2 |
| `features/auth/`, `features/gerente/` | Login e gerência | P3 |
| `features/garcom/` | Mesas, comandas e pedidos | P1 |
| `features/cozinha/` | Fila de preparo | P2 |

Pastas vazias usam `.gitkeep`; não representam funcionalidades entregues. O alias `@/` aponta para `src/` no Vite e no TypeScript. Tailwind v4 usa `@tailwindcss/vite`; `components.json` fixa o preset `base-nova` (Base UI), sem Radix. O tema usa a paleta vinho do protótipo, com tokens semânticos para estados e variante escura; a aplicação não oferece alternância de tema nesta etapa.

React Router usa o pacote `react-router` no modo declarativo previsto. Axios, Socket.IO Client e Lucide estão instalados. React Context não exige pacote adicional. Novos componentes e dependências compartilhadas devem ser coordenados com P3; não regenerar o projeto por página.

## Organização por features

Cada feature reúne suas páginas, componentes, hooks, serviços, tipos privados e testes. Criar as subpastas conforme houver implementação; um arquivo usado apenas pelo garçom pertence a `features/garcom/`, mesmo que seja um componente ou uma chamada HTTP. Cada módulo expõe uma interface pequena para a composição, definida quando existir implementação.

Essa organização está registrada na [ADR-011](../docs/Requisitos/09-decisoes-arquiteturais.md#adr-011-organização-do-frontend-por-features). `composition/AppProviders.tsx` e `composition/AppRoutes.tsx` serão os pontos de integração quando providers e rotas existirem; `index.ts` só será criado em uma feature para expor uma interface pública necessária.

O fluxo de imports segue `App → composition → features → shared`. A composição também pode consumir `shared`. Features consomem a sessão e os transportes comuns de `shared`; a integração de duas features acontece em `composition/`, sem importar os detalhes internos uma da outra. `shared` contém apenas código transversal e não importa features nem composição. Serviços de dados permanecem independentes de componentes, hooks e rotas React; componentes/hooks chamam esses serviços.

O login fica em `features/auth/`; a sessão usada por todos os perfis fica em `shared/contexts/` e `shared/services/auth.ts`, conforme o contrato. DTOs realmente compartilhados ficam em `shared/types/`; os privativos permanecem na feature. O cliente de alertas em `shared/services/socket.ts` e seu tipo em `shared/types/alertas.ts` continuam sob responsabilidade de P2 e são consumidos pelo garçom.

O alias `@/` continua apontando para `src/`. O gerador shadcn está configurado para `shared/components/ui/`, utilitários em `shared/lib/` e o CSS em `shared/styles/index.css`, evitando recriar as antigas pastas na raiz de `src/`.

## Integração futura

O proxy de desenvolvimento envia `/api` e `/config.json` para `http://localhost:8080`. O backend precisa estar executando para responder. A URL pública de Socket.IO virá de `/config.json`; não foi embutida no bundle. Alertas reais devem ser verificados no build servido pelo Gateway em `http://localhost:8080`, com Notificações em `http://localhost:3001`, conforme a origem acordada.

As variáveis `VITE_*` são públicas: não colocar credenciais, tokens ou DSNs nelas. Esta base não inclui mocks nem simula integração real.

## Biblioteca de componentes

As primitivas da biblioteca foram geradas pelo CLI oficial **shadcn 4.23.1**, preset **base-nova**, sobre **Base UI**. A antiga pasta `ui/` da raiz foi removida; os originais do Projeto IV estão preservados em backup local ignorado pelo Git.

`shared/components/ui/` mantém o código gerado pelo shadcn, com seus nomes convencionais em minúsculas. São arquivos do projeto, personalizáveis, e não devem ser sobrescritos sem revisar o diff. Componentes compostos ficam em `shared/components/`, em PascalCase; componentes privados acompanham a feature. Os antigos componentes próprios foram removidos: a fixture usa diretamente as primitivas shadcn. Novas composições serão criadas apenas quando as telas reais precisarem, sem manter wrappers de compatibilidade com a biblioteca anterior.

| Caminho | Componentes e decisões |
|---|---|
| `src/shared/components/ui/` | `button`, `input`, `input-group`, `field`, `label`, `textarea`, `separator`, `badge`, `alert`, `avatar`, `dialog`, `sheet`, `popover`, `combobox`, `toggle` e `toggle-group`. Dependências já existentes; nenhum segundo framework de UI foi adicionado. |
| `qa/ui.tsx` | Exemplos diretos de campos rotulados, erros, senha, busca, estados, avatar, filtros, combobox, modal, painel lateral e popover. O bloqueio de fechamento e os estados locais pertencem somente à demonstração de teste. |

`DateInputBR` foi descartado: não há edição de data civil prevista e a máscara não resolve as datas UTC do contrato. As telas formatarão os instantes retornados pelo servidor quando forem implementadas.

Tailwind **4.3.5** e `@tailwindcss/vite` **4.3.5** estão instalados e integrados ao Vite. O CSS usa `@import "tailwindcss"` e `@theme inline`; não há configuração PostCSS/Tailwind v3. Os componentes usam tokens declarados nesse tema, sem depender das classes próprias do PI IV. A paleta vinho segue o protótipo em `prototipos/restaurante/assets/base.css`; estados mantêm cores semânticas. A troca de tema na fixture é imediata.

Personalizações do código gerado: rótulos de fechamento e de acionadores em português, overlay com o token `overlay`, campos escuros com superfície `card` e troca imediata de cores entre temas. Inputs usam texto de 16 px no celular; botões e opções compactos ampliam para 44 px em ponteiros de toque, inclusive quando Base UI substitui o `data-slot` do botão ao compor acionadores. Foco usa outline visível, incluindo contraste forçado; rótulos/erros têm associação programática e avisos não críticos usam anúncio `status`. Serviços de domínio e integrações permanecem fora da biblioteca. A configuração do lint permite os exports convencionais de variantes e do hook gerado pelo shadcn.

Para acrescentar uma primitiva, executar em `frontend/` e revisar os arquivos gerados e eventuais dependências antes de aceitar sobrescritas:

```powershell
npx.cmd shadcn add nome-do-componente
```

Referência: [componentes Base UI do shadcn](https://ui.shadcn.com/docs/components/base/combobox). O preset e os aliases estão em `components.json`.

## Verificação dos componentes

```powershell
cd frontend
npm.cmd ci
# Instalação do navegador de teste; preserva outras revisões já instaladas:
$env:PLAYWRIGHT_SKIP_BROWSER_GC = '1'
npx.cmd playwright install chromium --only-shell
npm.cmd run build
npm.cmd run lint
npm.cmd run test:ui
```

A fixture `qa/ui.html` fica disponível no Vite em `/qa/ui.html` para inspeção. É uma página isolada de controles e não uma tela da aplicação; não integra o build de produção. `qa/ui.tsx`, a configuração Playwright e os testes também entram no typecheck.

Verificado em Chromium headless: campos/erros/senha/busca, seleção por teclado e sem acentos, opção desabilitada/lista vazia, Escape/Tab/retorno de foco, clique externo e bloqueio de fechamento. Capturas em 360 px com toque emulado e 1920 px, contraste de texto dos controles/estados nos dois temas e ausência de overflow horizontal. As capturas ficam em `test-results/`, ignorado pelo Git. A checagem de contraste resolve as cores CSS modernas e compõe fundos transparentes no navegador. Safari, Firefox, leitor de tela e dispositivo físico ainda não foram verificados; esses resultados não concluem CTs integrados do restaurante.
