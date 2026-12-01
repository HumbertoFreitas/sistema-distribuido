# Arquitetura

## 1. Visão geral

Cinco processos de backend independentes: Gateway, Mesas e Pedidos, Cardápio, Cozinha e Notificações. SPA React/TypeScript responsiva, compilada pelo Vite e servida pelo Gateway; PostgreSQL e RabbitMQ como infraestrutura. Cada serviço é executado em contêiner próprio. Base: F2/F3; complementos documentados nos ADRs, ainda não verificados no código.

## 2. Contexto (C4 L1)

```mermaid
flowchart LR
 G[Garçom] --> S[Sistema de restaurante]
 C[Cozinha] --> S
 M[Gerente] --> S
 S --> G
```

## 3. Contêineres e comunicação (C4 L2)

![Arquitetura proposta](diagrams/arquitetura.png)
[fonte editável](diagrams/arquitetura.dot)

| Origem → destino | Tecnologia | Objetivo |
|---|---|---|
| Navegador → Gateway | HTTP/REST | Login, mesas, pedidos, cardápio, fila e gerência |
| Gateway → Pedidos/Cardápio/Cozinha | HTTP/REST | Roteamento para serviço responsável |
| Pedidos → Cardápio | gRPC/Protobuf | Validar produto e obter preço |
| Pedidos → RabbitMQ → Cozinha | AMQP | `pedido.criado` (lote confirmado) |
| Cozinha → RabbitMQ → Pedidos | AMQP | `pedido.em_preparacao`, `pedido.pronto`, `pedido.itens_atualizados` (sincronização) |
| Cozinha → RabbitMQ → Notificações | AMQP | `pedido.pronto` |
| Pedidos → Cozinha | REST interno | Retirar item de lote que ainda aguarda (Q2) |
| Notificações → navegador do garçom | Socket.IO, transporte WebSocket | Alerta direcionado em tempo real |
| Serviços de domínio → seus bancos | PostgreSQL | Persistência exclusiva de seu domínio |

REST, gRPC e RabbitMQ satisfazem as três tecnologias exigidas em F1 mesmo se Socket.IO não for contado como sockets; o quarto mecanismo permanece no escopo. Gateway não publica eventos de negócio. A validação gRPC não será substituída por chamada REST direta. A cozinha não busca rascunhos de Pedidos; a confirmação é o evento que libera a fila. WebSocket é canal de alerta, não fonte de verdade do estado. As telas de garçom/cozinha consultam REST periodicamente (3 s enquanto visíveis) para refletir a consistência eventual, inclusive sem alerta.

## 4. Componentes (C4 L3) e responsabilidades

| Serviço | Responsável | Componentes propostos | Dados |
|---|---|---|---|
| Mesas e Pedidos | P1 | FastAPI, regras de comanda, cliente gRPC, produtor/consumidor AMQP | mesas, pedidos, itens, lotes, eventos pendentes |
| Cardápio | P3 | FastAPI REST + servidor gRPC | produtos |
| Cozinha | P2 | FastAPI, fila, consumidor AMQP, produtor de estado | lotes, itens de preparo, eventos pendentes |
| Notificações | P2 | Fastify/Node.js/TypeScript, consumidor AMQP e Socket.IO | conexões em memória, sem dados duráveis próprios |
| API Gateway | P3 | Fastify, autenticação, rotas proxy, build estático React e fallback SPA | credenciais de demonstração com hash bcrypt em Secret/configuração privada |

P1 implementa tela do garçom; P2 painel de cozinha e cliente de alertas junto a P1; P3 login, navegação e painel gerente. Cada serviço mantém suas regras no servidor, não no navegador.

## 5. Stack

