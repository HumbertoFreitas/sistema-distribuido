# Cozinha — P2

Responsável: **José Humberto Clemente Freitas Filho**. Primeiro incremento local, conforme [perfil P2](../../docs/Agentes/P2-cozinha-notificacoes.md) e [contrato](../../docs/API/Contrato_API.md), §§4.4, 5 e 7.2.

## Implementado

- Validação do envelope de preparo: UUIDs, UTC explícito, inteiros nos limites, snapshot completo, itens únicos e coerência entre tipo/estado/versão.
- Início e conclusão idempotentes, retirada lógica enquanto aguarda, cancelamento ao retirar todos os itens e repetição da retirada após avanço de preparo.
- Reentrega de `pedido.criado` preserva estado, versão e retiradas; mudança de identidade ou de itens imutáveis é recusada.
- PostgreSQL: lote e itens recebidos juntos, lock de linha do lote para serializar retirada/início e estado/evento pendente gravados na mesma transação. Fila ordenada por criadoEm/ID, itens por ID; cancelados não aparecem, prontos permanecem como histórico.
- Consulta de eventos pendentes por lote em ordem de versão, preservando eventId e ocorridoEm. Nenhum evento é publicado ou marcado como entregue neste incremento.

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

## Evidência e limites

Execução em 01/12/2026 na branch `feat/p2-cozinha-notificacoes`, alterações locais sem commit: Windows/PowerShell, Python 3.14.4, dependências existentes e PostgreSQL 16 Alpine em Docker local. Com o DSN de teste definido, `python -m unittest discover -s tests -t . -v` aprovou **24 testes: 13 unitários e 11 com PostgreSQL real**, sem skips. Foram exercitados idempotência, persistência entre instâncias do repositório, duplicatas concorrentes, retirada/início concorrentes (inclusive último item), rollback por falha de outbox, integridade de recebimento, ordenação de eventos e fuso UTC.

Rastreia partes locais de RF06–RF10, RN07/RN08 e CT-04/05/06/14. Não conclui esses CT integrados. `receber()` é uma operação de persistência para o futuro consumidor AMQP; `alterar()` é uma operação de domínio/persistência para as futuras rotas. Acesso HTTP/autorização e tratamento de erros de transporte ainda não existem.

Próximos incrementos P2: API FastAPI/JWT e retirada interna autenticada; topologia/consumo/publicação RabbitMQ com confirmação, ACK após commit, 503 explícito e retry periódico serializado; Notificações e cliente Socket.IO; painel React com sessão/API comuns de P3; Dockerfiles e manifests executáveis. A aplicação ainda não oferece comando de servidor. O Dockerfile e manifest atuais continuam comentados. Nenhum broker, Gateway, Socket.IO ou cluster foi exercitado.

Persistência segue o [contexto transacional do Psycopg](https://www.psycopg.org/psycopg3/docs/basic/transactions.html) e o [lock de linha do PostgreSQL](https://www.postgresql.org/docs/16/explicit-locking.html); transações terminam antes da futura comunicação com o broker.
