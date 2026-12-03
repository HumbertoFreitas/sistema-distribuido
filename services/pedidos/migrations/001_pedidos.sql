-- Executar somente no banco lógico pedidos, em uma transação.
CREATE TABLE IF NOT EXISTS mesa (
    id UUID PRIMARY KEY,
    numero INTEGER NOT NULL UNIQUE CHECK (numero >= 1 AND numero <= 2147483647),
    ativa BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS pedido (
    id UUID PRIMARY KEY,
    mesa_id UUID NOT NULL REFERENCES mesa(id),
    mesa_numero INTEGER NOT NULL CHECK (mesa_numero >= 1 AND mesa_numero <= 2147483647),
    garcom_id UUID NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL,
    finalizado_em TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS pedido_mesa_aberta_uidx
    ON pedido(mesa_id) WHERE finalizado_em IS NULL;
CREATE INDEX IF NOT EXISTS pedido_garcom_idx ON pedido(garcom_id, criado_em, id);
CREATE INDEX IF NOT EXISTS pedido_mesa_idx ON pedido(mesa_id);

CREATE TABLE IF NOT EXISTS lote (
    id UUID PRIMARY KEY,
    pedido_id UUID NOT NULL REFERENCES pedido(id),
    status TEXT NOT NULL CHECK (status IN (
        'aguardando_preparacao', 'em_preparacao', 'pronto', 'entregue', 'cancelado'
    )),
    versao_cozinha INTEGER NOT NULL DEFAULT 0 CHECK (versao_cozinha >= 0 AND versao_cozinha <= 2147483647),
    criado_em TIMESTAMPTZ NOT NULL,
    UNIQUE (id, pedido_id)
);
CREATE INDEX IF NOT EXISTS lote_pedido_idx ON lote(pedido_id, criado_em, id);

CREATE TABLE IF NOT EXISTS item_pedido (
    id UUID PRIMARY KEY,
    pedido_id UUID NOT NULL REFERENCES pedido(id),
    lote_id UUID,
    produto_id UUID NOT NULL,
    nome_produto TEXT NOT NULL CHECK (btrim(nome_produto) <> ''),
    quantidade INTEGER NOT NULL CHECK (quantidade >= 1 AND quantidade <= 2147483647),
    preco_unitario_centavos BIGINT NOT NULL CHECK (preco_unitario_centavos >= 0 AND preco_unitario_centavos <= 9007199254740991),
    removido BOOLEAN NOT NULL DEFAULT FALSE,
    FOREIGN KEY (lote_id, pedido_id) REFERENCES lote(id, pedido_id)
);
CREATE INDEX IF NOT EXISTS item_pedido_pedido_idx ON item_pedido(pedido_id, id);
CREATE INDEX IF NOT EXISTS item_pedido_lote_idx
    ON item_pedido(lote_id) WHERE lote_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS evento_pendente (
    event_id UUID PRIMARY KEY,
    lote_id UUID NOT NULL REFERENCES lote(id),
    tipo TEXT NOT NULL CHECK (tipo IN ('pedido.criado')),
    payload JSONB NOT NULL,
    publicado_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL,
    UNIQUE (lote_id, tipo)
);
CREATE INDEX IF NOT EXISTS evento_pendente_pendentes_idx
    ON evento_pendente(criado_em, event_id) WHERE publicado_em IS NULL;
