# Riscos

Avaliação qualitativa preliminar. Nenhum incidente foi observado porque o código e a execução não foram fornecidos.

| ID | Risco | Prob. | Impacto | Mitigação | Dono |
|---|---|---|---|---|---|
| R01 | Contratos divergentes entre Python e TypeScript | Média | Alto | Fixar nomes, IDs, proto e eventos antes de integrar; CT-15 | Todos |
| R02 | Mensagem duplicada ou fora de ordem | Alta | Alto | IDs/versão, persistência e ACK; CT-05, CT-14 | P1/P2 |
| R03 | Banco grava mas broker falha | Média | Alto | Evento pendente na transação; retry estável periódico, erro visível; CT-14 | P1/P2 |
| R04 | Estado de cozinha diverge da comanda | Média | Alto | Eventos de início/pronto/retirada; versão monotônica, snapshot completo e reconsulta | P1/P2 |
| R05 | Novo lote reenvia itens antigos | Média | Alto | Vincular itens a lote; CT-09 | P1 |
| R06 | Alerta chega a garçom indevido | Média | Alto | Sala a partir de JWT verificado; CT-07 | P2/P3 |
| R07 | Corrida entre retirada e início | Média | Alto | Checagem atômica em Cozinha; CT-04 | P1/P2 |
| R08 | Kubernetes não executa por imagem, DNS, PVC ou Secret | Média | Alto | Imagens versionadas, DNS por Service, probes; CT-13 | P3/donos |
| R09 | P3 sobrecarregado com implantação e documento | Média | Médio | Cada dono entrega Dockerfile, manifests, testes, texto e evidência de seu serviço; P3 prepara base SPA e lockfile uma vez; P1/P2 mantêm suas telas | Todos |
| R10 | Escopo cresce para produto comercial | Média | Alto | Preservar recorte em 01; evitar serviços e features extras | Todos |
| R11 | Perda de alerta desconectado | Média | Médio | Reconsulta REST no login/reconexão; limitação explícita | P2/P1 |
| R12 | Protocolo de socket não ser aceito como Sockets | Baixa | Médio | REST, gRPC e RabbitMQ já satisfazem três tecnologias; demonstrar Socket.IO também | Todos |
| R13 | Senha ou token em repositório/log | Média | Alto | Secret fora do Git, credenciais de demonstração, ocultar evidências | Todos |
| R14 | Desempenho ou disponibilidade não comprovados | Média | Médio | Medir CT-12/13, registrar ambiente e limitações | Todos |
| R15 | Conflito de dependências/UI ou fallback SPA mascarar erro da API | Média | Médio | P3 centraliza lockfile, Base UI, rotas e build; CT-01/11/13 conferem sessão, rotas diretas, erros JSON e recursos estáticos | P3/donos |
