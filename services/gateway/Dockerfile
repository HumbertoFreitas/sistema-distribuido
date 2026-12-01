# Context: repository root (docker build -f services/gateway/Dockerfile .).
FROM node:24.15.0-bookworm-slim AS frontend-builder
WORKDIR /build/frontend
COPY frontend/ ./
RUN npm ci && npm run build

FROM node:24.15.0-bookworm-slim AS gateway-builder
WORKDIR /build/gateway
COPY services/gateway/ ./
RUN npm ci && npm run build

FROM node:24.15.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 FRONTEND_DIST_DIR=/app/frontend-dist
COPY --from=gateway-builder /build/gateway/package.json /build/gateway/package-lock.json /build/gateway/.npmrc ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=gateway-builder /build/gateway/dist ./dist
COPY --from=frontend-builder /build/frontend/dist ./frontend-dist
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
