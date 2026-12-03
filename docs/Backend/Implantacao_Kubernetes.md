# Implantação Kubernetes

**Decisão confirmada:** Kubernetes. Infraestrutura P3 e serviços P2 foram executados no Minikube local; evidências [P3](evidencias/P3-implantacao.md) e [P2](evidencias/P2-kubernetes.md). P3 coordena; cada integrante mantém as imagens/manifests de seus serviços. A execução parcial não conclui os CTs completos.

**Estado dos arquivos:** Dockerfiles/manifests dos cinco serviços, infraestrutura PostgreSQL/RabbitMQ com PVCs, bootstrap e preparação privada de Secrets estão implementados. `scripts/implantar-minikube.ps1` constrói/carrega Cardápio, Gateway, Cozinha e Notificações, aplica os manifests e aguarda rollouts. A imagem Pedidos deve ser construída/carregada separadamente antes de executar o script (comandos na seção 3). `k8s/secret.example.yaml` contém somente chaves sem credenciais. A evidência P2 registra uma rodada anterior sem Pedidos; a entrega P1 já está incorporada ao código atual.

## 1. Organização proposta do repositório

```text
restaurante/
├── frontend/                   # SPA única React/TypeScript/Vite
│   ├── package.json, package-lock.json, components.json  # P3
│   ├── vite.config.ts, tsconfig*.json, index.html         # P3
│   ├── public/                 # P3: recursos públicos, sem segredos
│   └── src/
│       ├── main.tsx, App.tsx                 # P3: entrada enxuta
│       ├── composition/                     # P3: integração, rotas e providers
│       ├── features/                        # Código privado por funcionalidade
│       │   ├── auth/, gerente/               # P3
│       │   ├── garcom/                       # P1
│       │   └── cozinha/                      # P2
│       └── shared/                          # Código transversal
│           ├── components/                  # P3: componentes próprios, PascalCase
│           │   └── ui/                      # Primitivas geradas pelo shadcn/Base UI
│           ├── layouts/                     # P3
│           ├── contexts/AuthContext.tsx, routes/ProtectedRoute.tsx  # P3
│           ├── lib/utils.ts, hooks/, styles/index.css  # P3
│           ├── types/                        # P3, exceto alertas.ts (P2)
│           └── services/
│               ├── api.ts, auth.ts, config.ts # P3
│               └── socket.ts                 # P2, consumido por P1
├── services/
│   ├── pedidos/                # P1
│   ├── cozinha/                # P2
│   ├── notificacoes/           # P2
│   ├── cardapio/               # P3
│   └── gateway/                # P3
├── AGENTS.md
├── docs/                       # inclui API/cardapio.proto (fonte única)
├── .dockerignore                # excluir segredos, .git e caches; preservar frontend e proto
├── k8s/                        # manifests executáveis dos cinco serviços e infraestrutura
│   ├── namespace.yaml
│   ├── configmap.yaml
│   ├── secret.example.yaml      # nomes de chaves, sem valores
│   ├── postgres.yaml
│   ├── rabbitmq.yaml
│   ├── pedidos.yaml
│   ├── cozinha.yaml
│   ├── notificacoes.yaml
│   ├── cardapio.yaml
│   └── gateway.yaml
├── scripts/
│   ├── preparar-secrets.ps1     # P3: criação privada e proteção de credenciais existentes
│   └── implantar-minikube.ps1   # build/load dos quatro serviços e aplicação local
└── README.md
```

Cada serviço deverá ter Dockerfile, dependências fixadas, porta documentada e endpoints `/health` e `/ready`. Dockerfiles e manifests serão criados com a implementação dos serviços e validados antes de declarar implantação disponível. Usar contexto de build na raiz, pois Pedidos/Cardápio precisam do proto e Gateway do frontend. Gerar stubs na imagem a partir de `docs/API/cardapio.proto`. Gateway inclui o build `frontend/dist` na imagem (ver §1.1), não executa Vite no cluster. Manifests de serviços têm Deployment + Service; PostgreSQL e RabbitMQ usam PVC e uma réplica. Todos os Deployments usam `strategy.type: Recreate` e uma réplica (sem pods concorrentes em rollout); Pedidos/Cozinha executam um único processo de aplicação (um worker), pois o laço de outbox usa lock local. Notificações também mantém um processo/sala em memória. Atualizações podem causar breve indisponibilidade, registrada em CT-13. ConfigMap sem segredo; Secret criado localmente, não commitado. Inicialização cria bancos lógicos/usuários e tabelas, seed reproduzível e idempotente; não apagar dados durante restart. P3 prepara o bootstrap dos três bancos e usuários; P1/P2/P3 mantêm schemas e seeds de seus próprios serviços. O script de bootstrap inicial do PostgreSQL não substitui migração em PVC já existente.

