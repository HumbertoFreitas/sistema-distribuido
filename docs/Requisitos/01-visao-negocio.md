# Visão de Negócio

## Contexto

O restaurante Sabor e Arte registra pedidos manualmente e os encaminha à cozinha. O sistema centraliza o atendimento por mesa, a preparação dos itens e o aviso de conclusão ao garçom, mantendo responsabilidades em serviços distribuídos (F2–F4).

## Objetivos

| ID | Objetivo | Indicador de aceite (não medido) |
|---|---|---|
| O1 | Registrar pedidos sem ambiguidade | Mesa, responsável, itens e quantidades identificados |
| O2 | Automatizar envio à cozinha | Pedido confirmado aparece na fila sem redigitação |
| O3 | Acompanhar o preparo | Estados atualizados; pedido pronto gera alerta ao garçom certo |
| O4 | Permitir novas rodadas de itens | Itens já enviados não são reenviados; encerramento exige entrega |
| O5 | Demonstrar sistemas distribuídos | REST, gRPC, RabbitMQ e Socket.IO exercitados em Kubernetes |
| O6 | Facilitar operação | Consultas principais em até 2 s em condições normais de teste (RNF01) |

## Escopo

### Incluído

- Login de funcionários predefinidos e autorização por perfil; consulta e manutenção de mesas e produtos.
- Comanda aberta por mesa, responsável, inclusão/remoção, confirmação, novas rodadas, entrega e fechamento.
- Fila da cozinha, início e conclusão do preparo; alerta em tempo real ao garçom responsável.
- Uma interface web responsiva com telas por perfil; gerente consulta resumo básico de comandas e encerra contas quando autorizado.
- Microsserviços, PostgreSQL, RabbitMQ, gRPC, REST, Socket.IO e implantação Kubernetes local.

### Fora do escopo

Aplicativo nativo, pedidos externos/delivery, pagamento eletrônico, emissão fiscal, estoque detalhado, gestão de pessoal, cadastro público, recuperação de senha, métricas gerenciais avançadas, cluster de produção altamente disponível, balanceamento manual e observabilidade corporativa.

## Perfis de usuário

| Perfil | Principais permissões |
|---|---|
| Garçom | Consultar mesas/cardápio; abrir e operar suas comandas; receber alertas; entregar e encerrar |
| Cozinha | Consultar fila e iniciar/finalizar lotes confirmados |
| Gerente | Manter mesas/produtos, consultar comandas e resumo, encerrar contas respeitando RN10 |

## Premissas e restrições

- Projeto acadêmico local; um cluster e uma réplica por serviço são suficientes para a demonstração. Não prometer alta disponibilidade ou escalabilidade testadas.
- F1 exige no mínimo três tecnologias; preservam-se as quatro previstas em F2–F3. F4 detalha requisitos do restaurante, adotados como escopo funcional.
- Usuários de demonstração predefinidos; credenciais e segredos fora do Git. Valores em centavos, horários em UTC.
- Nenhuma operação exige edição de código por usuários. Todos os componentes devem rodar no cluster durante a demonstração.

## Questões de ratificação (baseline proposta)

| ID | Questão | Proposta de resolução |
|---|---|---|
| Q1 | Quem assume P1, P2 e P3? | P2: José Humberto Clemente Freitas Filho, confirmado pelo integrante; P1/P3 pendentes. Registro no documento de entrega |
| Q2 | RF06 permite remover item ainda não preparado; cenário menciona remoção antes da confirmação | Para cobrir a redação mais ampla, permitir também retirada de item já confirmado enquanto lote ainda aguarda preparo, mediante validação atômica da Cozinha. Se a equipe optar por restringir a rascunhos, confirmar com professor e atualizar RF06 |
| Q3 | Como preservar cardápio e fila após reinício? | Um PostgreSQL com bancos lógicos separados por serviço, sem acesso cruzado (ADR-004) |
| Q4 | Como implantar Kubernetes localmente? | Minikube como baseline; confirmar ambiente, imagens e comandos efetivamente testados |
| Q5 | Como expor notificações? | Segundo port-forward local para Socket.IO, independente do Gateway REST; atualizar diagrama se mudar |

## Glossário

| Termo | Definição |
|---|---|
| Pedido/comanda | Atendimento aberto de uma mesa; pode conter várias rodadas |
| Lote de preparo | Conjunto de itens novos enviados juntos à cozinha |
| Item | Produto, quantidade e preço unitário fixado no momento da inclusão |
| Evento | Mensagem de mudança de estado publicada no RabbitMQ |
| Gateway | Entrada HTTP da aplicação; autenticação e roteamento |
| Idempotência | Repetir a mesma operação/mensagem sem criar novo efeito de negócio |
