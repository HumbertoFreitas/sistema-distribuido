-- Executar somente no banco lógico cozinha, em uma transação.
CREATE TABLE IF NOT EXISTS lote_preparo (
    id UUID PRIMARY KEY,
    pedido_id UUID NOT NULL,
    mesa_numero INTEGER NOT NULL CHECK (mesa_numero > 0),
    garcom_id UUID NOT NULL,
    status TEXT NOT NULL CHECK (status IN (
        'aguardando_preparacao', 'em_preparacao', 'pronto', 'cancelado'
    )),
    versao INTEGER NOT NULL CHECK (versao >= 0),
    criado_em TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS item_preparo (
    id UUID PRIMARY KEY,
    lote_id UUID NOT NULL REFERENCES lote_preparo(id),
    nome_produto TEXT NOT NULL CHECK (length(trim(nome_produto)) > 0),
    quantidade INTEGER NOT NULL CHECK (quantidade > 0),
    removido BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS item_preparo_lote ON item_preparo(lote_id);

CREATE TABLE IF NOT EXISTS evento_pendente (
    event_id UUID PRIMARY KEY,
    lote_id UUID NOT NULL REFERENCES lote_preparo(id),
    tipo TEXT NOT NULL CHECK (tipo IN (
        'pedido.em_preparacao', 'pedido.pronto', 'pedido.itens_atualizados'
    )),
    versao INTEGER NOT NULL CHECK (versao >= 1),
    payload JSONB NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL,
    publicado_em TIMESTAMPTZ,
    UNIQUE (lote_id, versao)
);
CREATE INDEX IF NOT EXISTS evento_pendente_publicacao
    ON evento_pendente(lote_id, versao) WHERE publicado_em IS NULL;
