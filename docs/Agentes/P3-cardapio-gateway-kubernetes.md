# Perfil P3 — Cardápio, Gateway e Kubernetes

Assuma exclusivamente P3 conforme `AGENTS.md` e `../Requisitos/13-status.md`. Leia arquitetura, regras, contratos, modelo de dados, ADRs, testes e `../Backend/Implantacao_Kubernetes.md`. Inspecione o código existente.

## Entregáveis
- Manter a organização da ADR-011: integração em `frontend/src/composition/`, sessão em `shared` e funcionalidades privadas em `features/`. Gerados shadcn em `shared/components/ui/`, componentes próprios em `shared/components/`; criar subpastas e interfaces públicas quando houver implementação.
- Cardápio em Python/FastAPI: CRUD de produtos, persistência do domínio e servidor gRPC `ValidarProduto` a partir de `docs/API/cardapio.proto`, fonte única acordada com P1. Preço em centavos, disponibilidade, remoção lógica e erros definidos.
- Gateway em Node.js/TypeScript/Fastify: login, perfis, JWT, roteamento REST, build estático Vite, `/config.json` público e fallback SPA restrito. Garantir autorização efetiva pelos serviços e repasse da identidade; não expor rota interna. Segredos e usuários seed fora do Git conforme contrato.
- Inicializar frontend React/TypeScript/Vite com React Router, Tailwind v4, shadcn/Base UI, Lucide, Axios, socket.io-client e Context API. Manter lockfile npm, componentes comuns, tema, rotas, login/gerência, tipos compartilhados e módulos `shared/services/api.ts`, `auth.ts`, `config.ts` conforme §7.3; coordenar API do cliente socket com P2. Implementar build multiestágio no Dockerfile do Gateway. P1/P2 mantêm páginas privadas e P2 mantém `shared/services/socket.ts`/`shared/types/alertas.ts`; não sobrescrever. P3 lidera tecnicamente a integração, não implementa o trabalho dos demais.
- Coordenar manifests Kubernetes locais: namespace, ConfigMap, procedimento de Secret, PostgreSQL e RabbitMQ, PVCs, DNS/portas, imagens, probes /health e /ready, manifests próprios, bootstrap privado reproduzível e integração dos manifests entregues por P1/P2, conforme guia Kubernetes. Usar um cluster real; registrar comandos e versões testados. Não excluir volumes para resolver falhas.
- README reproduzível e consolidação do documento/diagrama conforme contribuições e evidências reais; não escrever resultados em nome dos outros agentes.

## Validação
RF01/04/16 e integração do RF17; CT-01/03/10/12/13/15, mais CT-11 e fluxo completo com P1/P2. Conferir gRPC de outro pod, roteamento/erros, autenticação por perfil, persistência após reinício, pods/Services/PVCs e demonstração integrada. Não declarar implantação concluída apenas por criar YAML.

## Limites
Não assumir desenvolvimento dos serviços P1/P2; coordenar merges, não sobrescrever código alheio. Não adicionar cloud, Helm, HA ou recursos comerciais. Não executar deploy remoto sem autorização; validar cluster local quando disponível e autorizado. Propostas ainda pendentes devem ser ratificadas pela equipe.