### 1.1. Build e entrega da SPA (P3)

`frontend/qa/` é versionado para reprodução dos testes, mas sua página não é uma entrada de produção. O build atual usa `frontend/index.html`; manter as entradas de QA fora da configuração de build do produto. QA precisa estar disponível no estágio de verificação enquanto `tsconfig.qa.json` integrar o typecheck. Na imagem final, copiar apenas o conteúdo gerado em `frontend/dist/` e os arquivos necessários do Gateway, sem servir `qa/`, fontes ou `prototipos/` como diretórios estáticos. O `.gitignore` não controla as entradas do Vite nem o conteúdo da imagem. Classes utilitárias usadas em QA podem ser detectadas pelo Tailwind; isso não publica a página de QA.

O Dockerfile `services/gateway/Dockerfile` usa contexto raiz e múltiplos estágios: estágio Node compatível com o lockfile, copiar `frontend/package.json` e `frontend/package-lock.json`, executar `npm ci`, copiar código/configuração do frontend, executar `npm run typecheck` e `npm run build`; copiar `frontend/dist/` para diretório estático da imagem final do Gateway. Compilar também o Gateway TypeScript com suas dependências fixadas; imagem final executa o Gateway, não `vite dev`/`vite preview`. Usar a versão Node LTS acordada; não declarar um Dockerfile ou versão já testada neste documento. Incluir a dependência de serviço de estáticos Fastify compatível com sua versão. `.dockerignore` deve excluir node_modules, builds locais (incluindo frontend/dist), .git, caches e arquivos privados, mas incluir lockfiles, componentes gerados, fontes e proto. Não copiar `.env` com segredos nem injetar Secret em variáveis `VITE_*` (são públicas no bundle).

Gateway serve `/assets/` e demais recursos reais do build; rotas conhecidas da SPA e navegação HTML do navegador recebem `index.html` por fallback, inclusive acesso direto a `/garcom`, `/cozinha`, `/gerente` e `/login`. Para rotas frontend desconhecidas, a SPA mostra não encontrado. Aplicar fallback somente a GET de navegação HTML fora dos prefixos reservados e de caminhos de arquivos/recursos; nunca responder HTML a `/api`, `/interno`, `/health`, `/ready`, `/config.json`, `/socket.io`, `/assets` ou recurso ausente. Preservar códigos/JSON da API e bloqueio de rota interna. Servir `index.html` e `/config.json` sem cache persistente; assets com hash podem ter cache. `/config.json` retorna apenas `socketUrl` de `SOCKET_PUBLIC_URL` e é servido pelo Gateway em runtime; não compilar URL interna nem credenciais. O cliente Socket.IO está incluído no bundle npm. Manter a origem pública REST `http://localhost:8080` e notificação `http://localhost:3001` (dois port-forwards existentes).

Desenvolvimento: `cd frontend && npm ci && npm run typecheck && npm run build`; `npm run dev` é opcional para trabalhar UI local. Para chamadas REST em dev, configurar proxy Vite de `/api` e `/config.json` para Gateway local 8080, sem fallback da API. O servidor Socket.IO aceita a origem oficial `http://localhost:8080`; para exercitar alertas reais usar o build servido pelo Gateway, não o dev server Vite de outra origem. Não ampliar CORS do ambiente de entrega só para dev. Na demonstração oficial não depender do dev server, CDN ou mocks. Testar no cluster usando o build final; a imagem do Gateway deve ser reconstruída após alteração do frontend.

## 2. Componentes e portas propostas

| Service DNS | Porta(s) | Responsável |
|---|---|---|
| gateway | 8080 HTTP | P3 |
| pedidos | 8000 HTTP | P1 |
| cardapio | 8000 HTTP; 50051 gRPC | P3 |
| cozinha | 8000 HTTP | P2 |
| notificacoes | 3001 HTTP/Socket.IO | P2 |
| postgres | 5432 | P3/P1 |
| rabbitmq | 5672 AMQP | P3/P2 |

Usar ClusterIP, endereços DNS no namespace, não `localhost` entre pods.

### 2.1 Configuração de integração

