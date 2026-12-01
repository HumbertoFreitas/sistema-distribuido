import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomBytes } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as esperar } from "node:timers/promises";

const executar = promisify(execFile);
const bin = process.platform === "win32" ? "docker.exe" : "docker";
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const chaveLabel = "org.saborarte.p2.recuperacao";

export class AmbienteRecuperacao {
  readonly id = randomBytes(6).toString("hex");
  readonly prefixo = `p2-recuperacao-${this.id}`;
  readonly nomes = { banco: `${this.prefixo}-postgres`, broker: `${this.prefixo}-rabbit`,
    cozinha: `${this.prefixo}-cozinha`, notificacoes: `${this.prefixo}-notificacoes` };
  readonly segredo = randomBytes(32).toString("hex");
  readonly interno = randomBytes(32).toString("hex");
  private readonly senha = randomBytes(24).toString("hex");
  private readonly containers: string[] = [];
  private readonly volumes: string[] = [];
  private redeCriada = false;
  http = "";
  socket = "";
  amqp = "";
  readonly evidencias: Record<string, unknown> = { execucao: this.id, iniciadoEm: new Date().toISOString(), ambiente: "Docker local descartável", cenarios: [], portasPublicadas: [] };

  constructor(private readonly signal: AbortSignal) {}

  private sanitizar(texto: string): string {
    return [this.senha, this.segredo, this.interno].reduce((s, valor) => s.replaceAll(valor, "[oculto]"), texto);
  }

  async docker(args: string[], env: Record<string, string> = {}, timeout = 30000, limpeza = false): Promise<string> {
    try {
      const result = await executar(bin, args, { cwd: raiz, env: { ...process.env, ...env },
        timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true, signal: limpeza ? undefined : this.signal });
      return this.sanitizar(args[0] === "logs" ? result.stdout + "\n" + result.stderr : result.stdout).trim();
    } catch (erro) {
      const detalhe = erro as { stderr?: string; code?: unknown };
      throw new Error(this.sanitizar(`Docker ${args[0]} falhou (${String(detalhe.code)}): ${detalhe.stderr?.slice(-1800) ?? "sem detalhe"}`));
    }
  }

  async aguardar(nome: string, condicao: () => Promise<boolean>, limite = 60000) {
    const fim = performance.now() + limite;
    while (performance.now() < fim) {
      this.signal.throwIfAborted();
      if (await condicao()) return;
      await esperar(150, undefined, { signal: this.signal });
    }
    throw new Error(`Limite de espera excedido: ${nome}.`);
  }

