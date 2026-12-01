import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Mesa, Pedido, Produto } from "../src/shared/types/domain";

const usuario = { id: "11111111-1111-4111-8111-111111111111", login: "gerencia", role: "gerente" };
const id = (numero: number) => `00000000-0000-4000-8000-${String(numero).padStart(12, "0")}`;
function pedido(numero: number, extra: Partial<Pedido> = {}): Pedido {
  return {
    id: id(numero), mesaId: id(numero + 100), mesaNumero: numero, garcomId: usuario.id,
    status: "entregue", totalCentavos: 3250, criadoEm: `2026-12-01T${String(10 + numero).padStart(2, "0")}:00:00Z`, finalizadoEm: null,
    itens: [{ id: id(numero + 200), produtoId: id(500), nomeProduto: "Filé da casa", quantidade: 1, precoUnitarioCentavos: 3250, loteId: id(numero + 300), removido: false }],
    lotes: [{ id: id(numero + 300), status: "entregue", envioPendente: false }], ...extra,
  };
}
type MockPedido = ReturnType<typeof pedido>;
type MockState = {
  produtos: Produto[]; mesas: Mesa[]; pedidos: MockPedido[]; pedidosStatus: number; mutationStatus: number;
  writes: { method: string; path: string; body: unknown }[];
};
async function setup(page: Page): Promise<MockState> {
  const state: MockState = {
    produtos: [{ id: id(500), nome: "Filé da casa", precoCentavos: 3250, disponivel: true, ativo: true }, { id: id(501), nome: "SUCO DE CAJU", precoCentavos: 900, disponivel: false, ativo: true }],
    mesas: [{ id: id(101), numero: 1, ativa: true, ocupada: true, pedidoId: id(1) }, { id: id(102), numero: 2, ativa: true, ocupada: false, pedidoId: null }, { id: id(103), numero: 3, ativa: false, ocupada: false, pedidoId: null }],
    pedidos: [pedido(1), pedido(2, { status: "em_preparacao", lotes: [{ id: id(302), status: "em_preparacao", envioPendente: false }] }), pedido(3, { status: "criado", itens: [{ id: id(203), produtoId: id(500), nomeProduto: "Filé da casa", quantidade: 1, precoUnitarioCentavos: 3250, loteId: null, removido: false }], lotes: [] }), pedido(4, { status: "finalizado", totalCentavos: 5000, finalizadoEm: "2026-12-01T16:00:00Z" })],
    pedidosStatus: 200, mutationStatus: 200, writes: [],
  };
  await page.route("**/api/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();
    if (path === "/api/auth/me") return route.fulfill({ json: usuario });
    if (path === "/api/auth/login") {
      const jwt = `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: usuario.id, role: usuario.role, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.assinatura-de-teste`;
      return route.fulfill({ json: { token: jwt, usuario } });
    }
    if (method !== "GET") {
      state.writes.push({ method, path, body: req.postData() ? req.postDataJSON() : null });
      if (state.mutationStatus !== 200) return route.fulfill({ status: state.mutationStatus, json: { error: { code: state.mutationStatus === 403 ? "FORBIDDEN" : "CONFLICT", message: state.mutationStatus === 403 ? "Você não tem permissão para esta alteração." : "A comanda mudou. Consulte as pendências antes de encerrar." } } });
    }
    if (path === "/api/pedidos" && method === "GET") return state.pedidosStatus === 200 ? route.fulfill({ json: state.pedidos }) : route.fulfill({ status: state.pedidosStatus, json: { error: { code: "DEPENDENCY_UNAVAILABLE", message: "Pedidos temporariamente indisponíveis." } } });
    if (path.startsWith("/api/pedidos/")) {
      const p = state.pedidos.find(p => p.id === path.split("/")[3]);
      if (!p) return route.fulfill({ status: 404, json: {} });
      if (path.endsWith("/encerrar") && method === "POST") {
        p.status = "finalizado"; p.finalizadoEm = new Date().toISOString();
        const mesa = state.mesas.find(m => m.id === p.mesaId);
        if (mesa) { mesa.ocupada = false; mesa.pedidoId = null; }
      }
      return route.fulfill({ json: p });
    }
    if (path === "/api/produtos") {
      if (method === "GET") return route.fulfill({ json: state.produtos });
      if (method === "POST") { const p = { ...req.postDataJSON(), id: id(500 + state.produtos.length), ativo: true } as Produto; state.produtos.push(p); return route.fulfill({ status: 201, json: p }); }
    }
    if (path.startsWith("/api/produtos/")) {
      const p = state.produtos.find(p => p.id === path.split("/")[3]);
      if (!p) return route.fulfill({ status: 404, json: {} });
      if (method === "PATCH") Object.assign(p, req.postDataJSON());
      if (method === "DELETE") { p.ativo = false; return route.fulfill({ status: 204 }); }
      return route.fulfill({ json: p });
    }
    if (path === "/api/mesas" && method === "GET") return route.fulfill({ json: state.mesas });
    if (path === "/api/mesas" && method === "POST" || path.startsWith("/api/mesas/") && method === "PATCH") {
      const body = req.postDataJSON() as { numero?: number; ativa?: boolean };
      const current = state.mesas.find(m => m.id === path.split("/")[3]);
      if (body.numero !== undefined && state.mesas.some(m => m.numero === body.numero && m.id !== current?.id)) return route.fulfill({ status: 409, json: { error: { code: "CONFLICT", message: "Já existe uma mesa com este número." } } });
      if (method === "POST") { const m = { id: id(100 + state.mesas.length + 1), numero: body.numero!, ativa: true, ocupada: false, pedidoId: null }; state.mesas.push(m); return route.fulfill({ status: 201, json: m }); }
      if (current) { Object.assign(current, body); return route.fulfill({ json: current }); }
    }
    if (path.startsWith("/api/mesas/") && method === "DELETE") {
      const m = state.mesas.find(m => m.id === path.split("/")[3]); if (m) m.ativa = false;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: { error: { code: "NOT_FOUND", message: `Mock não previsto: ${method} ${path}` } } });
  });
  return state;
}
async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Usuário", { exact: true }).fill("gerencia");
  await page.getByLabel("Senha", { exact: true }).fill("segredo");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/gerente$/);
  await expect(page.getByRole("heading", { name: "Comandas do atendimento" })).toBeVisible();
}
const rowMesa = (page: Page, numero: string) => page.getByRole("row").filter({ has: page.getByRole("cell", { name: `Mesa ${numero}`, exact: true }) });

