# Sistema de Gestão de Cozinha e Restaurante — documentação

Universidade Federal do Ceará · Campus de Crateús · Ciência da Computação · Sistemas Distribuídos (2026.2) · Prof. Anderson Almada.

Equipe identificada nos documentos: Cainã Farias da Silva, Humberto e Railton Araújo Mororó. **P1 — Mesas, Pedidos e Dados: Railton Araújo Mororó.** **P2 — Cozinha e Notificações: Humberto.** **P3 — Cardápio, Gateway, Infraestrutura Kubernetes e Integração: Cainã Farias da Silva.**

**Estado:** As entregas de **P1** ([Pedidos](services/pedidos/README.md) e [painel do Garçom](frontend/src/features/garcom/README.md)), **P2** ([Cozinha](services/cozinha/README.md), [Notificações](services/notificacoes/README.md) e [painel da Cozinha](frontend/src/features/cozinha/README.md)) e **P3** (Cardápio, Gateway, base autenticada, painel do Gerente e infraestrutura Kubernetes) foram integradas na `main` e validadas em conjunto no Minikube ([evidência integrada final](docs/Backend/evidencias/P3-integracao-final.md)): **7/7 pods `1/1 Running`**, **2/2 PVCs `Bound`**, ensaio integrado com queda real de RabbitMQ (`CT-14`) aprovado, medições `CT-12` (`<= 57,52 ms`, limite `2000 ms`) e correlação `CT-15` (REST + gRPC + AMQP + Socket.IO).

Permanecem registradas como limitações conhecidas o cold-start inicial do canal gRPC em `pedidos` (`~3,02s` vs default `2.0s`), o ambiente local de 1 réplica por serviço e o aceite/ratificação humana final pela equipe.

## Organização

| Arquivo | Finalidade |
|---|---|
| [01 — Visão de negócio](docs/Requisitos/01-visao-negocio.md) | Problema, usuários, escopo e premissas |
| [02 — Requisitos](docs/Requisitos/02-requisitos.md) | RF, RNF, requisitos de SD e aceite |
| [03 — Casos de uso](docs/Requisitos/03-casos-de-uso.md) | Atores, permissões, fluxos principais e alternativos |
| [04 — Regras de negócio](docs/Requisitos/04-regras-negocio.md) | Regras, estados e autorização |
| [05 — Arquitetura](docs/Requisitos/05-arquitetura.md) | Serviços, tecnologias, comunicação e Kubernetes |
| [06 — Modelo de dados](docs/Requisitos/06-modelo-dados.md) | Entidades, relacionamentos e propriedade dos dados |
| [07 — API](docs/Requisitos/07-api.md) | Índice de contratos |
| [08 — Fluxos](docs/Requisitos/08-fluxos.md) | Sequências de execução distribuída |
| [09 — Decisões arquiteturais](docs/Requisitos/09-decisoes-arquiteturais.md) | ADRs e justificativas |
| [10 — Testes](docs/Requisitos/10-testes.md) | Roteiro de verificação, sem resultados inventados |
| [11 — Rastreabilidade](docs/Requisitos/11-rastreabilidade.md) | Requisito → caso de uso → serviço → contrato → teste |
| [12 — Riscos](docs/Requisitos/12-riscos.md) | Riscos, mitigação e responsáveis |
| [Contrato de API](docs/API/Contrato_API.md) | REST, gRPC, eventos e Socket.IO |
| [Stack de interface](docs/Backend/Definicao_e_Justificativa_da_Stack_de_Interface.md) | React, Vite, React Router, Tailwind, shadcn/Base UI, Axios e padrões comuns |
| [Backend](docs/Backend/) | MER textual, regras no código e implantação |
| [Documento de entrega](docs/Documento_de_Entrega.md) | Minuta acadêmica a completar após validação |

## Referências de escopo

- **F1:** `Projeto Final(1).pdf`, p. 1–4 — enunciado de Sistemas Distribuídos: serviços independentes, pelo menos três tecnologias, implantação e demonstração; Kubernetes vale bônus de 0,5 quando efetivamente utilizado.
- **F2:** `Arquitetura da Solução.pdf`, p. 2–3 — diagrama e responsabilidades dos componentes.
- **F3:** `Trabalho Final - SD.pdf`, p. 2–4 — objetivos, funcionalidades, fluxos e stack.
- **F4:** `02.06 - Atividade Prática 01 - Modelagem de Sistemas.pdf`, p. 1–5 — RF01–RF17, RNF01–RNF04, RN01–RN10 e cenário.
- **Modelo editorial:** `docs.rar`, documentação de outro sistema. Foram reaproveitados a organização, as tabelas de requisitos, Gherkin, casos textuais, ADRs, testes e rastreabilidade; não foram reaproveitados requisitos, tecnologias, evidências ou dados daquele projeto.

