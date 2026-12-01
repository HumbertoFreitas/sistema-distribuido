# Verificação atual do protótipo

- Fluxo entre garçom, cozinha e gerente exercitado em Chromium real: inclusão, envio de lote, preparo, entrega e encerramento.
- Login por conta mantido; atalhos externos de Login/Garçom/Cozinha/Gerente permitem navegar na demonstração sem alterar o formulário do produto.
- Vinho fixo, sem seletor ou outras paletas. Endereços antigos com `paleta` são normalizados.
- Estilos locais resolvidos após a reorganização do frontend React. Nenhum arquivo da aplicação React foi alterado.
- Fotografias locais do login e do cardápio carregadas e verificadas; fontes em [créditos](assets/imagens/CREDITOS.md).
- Navegação e ausência de overflow da página conferidas em 320, 390 e 760 px. O fluxo geral também cobre 360 px. Tabelas possuem rolagem interna.
- Sem exceções JavaScript no roteiro executado.

## Prévias

- [Login](previas/login-desktop.png)
- [Garçom — desktop](previas/garcom-desktop.png)
- [Garçom — celular](previas/garcom-celular.png)
- [Cozinha](previas/cozinha-desktop.png)
- [Gerente](previas/gerente-desktop.png)
- [Cardápio com fotografias](previas/cardapio-com-fotos.png)

## Modern Web Guidance

`optimize-image-priority`: a foto de entrada recebe `fetchpriority="high"`, sem lazy loading; imagens inicialmente ocultas no cardápio usam carregamento tardio e baixa prioridade quando adequado (“Never use loading=lazy on the LCP image”). As dimensões são declaradas para reservar o espaço. As fotos e o CSS são locais; abrir a pasta não depende de CDNs.

Os ensaios comprovam apenas o protótipo: não há integração real de autenticação, banco, HTTP, gRPC, AMQP ou Socket.IO. Fotografias e dados são ilustrativos, não provas de implantação ou aceite do produto.
