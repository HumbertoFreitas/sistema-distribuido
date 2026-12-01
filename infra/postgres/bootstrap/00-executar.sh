#!/bin/sh
set -eu

: "${PEDIDOS_DB_PASSWORD:?required}"
: "${CARDAPIO_DB_PASSWORD:?required}"
: "${COZINHA_DB_PASSWORD:?required}"

psql --username "${POSTGRES_USER:-postgres}" --dbname postgres \
  -v ON_ERROR_STOP=1 \
  -v pedidos_pw="$PEDIDOS_DB_PASSWORD" \
  -v cardapio_pw="$CARDAPIO_DB_PASSWORD" \
  -v cozinha_pw="$COZINHA_DB_PASSWORD" \
  -f "${BOOTSTRAP_SQL:-/bootstrap/01-bancos.sql}"
