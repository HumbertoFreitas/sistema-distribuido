export type Configuracao = {
  amqpUrl: string;
  jwtSecret: string;
  allowedOrigin: string;
};

export function configuracaoDoAmbiente(): Configuracao {
  const { AMQP_URL, JWT_SECRET, SOCKET_ALLOWED_ORIGIN } = process.env;
  if (!AMQP_URL || !JWT_SECRET || !SOCKET_ALLOWED_ORIGIN) {
    throw new Error("Defina AMQP_URL, JWT_SECRET e SOCKET_ALLOWED_ORIGIN.");
  }
  const origem = new URL(SOCKET_ALLOWED_ORIGIN);
  if (!["http:", "https:"].includes(origem.protocol) || origem.origin !== SOCKET_ALLOWED_ORIGIN) {
    throw new Error("SOCKET_ALLOWED_ORIGIN deve ser uma origem HTTP(S) exata.");
  }
  return { amqpUrl: AMQP_URL, jwtSecret: JWT_SECRET, allowedOrigin: SOCKET_ALLOWED_ORIGIN };
}
