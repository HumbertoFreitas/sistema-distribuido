# Protótipo — Sabor & Arte

Abra [index.html](index.html) diretamente no navegador. O protótipo inclui seus estilos e fotografias em `assets/`; compartilhe a pasta inteira. Não precisa instalar dependências ou iniciar servidor.

A interface procura reproduzir os fluxos definidos para a versão final: usuário e senha no login, perfil definido pela conta, telas e ações por permissão. Como o produto ainda não está implementado, os contratos e requisitos são a referência de fidelidade. Os serviços continuam simulados localmente.

## Contas fictícias para explorar

| Usuário | Senha de demonstração | Acesso |
|---|---|---|
| `ana.garcom` | `demo` | Garçom, próprias comandas de Ana |
| `bruno.garcom` | `demo` | Segundo garçom, próprias comandas de Bruno |
| `cozinha` | `demo` | Fila e preparo |
| `gerente` | `demo` | Comandas, produtos e mesas |

Essas contas existem somente no protótipo; não são as credenciais do sistema final. O login recusa outros valores. A simulação guarda apenas o identificador da conta em sessionStorage, nunca a senha ou um JWT real. Se o armazenamento estiver indisponível, a sessão funciona somente enquanto a página estiver aberta.

Para a revisão visual, use **Login**, **Garçom**, **Cozinha** e **Gerente** na barra superior: esses atalhos escolhem contas de demonstração e preservam os dados do atendimento. São ferramentas exclusivas do protótipo, não permissões de troca de perfil do produto final. O formulário de login continua apenas com usuário e senha.

Também é possível sair e entrar com outra conta da tabela. Atualizar a página mantém a conta quando possível, mas reinicia os dados fictícios de atendimento.

## Telas e fluxos

- **Login:** usuário, senha, Mostrar/Ocultar, erro de credenciais e entrada para a tela do perfil. Sem cadastro público, recuperação de senha ou seletor de perfil, conforme escopo.
- **Garçom:** mesas ativas, próprias comandas, cardápio apenas com produtos ativos/disponíveis, quantidade explícita, rascunhos, confirmação por lote, retirada enquanto aguarda, entrega e encerramento.
- **Cozinha:** lotes aguardando/em preparo e histórico de prontos. A entrega ou o encerramento em Pedidos não apaga o histórico de preparo da Cozinha.
- **Gerente:** consulta e encerramento de comandas sem pendências, resumo básico, produtos com preço/disponibilidade, mesas com criação, renumeração, desativação e reativação. Renumerar mesa livre preserva o número histórico das comandas anteriores.

## Roteiro de exploração

1. Entre como `ana.garcom`, escolha uma mesa livre e abra a comanda.
2. Adicione produtos e quantidades; envie apenas os itens novos para a cozinha.
3. Use o atalho **Cozinha**, inicie o preparo do lote e marque-o como pronto.
4. Use o atalho **Garçom**; selecione a mesma mesa e registre a entrega.
5. Adicione uma nova rodada ou encerre a comanda. O fechamento permanece bloqueado enquanto houver pendências.
6. Entre como `gerente` para consultar os detalhes, verificar o total e explorar os cadastros. Mesas ocupadas não podem ser renumeradas/desativadas.
7. Use `bruno.garcom` para conferir que outra conta não opera as comandas de Ana.

As mudanças entre contas preservam os dados locais da mesma página. A demonstração não publica nem consome eventos reais.

## Ferramentas de revisão

A barra separada acima da aplicação não faz parte da versão final. Ela oferece o guia, os cenários de carregamento/vazio/falha/envio pendente e a restauração dos dados.

A identidade visual usa somente **vinho**, conforme a escolha do usuário. As outras paletas e o seletor de cores foram removidos. Os estados de espera, preparo, pronto e erro conservam cores semânticas e rótulos distintos.

O símbolo da marca é um prato com talheres. Há fotografias gastronômicas ilustrativas no login e no cardápio, armazenadas localmente. As fotos não representam pratos reais do restaurante; veja [origens e licença](assets/imagens/CREDITOS.md).

## Estilos e implementação

O frontend foi reorganizado em React/TypeScript. Para manter este material estável e aberto diretamente no navegador, os estilos do protótipo ficam em [assets/base.css](assets/base.css); ele não altera nem importa a base React em desenvolvimento.

- [Referência visual do protótipo](DESIGN.md)
- [Verificação e prévias](VERIFICACAO.md)
- [Base atual do frontend](../../frontend/README.md)

## Limites da fidelidade

Os dados, produtos, valores, horários e nomes são fictícios. A aplicação final ainda não existe para uma comparação pixel a pixel. Este protótipo não comprova backend, autenticação segura, persistência, rede, polling, gRPC, RabbitMQ ou Socket.IO. As restrições no navegador demonstram UX e não substituem autorização no servidor.

As regras de comanda/lote são uma simulação para explorar os fluxos. A retirada enquanto aguarda segue a baseline Q2/ADR-009, sujeita à ratificação. As fontes são [regras](../../docs/Requisitos/04-regras-negocio.md), [casos de uso](../../docs/Requisitos/03-casos-de-uso.md), [contrato](../../docs/API/Contrato_API.md) e [stack](../../docs/Backend/Definicao_e_Justificativa_da_Stack_de_Interface.md).
