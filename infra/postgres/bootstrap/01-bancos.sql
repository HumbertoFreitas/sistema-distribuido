\set ON_ERROR_STOP on
-- Credentials are psql variables; %L quotes them as SQL literals.
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE', name)
FROM (VALUES ('pedidos'), ('cardapio'), ('cozinha')) AS roles(name)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name) \gexec

SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', name, password)
FROM (VALUES ('pedidos', :'pedidos_pw'), ('cardapio', :'cardapio_pw'),
             ('cozinha', :'cozinha_pw')) AS roles(name, password) \gexec

SELECT format('CREATE DATABASE %I OWNER %I', name, name)
FROM (VALUES ('pedidos'), ('cardapio'), ('cozinha')) AS databases(name)
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = name) \gexec

REVOKE ALL ON DATABASE pedidos, cardapio, cozinha FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE pedidos TO pedidos;
GRANT CONNECT, TEMPORARY ON DATABASE cardapio TO cardapio;
GRANT CONNECT, TEMPORARY ON DATABASE cozinha TO cozinha;

\connect pedidos
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO pedidos;
\connect cardapio
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO cardapio;
\connect cozinha
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO cozinha;
