import { configuracaoDoAmbiente } from "./config.js";
import { criarServidor } from "./servidor.js";

const { app } = await criarServidor(configuracaoDoAmbiente());
const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT inválida.");
await app.listen({ host: "0.0.0.0", port });
for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.once(sinal, () => { void app.close(); });
}