test("Comandas: resumo, detalhe, bloqueios RN10 e encerramento liberam a mesa", async ({ page }) => {
  const state = await setup(page);
  await login(page);
  await expect(page).toHaveTitle("Gerência · Sabor & Arte");
  await expect(page.getByText("3 comandas abertas", { exact: true })).toBeVisible();
  await expect(page.getByText("1 comandas finalizadas", { exact: true })).toBeVisible();
  await expect(page.getByText(/R\$\s*50,00 valor das contas fechadas/)).toBeVisible();
  for (const [mesa, motivo] of [["02", "Há lotes ainda em andamento"], ["03", "Há rascunhos não enviados"]]) {
    await rowMesa(page, mesa).getByRole("button", { name: "Ver comanda" }).click();
    await expect(page.getByRole("dialog")).toContainText(`Comanda · Mesa ${mesa}`);
    if (mesa === "03") await expect(page.getByRole("dialog")).toContainText("Novos itens");
    await page.getByRole("button", { name: "Encerrar comanda", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Ainda há pendências" })).toBeVisible();
    await expect(page.getByRole("dialog")).toContainText(motivo);
    await page.getByRole("button", { name: "Voltar", exact: true }).click();
    await page.getByRole("button", { name: "Voltar", exact: true }).click();
  }
  await rowMesa(page, "01").getByRole("button", { name: "Ver comanda" }).click();
  await expect(page.getByRole("dialog")).toContainText("Lote 1");
  await expect(page.getByRole("dialog")).toContainText("1x Filé da casa");
  await expect(page.getByRole("dialog")).toContainText("Total da comanda");
  await page.getByRole("button", { name: "Encerrar comanda", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Encerrar comanda?", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Encerrar e liberar mesa" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rowMesa(page, "01")).toContainText("Finalizada");
  await expect(page.getByText("2 comandas abertas", { exact: true })).toBeVisible();
  await expect(page.getByText("2 comandas finalizadas", { exact: true })).toBeVisible();
  await expect(page.getByText(/R\$\s*82,50 valor das contas fechadas/)).toBeVisible();
  expect(state.writes).toContainEqual({ method: "POST", path: `/api/pedidos/${id(1)}/encerrar`, body: null });
  await page.getByRole("tab", { name: "Mesas", exact: true }).click();
  await expect(rowMesa(page, "01")).toContainText("Livre");
});

test("RN10: envio pendente bloqueia; comanda vazia e itens removidos permitem encerrar", async ({ page }) => {
  const state = await setup(page);
  state.pedidos = [pedido(1, { lotes: [{ id: id(301), status: "entregue", envioPendente: true }] }), pedido(2, { status: "criado", totalCentavos: 0, itens: [], lotes: [] }), pedido(3, { status: "criado", itens: [{ id: id(203), produtoId: id(500), nomeProduto: "Removido", quantidade: 1, precoUnitarioCentavos: 3250, loteId: null, removido: true }], lotes: [{ id: id(303), status: "cancelado", envioPendente: false }] })];
  await login(page);
  await rowMesa(page, "01").getByRole("button", { name: "Ver comanda" }).click();
  await expect(page.getByRole("dialog")).toContainText("Envio pendente");
  await page.getByRole("button", { name: "Encerrar comanda", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Há lotes com envio pendente.");
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  for (const mesa of ["02", "03"]) {
    await expect(rowMesa(page, mesa)).toContainText("Tudo entregue");
    await rowMesa(page, mesa).getByRole("button", { name: "Ver comanda" }).click();
    await page.getByRole("button", { name: "Encerrar comanda", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Encerrar comanda?", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Encerrar e liberar mesa" }).click();
    await expect(rowMesa(page, mesa)).toContainText("Finalizada");
  }
});

test("Cardápio: busca pt-BR, cadastro exato, edição, disponibilidade e desativação", async ({ page }) => {
  const state = await setup(page);
  await login(page);
  await page.getByRole("tab", { name: "Cardápio", exact: true }).click();
  const busca = page.getByRole("textbox", { name: "Buscar no cardápio" });
  await busca.fill("FILÉ");
  await expect(page.getByRole("cell", { name: "Filé da casa", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "SUCO DE CAJU", exact: true })).toHaveCount(0);
  await busca.fill("inexistente");
  await expect(page.getByText("Nenhum produto encontrado. Tente outro nome.")).toBeVisible();
  await busca.clear();
  await page.getByRole("button", { name: "Novo produto", exact: true }).click();
  await expect(page.getByLabel("Disponível para novos pedidos")).toBeChecked();
  await page.getByRole("button", { name: "Salvar produto" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Informe o nome do produto.");
  await page.getByLabel("Nome do produto", { exact: true }).fill("  Risoto  ");
  await page.getByLabel("Preço (R$)", { exact: true }).fill("32,501");
  await page.getByRole("button", { name: "Salvar produto" }).click();
  await expect(page.getByLabel("Preço (R$)", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Preço (R$)", { exact: true }).fill("32,50");
  await page.getByRole("button", { name: "Salvar produto" }).click();
  const row = page.getByRole("row").filter({ has: page.getByRole("cell", { name: "Risoto", exact: true }) });
  await expect(row).toBeVisible();
  expect(state.writes.find(w => w.method === "POST" && w.path === "/api/produtos")?.body).toEqual({ nome: "Risoto", precoCentavos: 3250, disponivel: true });
  await row.getByRole("button", { name: "Editar", exact: true }).click();
  await expect(page.getByLabel("Preço (R$)", { exact: true })).toHaveValue("32,50");
  await page.getByLabel("Nome do produto", { exact: true }).fill("Risoto especial");
  await page.getByLabel("Preço (R$)", { exact: true }).fill("40.01");
  await page.getByRole("button", { name: "Salvar produto" }).click();
  const edited = page.getByRole("row").filter({ hasText: "Risoto especial" });
  await expect(edited).toContainText(/R\$\s*40,01/);
  await edited.getByRole("switch").click();
  await expect(edited.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  expect(state.writes).toContainEqual({ method: "PATCH", path: `/api/produtos/${id(502)}`, body: { disponivel: false } });
  await edited.getByRole("button", { name: "Desativar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Desativar produto?" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Desativar", exact: true }).click();
  await expect(edited).toContainText("Produto desativado");
  for (const button of [edited.getByRole("switch"), edited.getByRole("button", { name: "Editar", exact: true }), edited.getByRole("button", { name: "Desativar", exact: true })]) await expect(button).toBeDisabled();
  expect(state.writes).toContainEqual({ method: "DELETE", path: `/api/produtos/${id(502)}`, body: null });
});

test("Mesas: duplicidade inline, cadastro, renumeração, ocupação, desativação e reativação", async ({ page }) => {
  const state = await setup(page);
  await login(page);
  await page.getByRole("tab", { name: "Mesas", exact: true }).click();
  for (const name of ["Renumerar", "Desativar"]) await expect(rowMesa(page, "01").getByRole("button", { name, exact: true })).toBeDisabled();
  await expect(rowMesa(page, "01")).toContainText("#11111111");
  await page.getByRole("button", { name: "Nova mesa", exact: true }).click();
  await page.getByLabel("Número da mesa", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Salvar mesa" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Já existe uma mesa com este número.");
  await page.getByLabel("Número da mesa", { exact: true }).fill("4");
  await page.getByRole("button", { name: "Salvar mesa" }).click();
  await expect(rowMesa(page, "04")).toContainText("Livre");
  await rowMesa(page, "02").getByRole("button", { name: "Renumerar", exact: true }).click();
  await page.getByLabel("Número da mesa", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Salvar mesa" }).click();
  await expect(rowMesa(page, "05")).toBeVisible();
  await rowMesa(page, "05").getByRole("button", { name: "Desativar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Desativar mesa?" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Desativar", exact: true }).click();
  await expect(rowMesa(page, "05")).toContainText("Inativa");
  await expect(rowMesa(page, "05").getByRole("button", { name: "Renumerar", exact: true })).toBeDisabled();
  await rowMesa(page, "03").getByRole("button", { name: "Reativar", exact: true }).click();
  await expect(rowMesa(page, "03")).toContainText("Livre");
  expect(state.writes).toContainEqual({ method: "PATCH", path: `/api/mesas/${id(103)}`, body: { ativa: true } });
});

test("Resiliência: falha parcial, recuperação, última consulta e 403 preservam a sessão", async ({ page }) => {
  const state = await setup(page);
  state.pedidosStatus = 503;
  await page.goto("/login");
  await page.getByLabel("Usuário", { exact: true }).fill("gerencia");
  await page.getByLabel("Senha", { exact: true }).fill("segredo");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Pedidos temporariamente indisponíveis.");
  await expect(page.getByRole("button", { name: "Tentar novamente", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Cardápio", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Filé da casa", exact: true })).toBeVisible();
  state.mutationStatus = 403;
  await page.getByRole("row").filter({ hasText: "Filé da casa" }).getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByRole("button", { name: "Salvar produto" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Você não tem permissão para esta alteração.");
  await expect(page).toHaveURL(/\/gerente$/);
  expect(await page.evaluate(() => sessionStorage.getItem("sabor-arte.session"))).not.toBeNull();
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  state.pedidosStatus = 200;
  await page.getByRole("tab", { name: "Comandas", exact: true }).click();
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Comandas do atendimento" })).toBeVisible();
  state.pedidosStatus = 503;
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Você está vendo a última consulta.");
  await expect(rowMesa(page, "01")).toBeVisible();
});

test("Mobile 390x844: três abas sem overflow horizontal da página", async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  for (const tab of ["Comandas", "Cardápio", "Mesas"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await expect(page.getByRole("tabpanel")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  }
});

test("Encerramento: conflito 409 permanece inline e nova tentativa envia apenas uma mutação", async ({ page }) => {
  const state = await setup(page);
  await login(page);
  await rowMesa(page, "01").getByRole("button", { name: "Ver comanda" }).click();
  await page.getByRole("button", { name: "Encerrar comanda", exact: true }).click();
  state.mutationStatus = 409;
  await page.getByRole("button", { name: "Encerrar e liberar mesa" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("A comanda mudou.");
  expect(state.pedidos[0].status).toBe("entregue");
  state.mutationStatus = 200;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/pedidos/*/encerrar", async route => { await gate; await route.fallback(); });
  await page.getByRole("button", { name: "Encerrar e liberar mesa" }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(page.getByRole("button", { name: "Encerrar e liberar mesa" })).toBeDisabled();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Voltar", exact: true })).toBeDisabled();
  release();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rowMesa(page, "01")).toContainText("Finalizada");
  expect(state.writes.filter(w => w.path.endsWith("/encerrar"))).toHaveLength(2);
});

for (const area of ["Comandas", "Cardápio", "Mesas"] as const) {
  for (const failure of [409, 503, "TIMEOUT", "NETWORK_ERROR"] as const) {
    test(`${area}: ${failure} reconcilia antes de liberar os locks e preserva o erro`, async ({ page }) => {
      const state = await setup(page);
      await login(page);
      await page.getByRole("tab", { name: area, exact: true }).click();
      const resource = area === "Comandas" ? "pedidos" : area === "Cardápio" ? "produtos" : "mesas";
      const mutationPath = area === "Comandas" ? `/api/pedidos/${id(1)}/encerrar` : `/api/${resource}`;
      if (area === "Comandas") {
        await rowMesa(page, "01").getByRole("button", { name: "Ver comanda" }).click();
        await page.getByRole("button", { name: "Encerrar comanda", exact: true }).click();
      } else if (area === "Cardápio") {
        await page.getByRole("button", { name: "Novo produto", exact: true }).click();
        await page.getByLabel("Nome do produto", { exact: true }).fill("Novo produto incerto");
        await page.getByLabel("Preço (R$)", { exact: true }).fill("10,00");
      } else {
        await page.getByRole("button", { name: "Nova mesa", exact: true }).click();
        await page.getByLabel("Número da mesa", { exact: true }).fill("4");
      }
      let release!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      let reads = 0;
      await page.route(`**/api/${resource}**`, async route => {
        if (route.request().method() === "GET") { reads++; await gate; }
        await route.fallback();
      });
      let mutations = 0;
      await page.route(`**${mutationPath}`, async route => {
        if (route.request().method() === "GET") return route.fallback();
        mutations++;
        if (area === "Comandas") state.pedidos[0].status = "finalizado";
        if (failure === "NETWORK_ERROR") return route.abort("connectionfailed");
        if (failure === "TIMEOUT") {
          await gate;
          return route.abort();
        }
        return route.fulfill({ status: failure, json: { error: { code: "CONFLICT", message: "Resultado incerto: consulte o servidor." } } });
      });
      const submit = page.getByRole("button", { name: area === "Comandas" ? "Encerrar e liberar mesa" : area === "Cardápio" ? "Salvar produto" : "Salvar mesa", exact: true });
      try {
        await submit.click();
        await expect.poll(() => reads, { timeout: 15000 }).toBeGreaterThan(0);
        await expect(submit).toBeDisabled();
        const tabs = page.locator('[role="tab"]');
        await expect(tabs).toHaveCount(3);
        for (const tab of await tabs.all()) await expect(tab).toBeDisabled();
        await tabs.first().dispatchEvent("keydown", { key: "ArrowRight" });
        await expect(tabs.filter({ hasText: area })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
        expect(mutations).toBe(1);
      } finally { release(); }
      for (const tab of await page.locator('[role="tab"]').all()) await expect(tab).toBeEnabled();
      await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
      if (area === "Comandas") {
        await expect(page.getByRole("button", { name: "Encerrar comanda", exact: true })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Encerrar e liberar mesa" })).toHaveCount(0);
      } else await expect(submit).toBeEnabled();
      expect(mutations).toBe(1);
    });
  }
}

test("Helpers: centavos exatos, limites seguros, formatação e entradas inválidas", async ({ page }) => {
  await setup(page);
  await login(page);
  const result = await page.evaluate(async () => {
    const moduleUrl = "/src/shared/lib/format.ts";
    const { parsePrecoCentavos, formatCentavosInput, formatCentavos, formatHora, formatMesaNumero, formatShortId } = (await import(/* @vite-ignore */ moduleUrl)) as typeof import("../src/shared/lib/format");
    return {
      valid: ["0", "32,50", "32.5", " R$ 32,50 ", "90071992547409,91"].map(parsePrecoCentavos),
      invalid: ["", "-1", "+1", "1.234,56", "1,2,3", "1.001", "1e2", "90071992547409,92"].map(parsePrecoCentavos),
      input: formatCentavosInput(3200), maxInput: formatCentavosInput(Number.MAX_SAFE_INTEGER), zero: formatCentavos(0), negative: formatCentavos(-100), invalidHora: formatHora("invalid"), mesa: formatMesaNumero(1), short: formatShortId(usuarioId()),
    };
    function usuarioId() { return "11111111-1111-4111-8111-111111111111"; }
  });
  expect(result.valid).toEqual([0, 3250, 3250, 3250, Number.MAX_SAFE_INTEGER]);
  expect(result.invalid).toEqual(Array(8).fill(null));
  expect(result.input).toBe("32,00"); expect(result.zero).toMatch(/0,00/); expect(result.negative).toMatch(/-.*1,00/);
  expect(result.maxInput).toBe("90071992547409,91");
  expect(result.invalidHora).toBe("--:--"); expect(result.mesa).toBe("Mesa 01"); expect(result.short).toBe("#11111111");
});
