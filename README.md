# Sistema de Gestão de Cozinha e Restaurante — documentação

Universidade Federal do Ceará · Campus de Crateús · Ciência da Computação · Sistemas Distribuídos (2026.2) · Prof. Anderson Almada.

Equipe identificada nos documentos: Cainã Farias da Silva, José Humberto Clemente Freitas Filho e Railton Araújo Mororó. **P2 — Cozinha e Notificações: José Humberto Clemente Freitas Filho.** P1 e P3 ainda aguardam atribuição nominal.

**Estado:** [Cozinha](services/cozinha/README.md) com domínio, PostgreSQL, API e RabbitMQ; [Notificações](services/notificacoes/README.md) com Socket.IO autenticado e cliente compartilhado; [painel React da Cozinha](frontend/src/features/cozinha/README.md) testado isoladamente. Composição frontend P3, demais telas/serviços e implantação integrada seguem pendentes. Nenhum CT integrado é declarado concluído. Kubernetes foi escolhido pela equipe. A SPA substitui as páginas HTML/JS avulsas; nenhuma tecnologia de backend é substituída.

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
| [13 — Status](docs/Requisitos/13-status.md) | Divisão de trabalho, entregáveis e pendências |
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

As regras e requisitos numerados de F4 são preservados. Decisões técnicas adicionais constituem a baseline proposta nos ADRs, com ratificação única pela equipe. Consulte a [coordenação](docs/Agentes/00-coordenacao.md) para os acordos. Não há cronograma.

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
      contexts/            # Sessão a implementar
      routes/              # Proteção de rotas a implementar
      layouts/
      hooks/
      lib/
      styles/              # Tema e estilos globais
      types/               # DTOs compartilhados
      services/            # Clientes HTTP/config/socket a implementar
services/
  pedidos/                 # Python/FastAPI, gRPC cliente, AMQP — P1
  cardapio/                # Python/FastAPI, gRPC servidor — P3
  cozinha/                 # Python/FastAPI, AMQP — P2
  gateway/                 # Node/TypeScript/Fastify — P3
  notificacoes/            # Node/TypeScript/Fastify, Socket.IO, AMQP — P2
infra/postgres/bootstrap/  # Bootstrap privado a implementar
k8s/                       # Manifests a implementar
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

Banco PostgreSQL, RabbitMQ, Docker, kubectl e Minikube são infraestrutura de execução a preparar conforme o guia Kubernetes. Esta instalação não inicia serviços nem cria cluster, usuários, credenciais, tabelas ou dados. Cozinha e Notificações têm implementação/testes locais; os demais backends têm estrutura e dependências. O painel da Cozinha existe, mas a SPA ainda não monta telas/rotas e abre vazia. Os CT-01–15 integrados dependem das implementações restantes e da integração futura.

Cozinha e Notificações têm Dockerfiles executáveis, imagens construídas/testadas localmente e manifests próprios; instruções nos READMEs dos serviços. Dockerfiles dos demais serviços ainda são preparações comentadas.

`k8s/cozinha.yaml` e `k8s/notificacoes.yaml` contêm Deployments/Services. Namespace, ConfigMap, PostgreSQL, RabbitMQ e manifests dos outros serviços continuam preparações; `secret.example.yaml` lista chaves sem valores. `infra/postgres/bootstrap/01-bancos.sql`, `infra/rabbitmq/rabbitmq.conf` e `scripts/preparar-secrets.ps1` também são comentados. A API do contexto minikube estava indisponível no dry-run; nenhum recurso foi aplicado. Testes P2 usaram bancos/broker descartáveis, sem alterar dados de demonstração.

Verificação desta preparação: o script acima concluiu a reinstalação dos três projetos npm e a instalação/verificação dos três ambientes Python. TypeScript, build e lint do frontend passaram. Imports e inicialização local dos plugins Fastify/Socket.IO, bcrypt e bibliotecas Python foram conferidos; o proto canônico foi compilado para um descritor temporário. Nenhuma dessas verificações estabelece comunicação com PostgreSQL/RabbitMQ ou comprova integração distribuída/Kubernetes. Reprodução em Linux/contêiner ainda não verificada.

## Orientação para agentes de desenvolvimento

Leia [AgentsGuiaInicial.md](AgentsGuiaInicial.md) e o [guia de coordenação](docs/Agentes/00-coordenacao.md). Os perfis P1/P2/P3 estão em `docs/Agentes/`. As instruções complementam a especificação; não confirmam ADRs pendentes nem evidências de implementação.