As regras e requisitos numerados de F4 são preservados. Decisões técnicas adicionais constituem a baseline proposta nos ADRs, com ratificação única pela equipe.

## Stack de frontend e execução
Uma SPA React + TypeScript + Vite, React Router declarativo (`react-router`), Tailwind CSS, shadcn/ui com Base UI, Lucide React, Axios, Socket.IO Client e Context API. P3 mantém a base compartilhada e o lockfile; P1/P2 implementam telas dos seus domínios. A entrega prevista usa `frontend/dist` compilado na imagem do Gateway, sem Deployment de frontend. Consulte o [guia Kubernetes](docs/Backend/Implantacao_Kubernetes.md), o contrato §7.3 e o [README do frontend](frontend/README.md).

## Estrutura de desenvolvimento

```text
frontend/                  # Projeto npm único; configurações e lockfile
  public/                  # Recursos públicos
  src/
    composition/           # Integração das features, rotas e providers — P3
    features/              # Páginas, componentes, hooks, serviços e testes privados
      auth/                # Login — P3
      gerente/             # P3
      garcom/              # P1
      cozinha/             # P2
    shared/                # Código transversal; não importa features
      components/          # Componentes próprios compartilhados, PascalCase
        ui/                # Primitivas geradas pelo shadcn/Base UI
      contexts/            # Sessão autenticada (AuthContext)
      routes/              # Proteção de rotas por perfil (ProtectedRoute)
      layouts/
      hooks/
      lib/
      styles/              # Tema e estilos globais
      types/               # DTOs compartilhados
      services/            # Clientes HTTP, /config.json e Socket.IO
services/
  pedidos/                 # Python/FastAPI, gRPC cliente, AMQP — P1
  cardapio/                # Python/FastAPI, gRPC servidor — P3
  cozinha/                 # Python/FastAPI, AMQP — P2
  gateway/                 # Node/TypeScript/Fastify — P3
  notificacoes/            # Node/TypeScript/Fastify, Socket.IO, AMQP — P2
infra/postgres/bootstrap/  # Bootstrap SQL de bancos e roles (01-bancos.sql)
k8s/                       # Manifests Kubernetes (namespace, configmap, serviços, postgres, rabbitmq)
scripts/                   # Instalação das dependências
tests/integration/         # Aceite integrado a implementar
tests/e2e/                 # Fluxos de navegador a implementar
prototipos/restaurante/    # Protótipo de referência, separado da SPA
docs/API/cardapio.proto    # Fonte única do contrato gRPC
```

## Instalação local das dependências

Ambiente validado: Windows/PowerShell, Node **24.15.0**, npm **11.12.1** e Python **3.14.4**. As versões de runtime estão em `.nvmrc` e `.python-version`; cada projeto Node mantém seu lockfile. Cada serviço Python tem seu próprio `.venv/` ignorado pelo Git e `requirements.txt` com versões exatas. Não há dependências globais do projeto.

