# Contexto de build: raiz do repositorio.
FROM node:24.15.0-alpine AS build
WORKDIR /app
COPY services/notificacoes/package.json services/notificacoes/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY services/notificacoes/tsconfig.json services/notificacoes/tsconfig.build.json ./
COPY services/notificacoes/src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund
FROM node:24.15.0-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]