| Variável | Valor/formato | Consumidores |
|---|---|---|
| `PEDIDOS_URL` | `http://pedidos:8000` | Gateway |
| `CARDAPIO_URL` | `http://cardapio:8000` | Gateway |
| `COZINHA_URL` | `http://cozinha:8000` | Gateway, Pedidos |
| `CARDAPIO_GRPC_TARGET` | `cardapio:50051` | Pedidos |
| `DATABASE_URL` | DSN PostgreSQL com banco/usuário exclusivo (`pedidos`, `cardapio`, `cozinha`) | respectivo serviço de domínio |
| `AMQP_URL` | DSN AMQP com credencial privada, host `rabbitmq:5672`, vhost padrão `/` codificado como `%2F` (ex.: `amqp://<usuario>:<senha-codificada>@rabbitmq:5672/%2F`) | Pedidos, Cozinha, Notificações |
| `JWT_SECRET` | segredo aleatório compartilhado HS256 | Gateway, Pedidos, Cardápio, Cozinha, Notificações |
| `INTERNAL_SERVICE_TOKEN` | segredo aleatório distinto do JWT | Pedidos, Cozinha |
| `SOCKET_ALLOWED_ORIGIN` | `http://localhost:8080` | Notificações |
| `SOCKET_PUBLIC_URL` | `http://localhost:3001` | Gateway injeta configuração pública na UI |
| `AUTH_USERS_JSON` | array privado de `{id,login,senhaHash,role}`; hashes de senha (bcrypt) | Gateway |

Usar ConfigMap para URLs/target/origem; Secret para DSNs, hashes e tokens. O browser não recebe DNS internos ou Secrets. Gateway serve configuração pública em `GET /config.json` (`{"socketUrl":"http://localhost:3001"}` no ambiente local); o cliente Socket.IO é empacotado pelo Vite, sem CDN. P3 documenta criação de Secrets sem valores reais no Git; cada serviço recebe somente as chaves de que precisa. Configuração de bootstrap do PostgreSQL/RabbitMQ (credenciais administrativas e de aplicação) também fica em Secret. Seed de demonstração: dois garçons, cozinha, gerente, três mesas e três produtos (dois disponíveis e um indisponível). IDs estáveis e inserção idempotente, sem alterar registros já existentes.

### 2.2 Convenções de manifests e configuração privada

Nomes dos objetos: Namespace `restaurante`; cada Deployment e Service usa exatamente o DNS da tabela (incluindo `postgres` e `rabbitmq`). Todo recurso namespaced declara `metadata.namespace: restaurante`; labels/selectors correspondem. Portas dos Services e targetPorts iguais às da tabela. PVCs `postgres-data` e `rabbitmq-data`, montados no diretório de dados definido pela imagem fixada; verificar StorageClass e persistência. Broker deve manter identidade de nó estável durante reinício do pod (hostname/nodename fixo, compatível com o volume existente). Usar usuário de aplicação próprio do RabbitMQ, não `guest` remoto.

ConfigMap comum `restaurante-config`: chaves não sensíveis da tabela 2.1, exceto DSNs, tokens e credenciais. Secret local `restaurante-secrets`: chaves acordadas abaixo; injetar seletivamente por `secretKeyRef`, mapeando os nomes de chave ao nome de variável da seção 2.1. Não usar `envFrom` para todo o Secret em todos os serviços.

| Chaves privadas | Destino |
|---|---|
| `PEDIDOS_DATABASE_URL`, `CARDAPIO_DATABASE_URL`, `COZINHA_DATABASE_URL` | Respectivos serviços como `DATABASE_URL` |
| `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`, `AUTH_USERS_JSON`, `AMQP_URL` | Somente consumidores da tabela 2.1, com os mesmos nomes |
| `POSTGRES_PASSWORD`, `PEDIDOS_DB_PASSWORD`, `CARDAPIO_DB_PASSWORD`, `COZINHA_DB_PASSWORD` | PostgreSQL e bootstrap inicial (usuários/bancos correspondentes); não distribuir senhas administrativas aos microsserviços |
| `RABBITMQ_DEFAULT_USER`, `RABBITMQ_DEFAULT_PASS` | RabbitMQ; AMQP_URL deve corresponder a essas credenciais |

P3 implementa `scripts/preparar-secrets.sh` ou equivalente documentado, que lê credenciais localmente (sem eco/log), gera JWT e token interno distintos, recebe os hashes bcrypt/IDs estáveis dos quatro usuários seed, monta DSNs com credenciais corretamente codificadas em URL e cria/aplica o Secret no namespace. Não gerar novas credenciais a cada execução se houver PVC existente: reutilizar a configuração privada ou fazer rotação explícita com atualização dos serviços/bancos. Arquivo privado local opcional deve estar no .gitignore e .dockerignore. Bootstrap SQL cria usuários não administrativos e bancos homônimos `pedidos`, `cardapio`, `cozinha`, com dono exclusivo; revogar CONNECT público nesses bancos e conceder apenas ao usuário correspondente (além da administração). Não depender de interpolação de senha em ConfigMap público. Cada serviço de domínio inicializa seu próprio schema e seeds idempotentemente, antes de ficar ready; alterações de schema em PVC existente exigem procedimento explícito não destrutivo. Fixar as versões das imagens e registrar os comandos realmente testados.