  async iniciar() {
    console.log("P2: construindo imagens atuais e preparando ambiente exclusivo");
    const endpoint = process.env.DOCKER_HOST ?? await this.docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
    if (!/^(npipe:|unix:|tcp:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/])/.test(endpoint)) {
      throw new Error("Este ensaio aceita somente um daemon Docker local.");
    }
    this.evidencias.docker = await this.docker(["info", "--format", "{{.ServerVersion}}"]);
    const builds = await Promise.allSettled([
      this.docker(["build", "--quiet", "-f", "services/cozinha/Dockerfile", "-t", "restaurante/cozinha:p2-recuperacao", "."], {}, 240000),
      this.docker(["build", "--quiet", "-f", "services/notificacoes/Dockerfile", "-t", "restaurante/notificacoes:p2-recuperacao", "."], {}, 240000),
    ]);
    for (const build of builds) if (build.status === "rejected") throw build.reason;
    const imagemCozinha = await this.docker(["image", "inspect", "restaurante/cozinha:p2-recuperacao", "--format", "{{.Id}}"]);
    const imagemNotificacoes = await this.docker(["image", "inspect", "restaurante/notificacoes:p2-recuperacao", "--format", "{{.Id}}"]);
    this.evidencias.imagens = { cozinha: imagemCozinha, notificacoes: imagemNotificacoes };
    await this.docker(["network", "create", "--label", `${chaveLabel}=${this.id}`, this.prefixo]);
    this.redeCriada = true;
    for (const nome of ["postgres", "rabbit"]) {
      const volume = `${this.prefixo}-${nome}-data`;
      await this.docker(["volume", "create", "--label", `${chaveLabel}=${this.id}`, volume]);
      this.volumes.push(volume);
    }
    const criar = async (nome: string, args: string[], env: Record<string, string> = {}) => {
      await this.docker(["run", "--detach", "--name", nome, "--network", this.prefixo,
        "--label", `${chaveLabel}=${this.id}`, ...args], env);
      this.containers.push(nome);
    };
    await criar(this.nomes.banco, ["--env", "POSTGRES_PASSWORD", "--env", "POSTGRES_DB=cozinha_teste",
      "--mount", `type=volume,source=${this.volumes[0]},target=/var/lib/postgresql/data`, "postgres:16-alpine"], { POSTGRES_PASSWORD: this.senha });
    await criar(this.nomes.broker, ["--hostname", this.nomes.broker, "--env", "RABBITMQ_DEFAULT_USER=p2teste", "--env", "RABBITMQ_DEFAULT_PASS",
      "--mount", `type=volume,source=${this.volumes[1]},target=/var/lib/rabbitmq`, "--publish", "127.0.0.1::5672", "rabbitmq:4.2-alpine"], { RABBITMQ_DEFAULT_PASS: this.senha });
    await this.aguardar("PostgreSQL TCP", async () => {
      try { await this.docker(["exec", this.nomes.banco, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "cozinha_teste"]); return true; }
      catch { return false; }
    });
    const ambiente = { DATABASE_URL: `postgresql://postgres:${this.senha}@${this.nomes.banco}:5432/cozinha_teste`,
      AMQP_URL: `amqp://p2teste:${this.senha}@${this.nomes.broker}:5672/%2F?heartbeat=6`, JWT_SECRET: this.segredo, INTERNAL_SERVICE_TOKEN: this.interno };
    await criar(this.nomes.cozinha, ["--env", "DATABASE_URL", "--env", "AMQP_URL", "--env", "JWT_SECRET", "--env", "INTERNAL_SERVICE_TOKEN",
      "--publish", "127.0.0.1::8000", imagemCozinha], ambiente);
    await criar(this.nomes.notificacoes, ["--env", "AMQP_URL", "--env", "JWT_SECRET", "--env", "SOCKET_ALLOWED_ORIGIN=http://localhost:8080",
      "--publish", "127.0.0.1::3001", imagemNotificacoes], ambiente);
    for (const servico of ["cozinha", "notificacoes", "broker"] as const) await this.atualizarAcesso(servico);
    await this.aguardar("readiness inicial P2", async () => await this.status(this.http, "/ready") === 200 && await this.status(this.socket, "/ready") === 200);
    this.evidencias.volumes = [...this.volumes];
  }

  private async atualizarAcesso(servico: "cozinha" | "notificacoes" | "broker") {
    const interna = { cozinha: 8000, notificacoes: 3001, broker: 5672 }[servico];
    const bind = await this.docker(["port", this.nomes[servico], `${interna}/tcp`]);
    const match = /^127\.0\.0\.1:(\d+)$/.exec(bind);
    if (!match) throw new Error("Porta de teste deve estar restrita ao loopback.");
    const porta = match[1];
    if (servico === "cozinha") this.http = `http://127.0.0.1:${porta}`;
    else if (servico === "notificacoes") this.socket = `http://127.0.0.1:${porta}`;
    else this.amqp = `amqp://p2teste:${this.senha}@127.0.0.1:${porta}/%2F?heartbeat=6`;
    (this.evidencias.portasPublicadas as unknown[]).push({ servico, porta: Number(porta) });
  }

  async iniciarServico(servico: "cozinha" | "broker") {
    await this.docker(["start", this.nomes[servico]]);
    // Portas efêmeras do host podem mudar no start; DNS/portas internos continuam iguais.
    await this.atualizarAcesso(servico);
  }

  async status(base: string, path: string): Promise<number> {
    try {
      const resposta = await fetch(base + path, { signal: AbortSignal.timeout(3000) });
      await resposta.arrayBuffer();
      return resposta.status;
    }
    catch { return 0; }
  }

  async estado(nome: string) {
    const valor = JSON.parse(await this.docker(["inspect", nome, "--format", '{{json .State}}'])) as { Running: boolean; StartedAt: string; ExitCode: number };
    return { running: valor.Running, iniciadoEm: valor.StartedAt, exitCode: valor.ExitCode };
  }

  async banco<T>(query: string): Promise<T> {
    const texto = await this.docker(["exec", this.nomes.banco, "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "cozinha_teste", "-tA", "-c", query]);
    return JSON.parse(texto) as T;
  }

  async limpar() {
    console.log("P2: limpando somente recursos rotulados desta execução");
    const erros: string[] = [];
    const remover = async (tipo: "container" | "volume" | "network", nome: string) => {
      try {
        if (!nome.startsWith(this.prefixo + "-") && nome !== this.prefixo) throw new Error("Nome fora do ensaio.");
        const template = tipo === "container" ? `{{index .Config.Labels "${chaveLabel}"}}` : `{{index .Labels "${chaveLabel}"}}`;
        const dono = await this.docker([tipo, "inspect", nome, "--format", template], {}, 30000, true);
        if (dono !== this.id) throw new Error("Label de propriedade divergente; remoção recusada.");
        await this.docker([tipo, "rm", ...(tipo === "container" ? ["--force"] : []), nome], {}, 30000, true);
      } catch (erro) { erros.push(String(erro)); }
    };
    for (const nome of [...this.containers].reverse()) await remover("container", nome);
    for (const nome of [...this.volumes].reverse()) await remover("volume", nome);
    if (this.redeCriada) await remover("network", this.prefixo);
    this.evidencias.limpeza = erros.length ? { erros } : "recursos exclusivos removidos";
    if (erros.length) throw new Error(erros.join("\n"));
  }

  async gravar(aprovado: boolean, erro?: unknown) {
    const arquivo = resolve(raiz, "test-results", "p2-recuperacao", `${this.id}.json`);
    await mkdir(dirname(arquivo), { recursive: true });
    this.evidencias.resultado = aprovado ? "aprovado" : "reprovado";
    this.evidencias.encerradoEm = new Date().toISOString();
    if (erro) this.evidencias.erro = this.sanitizar(String(erro));
    await writeFile(arquivo, JSON.stringify(this.evidencias, null, 2) + "\n", "utf8");
    console.log(`P2: relatório sanitizado em test-results/p2-recuperacao/${this.id}.json`);
  }

  mensagemSegura(erro: unknown) { return this.sanitizar(String(erro)); }
}