Na raiz, após instalar os runtimes:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/instalar-dependencias.ps1
```

O comando permite executar este script apenas no processo aberto, sem alterar a política do sistema. O script executa `npm ci` nos três projetos Node, cria/reutiliza os três ambientes Python, instala os requisitos fixados, verifica `pip check` e executa build (com typecheck) e lint do frontend. Para escolher outro executável Python, usar `-PythonCommand caminho/para/python.exe`.

| Serviço | Dependências principais instaladas |
|---|---|
| Pedidos | FastAPI, Uvicorn, Psycopg, PyJWT, gRPC/protobuf e gerador, Pika, HTTPX |
| Cardápio | FastAPI, Uvicorn, Psycopg, PyJWT, gRPC/protobuf e gerador |
| Cozinha | FastAPI, Uvicorn, Psycopg, PyJWT, Pika |
| Gateway | Fastify, plugins JWT/proxy/static, bcrypt; TypeScript/tsx |
| Notificações | Fastify, plugin JWT, Socket.IO, amqplib; TypeScript/tsx |

Banco PostgreSQL, RabbitMQ, Docker, kubectl e Minikube são infraestrutura de execução a preparar conforme o guia Kubernetes. Esta instalação de dependências não inicia serviços nem cria cluster, usuários, credenciais, tabelas ou dados. A SPA monta login, atendimento do garçom, gerência e cozinha. Os cinco serviços possuem implementação; os CT-01–15 completos e o aceite dependem da validação conjunta do estado atual em Kubernetes.

Todos os cinco serviços (`pedidos`, `cardapio`, `cozinha`, `notificacoes`, `gateway`) e os componentes de infraestrutura (`postgres`, `rabbitmq`, `namespace`, `configmap`, `secret.example`) possuem Dockerfiles e manifests Kubernetes executáveis em `services/*/Dockerfile` e `k8s/*.yaml`, além de bootstrap SQL/RabbitMQ em `infra/` e scripts em `scripts/`.

Verificação desta preparação: o script acima concluiu a reinstalação dos três projetos npm e a instalação/verificação dos três ambientes Python. TypeScript, build e lint do frontend passaram. Imports e inicialização local dos plugins Fastify/Socket.IO, bcrypt e bibliotecas Python foram conferidos; o proto canônico foi compilado para um descritor temporário. Nenhuma dessas verificações estabelece comunicação com PostgreSQL/RabbitMQ ou comprova integração distribuída/Kubernetes. Reprodução em Linux/contêiner ainda não verificada.

## Implantação local no Kubernetes (Minikube — P3)

Ambiente validado: Windows/PowerShell, Docker **29.4.0**, Minikube **v1.39.0** (driver `docker`), `kubectl` **v1.34.1** e Kubernetes **v1.37.0**.

1. Iniciar o cluster e aplicar o namespace:
   ```powershell
   minikube start --driver=docker
   kubectl apply -f k8s/namespace.yaml
   ```
2. Gerar e aplicar o Secret privado `restaurante-secrets` (não imprime segredos e protege PVCs/Secret existentes):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/preparar-secrets.ps1
   ```
3. Construir as imagens, carregar no Minikube, criar os ConfigMaps de bootstrap (`postgres-bootstrap` e `rabbitmq-config`) e aplicar os manifests:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/implantar-minikube.ps1
   ```
   *(Observação: `k8s/postgres.yaml` e `k8s/rabbitmq.yaml` dependem dos ConfigMaps `postgres-bootstrap` e `rabbitmq-config`, criados automaticamente por `scripts/implantar-minikube.ps1` a partir de `infra/`.)*
4. Expor o Gateway (SPA + REST) e o serviço de Notificações (Socket.IO) localmente em **dois terminais separados**:
   ```powershell
   # Terminal 1 — Gateway (acessar no navegador em http://localhost:8080)
   kubectl port-forward svc/gateway 8080:8080 -n restaurante
   ```
   ```powershell
   # Terminal 2 — Notificações (obrigatório para alertas Socket.IO no painel do Garçom)
   kubectl --context=minikube -n restaurante port-forward svc/notificacoes 3001:3001
   ```
   *(Acesse exatamente por `http://localhost:8080`, e não `127.0.0.1:8080`, por causa da validação de `Origin` no Socket.IO.)*

### Verificação e visualização em tempo real

- Conferir nós, pods (`7/7 Running`), services e PVCs (`2/2 Bound`):
  ```powershell
  kubectl get nodes,pods,svc,pvc -n restaurante
  ```
- Abrir o painel visual do Kubernetes no navegador:
  ```powershell
  minikube dashboard
  ```
  *(O Dashboard abre no namespace `default` por padrão; selecione o namespace **`restaurante`** no seletor do canto superior esquerdo para ver os pods, deployments, services e PVCs da aplicação.)*
- Acompanhar logs dos microsserviços em tempo real:
  ```powershell
  kubectl logs -n restaurante deploy/cozinha -f
  kubectl logs -n restaurante deploy/notificacoes -f
  kubectl logs -n restaurante deploy/gateway -f
  ```

### Ensaio integrado automatizado no Minikube (`CT-01–CT-14`)

Pré-requisitos: contexto `kubectl` em `minikube`, **7/7 pods `Ready`**, **2/2 PVCs `Bound`**, os dois `port-forward` (`8080` e `3001`) ativos, `.secrets/acessos-minikube.json` sincronizado com o Secret do cluster (gerente, cozinha e 2 garçons) e ao menos 1 produto ativo e disponível no cardápio.

Em `services/notificacoes/`:
```powershell
cd services/notificacoes
$env:P2_K8S_INTEGRADO = '1'
$env:P2_K8S_FALHAS = '1'
npm.cmd run test:integrado
```

Evidências reais de build, rollout, isolamento PostgreSQL, persistência pós-restart, REST e gRPC estão em [docs/Backend/evidencias/P3-implantacao.md](docs/Backend/evidencias/P3-implantacao.md).

A implantação completa via `scripts/implantar-minikube.ps1` constrói, carrega no Minikube e aplica todos os **5 serviços** (`-TagP1 p1`, `-TagP2 p2`, `-Tag p3`), além de PostgreSQL e RabbitMQ — resultando em **7 pods Ready** e **2 PVCs Bound**. Evidências integradas em [docs/Backend/evidencias/P3-integracao-final.md](docs/Backend/evidencias/P3-integracao-final.md) e [docs/Backend/evidencias/P2-kubernetes.md](docs/Backend/evidencias/P2-kubernetes.md). Logins/senhas são os configurados privadamente no ambiente, sem senha pública/padrão.
