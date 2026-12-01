# Requisitos

Prioridade MoSCoW: Must = obrigatório no escopo funcional adotado. Situação de todos os requisitos: **Pendente de verificação integrada**. O núcleo inicial de Cozinha possui testes locais de domínio/persistência, conforme [status](13-status.md); isso não conclui os requisitos ou CTs completos. Identificadores RF01–RF17 e RNF01–RNF04 seguem F4. Critérios abaixo são a operacionalização proposta.

## Requisitos funcionais

| ID | Requisito | Prioridade | Responsável | Situação |
|---|---|---|---|---|
| RF01 | Autenticar funcionário | Must | P3 | Pendente |
| RF02 | Consultar mesas | Must | P1 | Pendente |
| RF03 | Abrir pedido | Must | P1 | Pendente |
| RF04 | Consultar cardápio | Must | P3 | Pendente |
| RF05 | Adicionar item ao pedido | Must | P1 | Pendente |
| RF06 | Remover item do pedido | Must | P1 + P2 | Pendente |
| RF07 | Enviar pedido à cozinha | Must | P1 + P2 | Pendente |
| RF08 | Consultar pedidos pendentes | Must | P2 | Pendente |
| RF09 | Iniciar preparação | Must | P2 | Pendente |
| RF10 | Finalizar preparação | Must | P2 | Pendente |
| RF11 | Notificar garçom | Must | P2 | Pendente |
| RF12 | Registrar entrega à mesa | Must | P1 | Pendente |
| RF13 | Adicionar novos itens | Must | P1 | Pendente |
| RF14 | Consultar pedido da mesa | Must | P1 | Pendente |
| RF15 | Encerrar pedido | Must | P1 (API), P3 (gerente) | Pendente |
| RF16 | Manter produtos | Must | P3 | Pendente |
| RF17 | Manter mesas | Must | P1 (API), P3 (gerente) | Pendente |

### RF01: Autenticar funcionário

**Responsável:** P3. **Rastreabilidade:** UC-01; CT-01.

```gherkin
# language: pt
Funcionalidade: Autenticar funcionário
  Cenário: Aceite de RF01
    Dado um funcionário com credenciais válidas
    Quando informa login e senha
    Então recebe token e acesso ao perfil; credencial inválida retorna 401
```

### RF02: Consultar mesas

**Responsável:** P1. **Rastreabilidade:** UC-02; CT-02.

```gherkin
# language: pt
Funcionalidade: Consultar mesas
  Cenário: Aceite de RF02
    Dado mesas cadastradas, uma com comanda aberta
    Quando garçom consulta as mesas
    Então visualiza situação livre/ocupada
```

### RF03: Abrir pedido

**Responsável:** P1. **Rastreabilidade:** UC-02; CT-02.

```gherkin
# language: pt
Funcionalidade: Abrir pedido
  Cenário: Aceite de RF03
    Dado uma mesa livre e garçom autenticado
    Quando abre a comanda
    Então registra mesa e responsável; segunda abertura simultânea é recusada
```

### RF04: Consultar cardápio

**Responsável:** P3. **Rastreabilidade:** UC-03; CT-03.

```gherkin
# language: pt
Funcionalidade: Consultar cardápio
  Cenário: Aceite de RF04
    Dado produtos disponíveis e indisponíveis
    Quando garçom consulta o cardápio
    Então recebe apenas produtos disponíveis com preços
```

### RF05: Adicionar item ao pedido

**Responsável:** P1. **Rastreabilidade:** UC-03; CT-03.

```gherkin
# language: pt
Funcionalidade: Adicionar item ao pedido
  Cenário: Aceite de RF05
    Dado comanda aberta e produto disponível
    Quando garçom informa produto e quantidade positiva
    Então Pedidos consulta Cardápio por gRPC e grava o preço retornado
```

### RF06: Remover item do pedido

**Responsável:** P1 + P2. **Rastreabilidade:** UC-03; CT-04.

```gherkin
# language: pt
Funcionalidade: Remover item do pedido
  Cenário: Aceite de RF06
    Dado item em rascunho ou lote aguardando preparo
    Quando garçom solicita remoção
    Então retira o item; se o preparo começou, recusa com 409
```

### RF07: Enviar pedido à cozinha

**Responsável:** P1 + P2. **Rastreabilidade:** UC-04; CT-05.

```gherkin
# language: pt
Funcionalidade: Enviar pedido à cozinha
  Cenário: Aceite de RF07
    Dado comanda aberta com itens novos
    Quando garçom confirma
    Então cria lote e publica pedido.criado; cozinha recebe uma única entrada lógica
```

### RF08: Consultar pedidos pendentes

**Responsável:** P2. **Rastreabilidade:** UC-05; CT-05.

```gherkin
# language: pt
Funcionalidade: Consultar pedidos pendentes
  Cenário: Aceite de RF08
    Dado existem lotes confirmados e itens em rascunho
    Quando cozinha consulta a fila
    Então visualiza apenas lotes confirmados
```

### RF09: Iniciar preparação

