# P2 — recuperação do RabbitMQ e reinício da Cozinha

**Resultado: aprovado no ambiente Docker local.** Execução em 01/12/2026, 12:26–12:27 (America/Sao_Paulo), Docker 29.9.3, com imagens reconstruídas das fontes atuais. Serviços: Cozinha/Python 3.14.4 e Notificações/Node 24.15.0; dependências PostgreSQL 16 Alpine e RabbitMQ 4.2 Alpine. IDs das imagens e verificações estruturadas no [relatório JSON sanitizado](P2-recuperacao.json).

Fonte dos serviços: branch `feat/p2-cozinha-notificacoes`, implementação até `acf4dfa`; suíte operacional e comando npm acrescentados nesta entrega. Nenhum código de produção precisou ser alterado para passar os cenários.

## Reprodução

Requer Docker local em execução com contêineres Linux e as dependências Node do serviço instaladas. Em `services/notificacoes/`:

```powershell
npm.cmd ci
npm.cmd run test:recuperacao
```

O comando constrói as imagens atuais, cria uma rede, dois volumes e quatro contêineres exclusivos, gera credenciais efêmeras e publica portas aleatórias somente em loopback. Nenhuma variável privada precisa ser fornecida. O teste recusa daemon remoto e não depende de serviços da equipe já ligados. É uma suíte explícita; não faz parte do `npm test` comum.

No final, inclusive em falha, remove somente os contêineres/rede/volumes da execução após conferir prefixo e label de propriedade. Não usa prune, não exclui PVC, não aplica Kubernetes e não altera bancos da equipe. Imagens/cache de build permanecem locais. Relatório de cada execução: `test-results/p2-recuperacao/<execucao>.json`, ignorado pelo Git; este documento preserva a execução aprovada.

## Cenários observados

| Cenário | Resultado e verificações |
|---|---|
| RabbitMQ parado e iniciado com serviços ligados | Aprovado. Cozinha manteve health/readiness e consultas; Notificações manteve health, informou readiness 503 e conservou os dois sockets. Cinco eventos de dois lotes ficaram persistidos após HTTP 503, com mensagem explícita de commit/publicação pendente. O retorno do broker drenou a outbox sem repetir HTTP nem reiniciar Cozinha/Notificações. Dois eventos já enfileirados antes da queda também foram preservados. Um novo lote completou preparo e alerta após a recuperação, provando retomada dos consumidores. |
| SIGKILL da Cozinha com broker disponível | Aprovado. Saída 137 confirmada; PostgreSQL continuou rodando. Fila, versões e retirada lógica permaneceram iguais após iniciar o mesmo contêiner. Durante a parada foram publicados lote novo e duplicatas; após a partida houve uma única entrada lógica, sem resetar estado/itens do lote anterior. |
| SIGKILL da Cozinha com broker fora e outbox pendente | Aprovado. Cinco eventos pendentes de lotes distintos foram preservados, com igualdade dos snapshots e de todos os registros do banco antes/depois do crash. A Cozinha voltou a responder ready mesmo sem broker; cancelamento e retiradas também sobreviveram. Ao restabelecer RabbitMQ, os eventos originais foram enviados automaticamente, sem novo POST/DELETE. Repetições deliberadas posteriores não criaram versão, evento ou publicação extra. |

Em todos os envios, o consumidor de teste conferiu o envelope completo contra o payload persistido: eventId, ocorridoEm, lote/pedido/garçom, itens, estado e versão. A ordem por lote foi preservada. Os alertas tinham o payload contratual e chegaram apenas ao garçom responsável; o segundo garçom não recebeu alertas. Os sockets não foram reconectados para mascarar reinício do servidor de Notificações.

A verificação admite reentregas com o mesmo eventId, conforme a garantia de pelo menos uma entrega do protocolo; não declara exatamente uma vez. A ausência de efeitos duplicados é verificada na persistência, na idempotência das operações e nos snapshots. A suíte não promete alertas offline.

## Tempos e limpeza

- Retomada observada do broker até drenagem da outbox: **8,784 s**.
- Indisponibilidade observada entre SIGKILL e readiness da Cozinha no primeiro reinício: **2,434 s**, incluindo a publicação deliberada enquanto o consumidor estava offline.
- Partida da Cozinha com broker ainda indisponível: **1,858 s**.
- Suíte completa aprovada em aproximadamente **86 s**, com zero skips e código de saída 0.
- Verificação posterior: **zero contêineres, volumes ou redes** com a label da suíte; nenhum recurso da equipe foi removido.

São amostras locais de recuperação, sem promessa de SLA, desempenho no cluster ou disponibilidade de produção.

## Correção do ambiente de teste

A primeira execução encontrou porta externa obsoleta na fixture: neste Docker, `stop`/`start` muda a porta efêmera publicada. Um contêiner mínimo reproduziu a mudança. O helper passou a consultar a porta novamente após cada `start`; a execução completa acima validou essa correção. DNS e portas internas dos serviços permaneceram os mesmos; não foi necessário reiniciá-los para recuperar o broker. As atribuições de porta estão registradas no JSON, sem DSNs/credenciais.

## Alcance do aceite

Encerra os **dois cenários operacionais solicitados no recorte P2/Docker**, com ensaio adicional de crash durante publicação pendente. Corresponde às partes P2 de CT-13/14 e ao transporte HTTP/AMQP/Socket.IO relacionado ao CT-15. Fixtures assinam tokens, produzem eventos iniciais e leem a fila de status; não substituem Gateway/Pedidos na demonstração oficial.

CT-13 completo continua dependente da implantação Kubernetes/PVCs e dos demais serviços. Projeção/fechamento de Pedidos, gRPC e fluxo completo P1/P3 não foram executados aqui. Alterações futuras nos serviços devem executar novamente a suíte; os cenários atuais ficam documentados e reproduzíveis.

Referências de execução: [start/stop e dados do contêiner](https://docs.docker.com/reference/cli/docker/container/run/) e [persistência em volumes](https://docs.docker.com/engine/storage/volumes/).
