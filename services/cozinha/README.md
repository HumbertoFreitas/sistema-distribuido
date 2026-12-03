# Cozinha — P2

## Correlação P2 (03/12/2026)

A aplicação configura somente o logger `cozinha` em INFO, com handler próprio e sem
propagação ao logger raiz. Drivers não são habilitados em INFO. Recebimento AMQP
(após persistência/ACK) e publicação confirmada registram `pedidoId`, `loteId`,
`eventId`, `tipo` e `versao`; a operação HTTP registra o snapshot já gravado antes
de tentar publicar. Uma linha `operacao_gravada` não comprova publicação.
Logs não incluem tokens, DSNs, nomes de produtos ou corpos de requisição.

Testes locais de observabilidade verificam INFO ativo, configuração idempotente,
correlação e ausência de credenciais em falha do publicador. O ensaio integrado
com Pedidos real está descrito no [README de Notificações](../notificacoes/README.md#ensaio-integrado-com-pedidos-real).
O ensaio integrado atual passou no Minikube em 03/12/2026, nos modos normal e de queda/retomada do RabbitMQ. Logs P2 foram observados; CT-15 completo ainda depende da correlação gRPC/consumidor P1.

## Conferência de contrato (03/12/2026)

IDs recebidos em HTTP e nos envelopes exigem UUID canônico (minúsculas e hífens),
como o cliente e Notificações já exigiam. Hexadecimal sem hífens, maiúsculas,
chaves e URN são recusados; objetos UUID internos do banco/domínio continuam
aceitos. HTTP devolve 400 VALIDATION_ERROR antes de chamar a mutação.

A suíte atual aprovou 20 testes locais, incluindo quatro testes ASGI em memória
para UUID, autenticação e erros HTTP, além dos testes de domínio e logs. As 17
integrações PostgreSQL/AMQP foram explicitamente puladas sem DSNs descartáveis;
esses novos testes não substituem os ensaios reais históricos ou o aceite integrado.

Responsável: **Humberto**. Implementação local, conforme [perfil P2](../../docs/Agentes/P2-cozinha-notificacoes.md) e [contrato](../../docs/API/Contrato_API.md), §§4.4, 5 e 7.2.

## Implementado

- Validação do envelope de preparo: UUIDs, UTC explícito, inteiros nos limites, snapshot completo, itens únicos e coerência entre tipo/estado/versão.
- Início e conclusão idempotentes, retirada lógica enquanto aguarda, cancelamento ao retirar todos os itens e repetição da retirada após avanço de preparo.
- Reentrega de `pedido.criado` preserva estado, versão e retiradas; mudança de identidade ou de itens imutáveis é recusada.
- PostgreSQL: lote e itens recebidos juntos, lock de linha do lote para serializar retirada/início e estado/evento pendente gravados na mesma transação. Fila ordenada por criadoEm/ID, itens por ID; cancelados não aparecem, prontos permanecem como histórico.
- API FastAPI: fila, início/conclusão e retirada interna; JWT HS256/perfil cozinha, segredo interno distinto e erros no envelope comum. `/health` verifica processo; `/ready` verifica banco/schema e permanece disponível com broker fora.
- Consumo real de `pedido.criado`, ACK após persistência, rejeição de inválidas e reconexão com espera. Toda a topologia canônica é declarada antes de produzir/consumir.
- Publicação persistente com publisher confirm e mandatory, marcação após confirmação e retry no início/a cada 2 s. A rotina é serializada por lote entre HTTP/retry e preserva eventId/versão; falha após commit retorna 503 explícito. Transações SQL terminam antes de acessar o broker.

## Execução local

Requer Python e dependências fixadas em `requirements.txt`; usar o ambiente exclusivo instalado por `scripts/instalar-dependencias.ps1`. Na pasta `services/cozinha/`:

```powershell
# Somente domínio; testes PostgreSQL são explicitamente pulados sem DSN.
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v
```

Para preparar o schema no banco lógico próprio, forneça `DATABASE_URL` privadamente no ambiente e execute:

```powershell
.\.venv\Scripts\python.exe -m app.infrastructure.repositorio
```

A migração `migrations/001_preparo.sql` cria as tabelas se ausentes, sem apagar dados. É a migração inicial, sem atualização automática de schemas anteriores. A criação do banco/usuário isolado é responsabilidade do bootstrap comum de P3. Não apontar para o banco de Pedidos ou Cardápio.

Para iniciar HTTP e os trabalhadores, definir privadamente `DATABASE_URL`, `AMQP_URL`, `JWT_SECRET` e `INTERNAL_SERVICE_TOKEN` (segredos distintos):

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:criar_app --factory --host 127.0.0.1 --port 8000 --workers 1
```

O serviço tenta preparar o schema ao iniciar e repete falhas sem impedir `/health`. Usar um único processo/worker. O navegador deve acessar as rotas por Gateway; exposição direta local serve ao desenvolvimento/teste.

## Teste com PostgreSQL real descartável

Requer Docker local. Comandos de exemplo usam **credencial fictícia exclusiva de teste**, banco temporário sem volume e porta restrita ao loopback; não usar credenciais de demonstração/produção. Se a porta ou nome já estiverem ocupados, escolher outro ambiente descartável, sem parar processos alheios.

```powershell
docker run --detach --rm --name restaurante-p2-postgres-test --env POSTGRES_PASSWORD=p2-teste-descartavel --env POSTGRES_DB=cozinha_teste --publish 127.0.0.1:55432:5432 postgres:16-alpine
docker exec restaurante-p2-postgres-test pg_isready -U postgres -d cozinha_teste
# Só continuar depois de aceitar conexões.
$env:COZINHA_TEST_DATABASE_URL = 'postgresql://postgres:p2-teste-descartavel@127.0.0.1:55432/cozinha_teste'
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v
Remove-Item Env:COZINHA_TEST_DATABASE_URL
docker stop restaurante-p2-postgres-test
```

Os testes só habilitam banco com `COZINHA_TEST_DATABASE_URL` explícito. Cada teste cria um schema aleatório `teste_p2_*` e o remove ao terminar; o usuário desse banco descartável precisa de permissão de criação de schema. Não usam `DATABASE_URL` da aplicação, não apagam banco nem PVC e não acessam schemas de outros serviços.

Para os testes HTTP/AMQP, manter o PostgreSQL acima ativo e acrescentar RabbitMQ exclusivo descartável:

```powershell
docker run --detach --rm --name restaurante-p2-rabbit-test --env RABBITMQ_DEFAULT_USER=p2teste --env RABBITMQ_DEFAULT_PASS=p2-teste-descartavel --publish 127.0.0.1:55672:5672 rabbitmq:4.2-alpine
docker exec restaurante-p2-rabbit-test rabbitmq-diagnostics -q check_port_connectivity
$env:COZINHA_TEST_AMQP_URL = 'amqp://p2teste:p2-teste-descartavel@127.0.0.1:55672/%2F'
# Manter COZINHA_TEST_DATABASE_URL definido e aguardar o broker aceitar conexões.
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v
Remove-Item Env:COZINHA_TEST_AMQP_URL
docker stop restaurante-p2-rabbit-test
```

Esses testes limpam as filas canônicas do broker informado. Usar somente broker exclusivo descartável, nunca o da equipe/demonstração. Fixtures publicam/consomem o contrato em processos/protocolos reais, sem implementar serviços substitutos de P1/P3.

## Evidência e limites

Execução em 01/12/2026 na branch `feat/p2-cozinha-notificacoes`, alterações locais sem commit: Windows/PowerShell, Python 3.14.4, dependências existentes e PostgreSQL 16 Alpine em Docker local. Com o DSN de teste definido, `python -m unittest discover -s tests -t . -v` aprovou **24 testes: 13 unitários e 11 com PostgreSQL real**, sem skips. Foram exercitados idempotência, persistência entre instâncias do repositório, duplicatas concorrentes, retirada/início concorrentes (inclusive último item), rollback por falha de outbox, integridade de recebimento, ordenação de eventos e fuso UTC.

Segundo incremento: a mesma suíte com os dois DSNs explícitos aprovou **30 testes sem skips**, incluindo seis testes adicionais HTTP/AMQP reais: autorização, fluxo completo de preparo, consumidores independentes de pronto, retirada interna, rejeição de inválidas, 503 após commit e retomada automática no reinício. Foi injetada ausência de binding no broker real para verificar mandatory/confirm sem marcar publicação; publicação concorrente usou a mesma rotina serializada. Pika 1.5 fixado ainda suporta BlockingConnection, com aviso de depreciação para 2.0; a implementação mantém conexões privadas por thread e processamento curto, sem atualizar dependências neste incremento.

Rastreia partes P2 de RF06-RF10, RN07/RN08 e CT-01/04/05/06/14/15. Notificações/cliente Socket.IO e o [painel React](../../frontend/src/features/cozinha/README.md) foram implementados. Após integrar P3, o painel foi conectado à sessão/API/rotas e o [fluxo real pelo Gateway](../../docs/Backend/evidencias/P2-integracao-gateway.md) passou com navegador, PostgreSQL, RabbitMQ e alertas com JWT do Gateway. Naquela rodada, o produtor Pedidos era fixture; não se tratava do fluxo completo P1.

## Imagem e manifest P2

Na raiz: `docker build -f services/cozinha/Dockerfile -t restaurante/cozinha:p2 .`. Imagem baseada em Python 3.14.4 slim-bookworm, dependências fixadas, um worker e usuário 10001. Copia somente requisitos, aplicação e migração; recebe credenciais em runtime. `k8s/cozinha.yaml` contém Deployment/Service, uma réplica/Recreate, probes e referências seletivas ao Secret do guia.

Construção Linux e readiness reais aprovadas em 01/12/2026. A imagem foi exercitada com Notificações em rede Docker descartável: fixture publica pedido.criado, REST inicia/finaliza e apenas o garçom correto recebe Socket.IO. Teste reproduzível em `services/notificacoes/tests/imagens.integration.ts`, via `npm run test:imagens` conforme README de Notificações. Não substitui demonstração Kubernetes ou integração P1/P3.

O contexto minikube existe, mas sua API local estava indisponível; dry-run não conseguiu baixar OpenAPI. Manifests preparados, sem validação pelo cluster/aplicação. P3 ainda deve entregar namespace, infraestrutura, ConfigMap/Secrets e carregar imagens no Minikube antes da integração.

Atualização de 01/12/2026 após entrega da infraestrutura P3: Cozinha e Notificações foram implantadas e validadas no Minikube junto a Gateway, Cardápio, PostgreSQL e RabbitMQ. O painel executou preparo real pelo Gateway; snapshot completo preservado após restart de Cozinha e PostgreSQL, com os mesmos PVCs. Imagens/manifests próprios foram compatíveis com a configuração comum. [Evidência e reprodução P2 no cluster](../../docs/Backend/evidencias/P2-kubernetes.md). O registro anterior descreve a tentativa inicial. Pedidos e painel do garçom já estão no código atual; [P1 registra um ensaio integrado anterior](../../docs/Backend/evidencias/P1-pedidos.md). Em 03/12/2026, a combinação atual passou no ensaio integrado normal e com queda/retomada do RabbitMQ, no fluxo real pela interface e em três corridas retirada/início; snapshots completos de Pedidos/Cozinha sobreviveram a restart com lote em preparo. Evidências desta rodada permanecem no pacote local de entrega, fora do Git. CT-14 não cobre todas as injeções; correlação completa CT-15 e aceite da equipe seguem pendentes. A primeira inclusão gRPC após início/restart de Pedidos apresentou timeout, com sucesso posterior; investigação depende de P1/P3.

## Recuperação e persistência após crash

[Ensaio operacional P2 aprovado](../../docs/Backend/evidencias/P2-recuperacao.md): retorno automático após queda real do RabbitMQ com os serviços ligados e preservação de fila/itens/versões/outbox após SIGKILL da Cozinha, inclusive com broker indisponível durante a partida. Os eventos mantiveram seus IDs, timestamps e payloads; o retry drenou pendências sem repetir HTTP. Banco e Notificações não foram reiniciados para mascarar as falhas.

Reprodução em um comando na pasta `services/notificacoes/`: `npm.cmd run test:recuperacao`. A suíte constrói ambas imagens e gerencia recursos Docker exclusivos/descartáveis com proteção por nome e label, sem variáveis de demonstração. O resultado é o recorte P2 em Docker; não conclui a implantação Kubernetes ou o fluxo P1/P3.

Persistência segue o [contexto transacional do Psycopg](https://www.psycopg.org/psycopg3/docs/basic/transactions.html) e o [lock de linha do PostgreSQL](https://www.postgresql.org/docs/16/explicit-locking.html); transações terminam antes da futura comunicação com o broker.
