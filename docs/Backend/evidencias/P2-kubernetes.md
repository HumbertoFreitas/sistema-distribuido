# P2 — Cozinha e Notificações no Minikube

Verificado em 01/12/2026 na branch `feat/p2-integracao-gateway`, após fast-forward com a infraestrutura P3 de `origin/main`. Código dos serviços P2 e contratos preservados. A validação usa o contexto local `minikube`, namespace `restaurante`.

## Ambiente e implantação observados

- Windows/PowerShell, Docker Server 29.9.3, Minikube v1.39.0 (driver Docker), Kubernetes v1.37.0 e containerd 2.3.4.
- O perfil existente não tinha contêiner Minikube. `minikube start --driver=docker` iniciou o cluster; namespace/Secret/PVC do restaurante estavam ausentes. Não houve remoção de dados, PVC ou cluster.
- Configuração privada gerada localmente com contas `garcom1`, `garcom2`, `cozinha` e `gerente`, UUIDs seed canônicos e senhas aleatórias. Senhas de acesso ficam somente em `.secrets/acessos-minikube.json`, ignorado pelo Git/Docker. Segredos de serviço ficam no Secret do cluster. Não reutilizar credenciais deste computador em outros ambientes.
- Imagens atuais construídas na raiz com `docker build -f services/<servico>/Dockerfile -t restaurante/<servico>:<tag> .`: Cardápio/Gateway `p3`, Cozinha/Notificações `p2`. O build Gateway incluiu typecheck/build da SPA atual e compilação do serviço.
- `scripts/implantar-minikube.ps1 -SemBuild` carregou as quatro imagens no Minikube, criou ConfigMaps de bootstrap e aplicou a infraestrutura/serviços. O script agora também constrói/carrega P2 quando executado sem `-SemBuild`, permite `-TagP2` (padrão `p2`) e exige contexto `minikube`. `-Tag` continua controlando Cardápio/Gateway (padrão `p3`).
- Rollouts aprovados: PostgreSQL, RabbitMQ, Cardápio, Gateway, Cozinha e Notificações. Seis pods `1/1 Running` e PVCs `postgres-data`/`rabbitmq-data` `Bound`. O manifest Pedidos continua placeholder e foi explicitamente ignorado pelo script.

Não foram alterados manifests próprios P2: os nomes/chaves de Secret/ConfigMap, DNS, JWT e origem Socket.IO existentes foram compatíveis com a infraestrutura P3.

## Ensaio real aprovado

Com os dois port-forwards abaixo ativos, executado em `services/notificacoes/`: `npm.cmd run test:kubernetes`. Resultado: **um cenário aprovado, zero skips**, sem interceptação de API no navegador.

1. Confere os seis pods Ready e os dois PVCs Bound.
2. Dois clientes Socket.IO de teste autenticam com JWTs reais emitidos pelo Gateway. O Gateway atende no pod, incluindo build SPA e `/api/auth/me`.
3. Uma fixture identificada publica `pedido.criado` no RabbitMQ do cluster, executando Pika no pod Cozinha sem exportar DSN. Somente o produtor Pedidos é substituído. O lote usa mesa de teste aleatória na faixa 90000–99998 e item `Ensaio Kubernetes P2 — Baião de dois`.
4. Chromium acessa `/cozinha`, autentica pelo formulário, consulta a fila e restaura sessão após reload direto da rota. Inicia e finaliza o lote pelo Gateway; consulta REST confirma `pronto`, versão 2.
5. Notificações emite `pedido.pronto` somente ao garçom responsável; o segundo cliente conectado não recebe o evento.
6. Reinicia controladamente `deployment/cozinha`, aguarda rollout/readiness e compara o snapshot completo. Repete com `deployment/postgres`; estado, itens, IDs, versão e datas permanecem iguais. Os UIDs dos dois PVCs permanecem iguais e Bound, sem exclusão de volumes.
7. Recarrega a SPA, confere 360 px sem overflow horizontal, registra captura e faz logout. Zero erros JavaScript observados.

Capturas desktop 1920×1080 e móvel 360×800 foram inspecionadas. [Resultado sanitizado](P2-kubernetes.json) e [recursos/imagens/UIDs observados](P2-kubernetes-recursos.json). PNGs locais em `test-results/p2-kubernetes/`.

Também aprovadas checagens de sintaxe do script PowerShell, `node --check` do ensaio e `git diff --check`. O código frontend não foi alterado nesta etapa; os testes anteriores de composição permanecem na evidência Gateway.

## Acesso manual e reprodução

O cluster e os port-forwards foram mantidos para inspeção local. Abrir **http://localhost:8080**, escolher login `cozinha` e consultar sua senha no arquivo privado deste computador. Não há senha pública/padrão. Sem Pedidos, o lote finalizado pelo ensaio aparece no histórico; novas comandas reais dependem de P1.

Para reabrir o acesso quando os encaminhamentos forem encerrados, manter dois terminais:

```powershell
kubectl --context=minikube -n restaurante port-forward svc/gateway 8080:8080 --address=localhost
```

```powershell
kubectl --context=minikube -n restaurante port-forward svc/notificacoes 3001:3001 --address=localhost
```

Para reproduzir o ensaio, manter contas privadas conhecidas e o ambiente implantado. O arquivo indicado em `P2_K8S_CREDENTIALS`, ou por padrão `.secrets/acessos-minikube.json`, deve conter `{ "usuarios": [{ "id": "UUID", "login": "...", "role": "cozinha|garcom", "senha": "..." }] }`, com uma cozinha e dois garçons correspondentes ao Secret existente. Não sobrescrever Secrets nem rotacionar credenciais de PVCs para executar testes.

```powershell
Push-Location services/notificacoes
npm.cmd run test:kubernetes
Pop-Location
```

O ensaio reinicia Cozinha/PostgreSQL e deixa um lote sintético identificado para inspeção; executar em ambiente local de desenvolvimento acordado, sem operações concorrentes. Dependências de Notificações/frontend e Chromium do Playwright devem estar instalados. Não apaga filas, tabelas, volumes ou configuração da equipe.

## Limites

Recorte P2 de RF08–RF11, UC-05/06 e CT-01/06/07/11/13/14. Não executa Pedidos/P1, confirmação por gRPC, projeção em Pedidos, tela de alerta do garçom, entrega/fechamento ou CT-15 completo. Cardápio está implantado, mas seu gRPC não foi revalidado neste ensaio P2. Não testa indisponibilidade do broker/SIGKILL nesta rodada; resultados anteriores em Docker são separados. Não conclui CT-01–15 completos, ratificação Q2–Q5 ou aceite humano.