**Responsável:** P2. **Rastreabilidade:** UC-05; CT-06.

```gherkin
# language: pt
Funcionalidade: Iniciar preparação
  Cenário: Aceite de RF09
    Dado lote aguardando
    Quando cozinha inicia
    Então estado passa a em_preparacao e evento atualiza Pedidos
```

### RF10: Finalizar preparação

**Responsável:** P2. **Rastreabilidade:** UC-05; CT-06.

```gherkin
# language: pt
Funcionalidade: Finalizar preparação
  Cenário: Aceite de RF10
    Dado lote em preparação
    Quando cozinha finaliza
    Então estado passa a pronto e publica pedido.pronto
```

### RF11: Notificar garçom

**Responsável:** P2. **Rastreabilidade:** UC-06; CT-07.

```gherkin
# language: pt
Funcionalidade: Notificar garçom
  Cenário: Aceite de RF11
    Dado dois garçons conectados e um lote pronto
    Quando Notificações consome pedido.pronto
    Então somente o responsável recebe o alerta
```

### RF12: Registrar entrega à mesa

**Responsável:** P1. **Rastreabilidade:** UC-07; CT-08.

```gherkin
# language: pt
Funcionalidade: Registrar entrega à mesa
  Cenário: Aceite de RF12
    Dado lote pronto de comanda própria
    Quando garçom registra entrega
    Então lote passa a entregue; lote não pronto é recusado
```

### RF13: Adicionar novos itens

**Responsável:** P1. **Rastreabilidade:** UC-08; CT-09.

```gherkin
# language: pt
Funcionalidade: Adicionar novos itens
  Cenário: Aceite de RF13
    Dado comanda aberta com lote anterior entregue
    Quando garçom adiciona novos itens e confirma
    Então novo lote contém apenas os itens novos
```

### RF14: Consultar pedido da mesa

**Responsável:** P1. **Rastreabilidade:** UC-02; CT-02.

```gherkin
# language: pt
Funcionalidade: Consultar pedido da mesa
  Cenário: Aceite de RF14
    Dado comanda existente
    Quando garçom responsável consulta
    Então recebe itens, lotes, estados e total
```

### RF15: Encerrar pedido

**Responsável:** P1 (API e garçom), P3 (interface gerente). **Rastreabilidade:** UC-07; CT-08.

```gherkin
# language: pt
Funcionalidade: Encerrar pedido
  Cenário: Aceite de RF15
    Dado todos os lotes ativos entregues e nenhum item pendente
    Quando garçom ou gerente encerra
    Então comanda finalizada libera a mesa; se pendente retorna 409
```

### RF16: Manter produtos

**Responsável:** P3. **Rastreabilidade:** UC-09; CT-10.

```gherkin
# language: pt
Funcionalidade: Manter produtos
  Cenário: Aceite de RF16
    Dado gerente autenticado
    Quando cadastra, consulta, altera ou remove produto
    Então catálogo reflete a operação sem alterar preços de itens históricos
```

### RF17: Manter mesas

**Responsável:** P1 (API), P3 (interface gerente). **Rastreabilidade:** UC-10; CT-10.

```gherkin
# language: pt
Funcionalidade: Manter mesas
  Cenário: Aceite de RF17
    Dado gerente autenticado
    Quando mantém cadastro de mesas
    Então mesa ocupada não pode ser desativada ou renumerada; histórico preservado
```

## Requisitos não funcionais (F4)

| ID | Requisito | Critério de aceite proposto | Responsável | Teste |
|---|---|---|---|---|
| RNF01 | Desempenho | Consultas de mesas, cardápio e fila em até 2 s em cenário normal local; registrar amostra e ambiente | P1–P3 | CT-12 |
| RNF02 | Usabilidade | Garçom opera a interface responsiva em celular ou viewport móvel, sem rolagem horizontal obrigatória | P1/P3 | CT-11 |
| RNF03 | Disponibilidade | Serviços disponíveis durante a sessão de demonstração; verificar retomada após reinício controlado e preservar dados persistidos; não implica SLA de produção | P3 e donos | CT-13 |
| RNF04 | Segurança | Rotas e sockets protegidos, perfis validados no servidor; sem acesso a comandas de outro garçom | P1–P3 | CT-01, CT-07 |

## Requisitos técnicos da disciplina (F1)

| ID | Requisito | Evidência exigida |
|---|---|---|
| SD01 | Microsserviços independentes | Pods/serviços e contratos com responsabilidades distintas |
| SD02 | Pelo menos três tecnologias de comunicação | Demonstração efetiva de HTTP/REST, gRPC e RabbitMQ; Socket.IO é o quarto mecanismo da arquitetura |
| SD03 | Implantação | Kubernetes escolhido; todos os componentes executados no cluster, não apenas YAML entregue |
| SD04 | Integração funcional | Fluxo completo com dados e mensagens reais |
| SD05 | Entrega e participação | Documento, link GitHub, código, arquivos de execução, contribuições e arguição dos três membros |

Bônus de 0,5 em SD03 depende de implantação efetiva, conforme F1. Não há promessa de nota.