A organização interna da SPA segue a [ADR-011](09-decisoes-arquiteturais.md#adr-011-organização-do-frontend-por-features): `frontend/src/features/{auth,garcom,cozinha,gerente}/` concentra funcionalidades; `shared/` reúne recursos transversais e `composition/` integra rotas e providers. `App.tsx` permanece enxuto. A sessão fica em `shared`, enquanto a tela de login e seus elementos privados ficam em `features/auth/`. Componentes gerados pelo shadcn ficam em `shared/components/ui/`; componentes próprios compartilhados ficam em `shared/components/`.

Imports seguem `App → composition → features → shared`; a composição também pode consumir `shared`. Features integram-se pela composição, sem importar detalhes internos umas das outras. `shared` permanece independente das features e da composição; serviços de dados são independentes da UI. Essa organização mantém uma única aplicação e um único build frontend, sem alterar os cinco serviços nem os contratos REST/gRPC/AMQP/Socket.IO. Convenções e caminhos detalhados no [README do frontend](../../frontend/README.md#organização-por-features).

Python + FastAPI nos três serviços de domínio; Node.js/TypeScript + Fastify na borda; Socket.IO para notificações; grpcio/protobuf, cliente AMQP Python (pika ou equivalente) e amqplib em Node; PostgreSQL e RabbitMQ; React + TypeScript + Vite, React Router (modo declarativo, pacote `react-router`), Tailwind CSS, shadcn/ui com Base UI, Lucide React, Axios, Socket.IO Client e Context API para sessão; Docker para imagens, Kubernetes para implantação. Versões fixar após testes (ver [stack de interface](../Backend/Definicao_e_Justificativa_da_Stack_de_Interface.md)). O build estático fica na imagem do Gateway, sem microsserviço adicional; `/config.json` fornece somente configuração pública de socket, e a API permanece na mesma origem. Ver contrato §7.3 e guia Kubernetes.

## 6. Segurança

JWT HS256 com `sub`, `role` e `exp`; segredo compartilhado apenas entre serviços que validam o token, fornecido por Kubernetes Secret. Perfil/posse verificados no serviço de domínio; Gateway também filtra rotas. Tokens e hashes não aparecem em logs. Socket autentica no handshake e entra na sala derivada do `sub`, nunca em sala escolhida livremente pelo cliente. Endpoints internos não expostos pelo Gateway. gRPC/AMQP restritos ao cluster; credenciais de broker/banco via Secret. Local: sem promessa de TLS ou isolamento de produção; não expor portas públicas.

## 7. Dados e consistência

Uma instância PostgreSQL com bancos lógicos `pedidos`, `cardapio`, `cozinha`, credenciais independentes. Isso amplia F2 (que só explicita Pedidos) para preservar dados sem criar três instâncias. Não usar joins entre serviços. O preço/descrição do produto é copiado para o item; Cozinha recebe snapshot dos itens. Pedidos é fonte do atendimento e entrega; Cozinha é autoridade da fase de preparo. Estado de Pedidos é atualizado por eventos versionados. Ver modelo e contrato.

## 8. Mensageria

Exchange topic durável `restaurante.eventos`; filas duráveis `cozinha.pedidos`, `pedidos.status` e `notificacoes.prontos`. Declarar exchange, filas e bindings idempotentemente antes de publicar/consumir (inclusive quando consumidores ainda não iniciaram). Mensagens persistentes, confirmação do publicador, ack após efeito persistido; reentregas são possíveis. Cada operação grava estado e evento pendente juntos no banco do produtor; publicação imediata após commit; se falhar, retorna erro explícito e reenvio por repetição da mesma operação (com mesmo eventId) e retomada dos pendentes ao iniciar e por laço periódico simples; detalhes normativos no contrato seção 7. Não é garantia de exatamente uma vez nem entrega offline de socket. Consumo usa lote/versão para idempotência; erro transitório permite reentrega, mensagem inválida deve ser registrada e rejeitada sem loop infinito.

## 9. Implantação Kubernetes (escolha confirmada)

Namespace `restaurante`; Deployments de gateway, pedidos, cardapio, cozinha, notificacoes, postgres e rabbitmq com uma réplica e estratégia Recreate; um worker por serviço de aplicação; Services ClusterIP para DNS interno. PVC para PostgreSQL e RabbitMQ; ConfigMaps para configuração não sensível e Secrets para credenciais. Probes HTTP `/health` (liveness) e `/ready` (readiness) nos serviços web e checks dos componentes de infraestrutura; readiness segue critérios do guia Kubernetes (banco/schema nos serviços de domínio; broker indisponível não impede consultas de Pedidos/Cozinha), liveness não deve reiniciar um serviço só porque o broker está indisponível. Exposição local por port-forward do Gateway e Notificações; nenhum banco/broker exposto ao navegador. Ver [guia de implantação](../Backend/Implantacao_Kubernetes.md). Os manifests e imagens são entregáveis a implementar e testar, não arquivos já existentes.

## 10. Observabilidade, escalabilidade e recuperação

Logs básicos com serviço, pedidoId, loteId e eventId; não registrar segredos. Evidenciar execução com `kubectl get pods,svc,pvc` e logs correlacionados. Não incluir tracing, HPA, HA, backup automático ou recuperação de desastre de produção. Reinício controlado e PVC devem ser testados; limitações de uma réplica e alerta offline constam do relatório.