### 2.3 Probes e recuperação

`/health` retorna 200 com `{"status":"ok"}` se o processo responde; não verifica broker/banco. `/ready` retorna 200 com mesmo corpo quando o serviço está inicializado e pode aceitar consultas; 503 com `{"status":"not_ready"}` caso contrário. Pedidos/Cozinha exigem banco e schema prontos; Cardápio também exige servidor gRPC iniciado; Notificações exige consumidor conectado e Gateway configuração de auth carregada. Pedidos/Cozinha continuam disponíveis para consultas e respostas 503 de publicação pendente durante indisponibilidade de AMQP (não remover readiness só por broker indisponível). Gateway não depende de todos upstreams para ficar pronto; repassa 503 por rota afetada. Usar retry de conexão inicial, probes do PostgreSQL/RabbitMQ e logs. Readiness do PostgreSQL deve verificar conexão TCP ao servidor definitivo, após bootstrap (não apenas socket Unix do servidor temporário de inicialização); a disponibilidade de cada banco/schema é conferida pelo respectivo serviço de domínio. Readiness do RabbitMQ deve verificar que o nó aceita conexões AMQP. Não depender da ordem de inicialização do Kubernetes.

## 3. Roteiro de execução local

Pré-condições: Docker, kubectl e Minikube disponíveis; dependências de Gateway instaladas para gerar hashes no script privado. Contexto `minikube`, namespace `restaurante`. Não alterar PVCs/Secrets existentes para contornar falhas.

```powershell
minikube start --driver=docker
kubectl apply -f k8s/namespace.yaml
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/preparar-secrets.ps1
docker build -f services/pedidos/Dockerfile -t restaurante/pedidos:p1 .
minikube image load restaurante/pedidos:p1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/implantar-minikube.ps1
```

O script de Secrets reutiliza o objeto existente; não gera credenciais novas sobre PVC inicializado. No primeiro preparo, os logins e senhas são fornecidos privadamente pelo operador. O script de implantação gera os ConfigMaps de bootstrap e usa tags `p3` para Cardápio/Gateway e `p2` para Cozinha/Notificações. `-Tag` e `-TagP2` permitem selecionar tags novas; somente a renderização aplicada muda, sem editar manifests. `-SemBuild` exige as quatro imagens já construídas no Docker local, carrega-as no Minikube e não força restart de Deployments com imagem/tag inalterada. Ao reconstruir a mesma tag, executar sem `-SemBuild` para provocar rollout ou selecionar uma tag nova.

A rodada P2 executou builds separados dos quatro serviços e depois `-SemBuild` em cluster vazio; implantação e ensaio real foram aprovados. [Comandos observados, acesso privado e limites](evidencias/P2-kubernetes.md).

Em dois terminais:

```bash
kubectl -n restaurante port-forward svc/gateway 8080:8080
kubectl -n restaurante port-forward svc/notificacoes 3001:3001
```

Abrir `http://localhost:8080` (SPA servida pelo Gateway; não iniciar Vite para a demonstração). Conferir acesso direto e reload das rotas por perfil, JSON de `/config.json` e ausência de fallback HTML em erros de API. Não expor banco ou broker publicamente. Registrar comandos realmente utilizados, versões e eventuais ajustes. A aplicação deve rodar no cluster, não em Docker Compose paralelo para obter o bônus. Usar navegador no mesmo computador para esta demonstração local; para celular físico, documentar exposição autorizada e ajustar origens (não necessário para avaliar layout responsivo).

## 4. Evidências a coletar

- `kubectl -n restaurante get pods,svc,pvc` e `kubectl ... rollout status`; todos os componentes prontos.
- Logs correlacionados do pedido, gRPC, AMQP e alerta; não incluir tokens/senhas.
- Telas de garçom/cozinha/gerente e teste de nova rodada; CT-13 e CT-15.
- Reiniciar pod controladamente, verificar persistência, readiness e retomada. Uma réplica não prova disponibilidade contínua.

## 5. Limites e diagnóstico

`kubectl describe pod`, `kubectl logs deployment/<serviço>` e `kubectl get events` ajudam a diagnosticar imagens, DNS, Secrets, readiness, PVCs e falhas de conexão. Não excluir PVC para resolver problema sem avaliar perda de dados. Sem Ingress, HPA, Helm, service mesh, cluster cloud ou HA obrigatórios. Implantação local é suficiente se efetivamente demonstrada.
