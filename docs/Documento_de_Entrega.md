# Sistema de Gestão de Cozinha e Restaurante

**Universidade Federal do Ceará — Campus de Crateús**  
Ciência da Computação · Sistemas Distribuídos · Prof. Anderson Almada · 2026.2

Equipe (conforme documentos fornecidos): Cainã Farias da Silva (571482), José Humberto Clemente Freitas Filho (566061) e Railton Araújo Mororó (570404).

**Minuta de entrega — completar com código, link e evidências reais antes de submeter.**

## 1. Descrição da aplicação

O sistema informatiza o atendimento do restaurante Sabor e Arte. Garçons consultam mesas e cardápio, abrem comandas, adicionam itens e os confirmam para a cozinha. A cozinha acompanha os lotes de preparo, inicia e finaliza o trabalho; o garçom responsável recebe alerta em tempo real e registra a entrega. Novos itens podem ser enviados durante o atendimento; a conta somente encerra quando todos os itens enviados tiverem sido entregues. Gerentes mantêm mesas e produtos e consultam dados operacionais básicos. A interface proposta é uma SPA React/TypeScript responsiva com acesso autenticado por perfil.

## 2. Arquitetura da solução

![Arquitetura](Requisitos/diagrams/arquitetura.png)

Gateway serve o build estático da SPA e recebe HTTP/REST e roteia para Mesas e Pedidos, Cardápio e Cozinha. Pedidos valida produto e preço por gRPC, persiste comandas e publica `pedido.criado` no RabbitMQ. Cozinha consome o evento, controla o preparo e publica mudanças de estado. Pedidos recebe as mudanças para manter a comanda consistente; Notificações consome `pedido.pronto` e emite Socket.IO ao garçom autenticado. PostgreSQL preserva os dados de cada domínio em bancos lógicos separados, conforme baseline proposta. Kubernetes é a implantação escolhida.

## 3. Tecnologias utilizadas (planejadas; conferir versões reais)

Python/FastAPI, Node.js/TypeScript/Fastify, HTTP/REST, gRPC/Protocol Buffers, RabbitMQ/AMQP, Socket.IO/WebSocket, PostgreSQL, Docker e Kubernetes. Frontend: React + TypeScript + Vite, React Router (modo declarativo, pacote `react-router`), Tailwind CSS, shadcn/ui com Base UI, Lucide React, Axios, Socket.IO Client e Context API para sessão. Justificativas no [documento de arquitetura](Requisitos/05-arquitetura.md) e [ADRs](Requisitos/09-decisoes-arquiteturais.md).

## 4. Repositório GitHub e execução

Link: **[preencher com URL real do repositório]**.  
Versão/commit: **[preencher]**.  
Ambiente Kubernetes e instruções testadas: **[preencher após CT-13]**.

## 5. Participação dos integrantes

| Função | Integrante | Contribuições previstas | Contribuições efetivamente realizadas |
|---|---|---|---|
| P1 | A definir | Mesas, Pedidos, banco, tela React do garçom | A preencher com código/testes |
| P2 | José Humberto Clemente Freitas Filho (566061) | Cozinha, Notificações, mensageria, cliente Socket.IO e painel React | Núcleo de preparo, migração PostgreSQL, repositório transacional e testes de domínio/persistência em `services/cozinha/`; API, AMQP, Socket.IO, painel e implantação pendentes |
| P3 | A definir | Cardápio, Gateway, autenticação, base React e painel gerente, Kubernetes e liderança técnica/integração | A preencher com código/testes |

## 6. Demonstração e validação

A preencher com resultados reais (incluindo medição RNF01, recuperação RNF03 e testes de autorização): criação de comanda, validação gRPC, evento AMQP, preparo e notificação, entrega, nova rodada, encerramento, autorização e implantação efetiva. Anexar evidência de pods, serviços, PVCs e logs, sem segredos. Registrar limitações: cluster local de uma réplica, consistência eventual e ausência de alerta offline durável. Não declarar funcionalidades implementadas nem bônus antes de testar.
