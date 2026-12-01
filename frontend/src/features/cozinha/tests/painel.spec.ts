import { test, expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import type { SnapshotCozinha } from "../types";

const fixture = "/src/features/cozinha/tests/fixture.html";
const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function lote(n: number, status: SnapshotCozinha["status"] = "aguardando_preparacao"): SnapshotCozinha {
  return { loteId: uuid(n), pedidoId: uuid(n + 20), garcomId: uuid(90), mesaNumero: n,
    status, versao: status === "pronto" ? 2 : status === "em_preparacao" ? 1 : 0,
    criadoEm: `2026-12-01T15:${String(20 + n).padStart(2, "0")}:00Z`,
    itens: [{ id: uuid(n + 100), nomeProduto: n === 1 ? "Baião de dois" : "Frango grelhado", quantidade: 2, removido: false },
      { id: uuid(n + 200), nomeProduto: "Água mineral", quantidade: 1, removido: false }] };
}
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function api(page: Page, lotes: SnapshotCozinha[]) {
  const chamadas = { leituras: 0, mutacoes: 0 };
  await page.route("**/api/cozinha/**", async route => {
    if (route.request().method() === "GET") { chamadas.leituras++; await json(route, lotes); }
    else {
      chamadas.mutacoes++;
      const encontrado = lotes.find(item => route.request().url().includes(item.loteId))!;
      encontrado.status = route.request().url().endsWith("/iniciar") ? "em_preparacao" : "pronto";
      encontrado.versao++;
      await json(route, encontrado);
    }
  });
  return chamadas;
}

test("fila segue o protótipo, preserva retirados e muda foco após ações sem duplo envio", async ({ page }, info) => {
  const lotes = [lote(1), lote(5), lote(3, "em_preparacao"), lote(8, "pronto")];
  lotes[1].itens[1].removido = true;
  const chamadas = await api(page, lotes);
  await page.goto(fixture);
  await expect(page.getByRole("heading", { name: "Fila de preparo" })).toBeVisible();
  await expect(page.getByText("Retirado", { exact: true })).toBeVisible();
  const iniciar = page.getByRole("button", { name: /Iniciar preparo da mesa 01/ });
  await iniciar.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: /Em preparo/ }).getByRole("heading", { name: "Mesa 01" })).toBeFocused();
  const finalizar = page.getByRole("button", { name: /Marcar como pronto da mesa 01/ });
  await finalizar.evaluate(elemento => { (elemento as HTMLButtonElement).click(); (elemento as HTMLButtonElement).click(); });
  await expect(page.getByRole("region", { name: /Prontos/ }).getByRole("heading", { name: "Mesa 01" })).toBeFocused();
  expect(chamadas.mutacoes).toBe(2);
  await expect(page.getByText("Histórico de preparo. A entrega é registrada pelo garçom.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("cozinha-desktop.png"), fullPage: true });
});

test("mobile mantém alvos, texto longo e fila dentro da tela", async ({ browser }, info) => {
  const contexto = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  const page = await contexto.newPage();
  const lotes = [lote(1), lote(3, "em_preparacao"), lote(8, "pronto")];
  lotes[0].itens[0].nomeProduto = "Prato com acompanhamentos e observação de teste ".repeat(8);
  await api(page, lotes);
  await page.goto(fixture);
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const button of await page.getByRole("button").all()) {
    const caixa = await button.boundingBox();
    expect(caixa!.height).toBeGreaterThanOrEqual(44);
    expect(caixa!.width).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: info.outputPath("cozinha-mobile.png"), fullPage: true });
  await contexto.close();
});

test("falha transitória preserva última fila e bloqueia ações até atualização", async ({ page }) => {
  let falhar = false;
  await page.route("**/api/cozinha/**", route => json(route, falhar ? { error: { code: "DEPENDENCY_UNAVAILABLE" } } : [lote(1)], falhar ? 503 : 200));
  await page.goto(fixture);
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toBeEnabled();
  falhar = true;
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Visão desatualizada");
  await expect(page.getByRole("heading", { name: "Mesa 01" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toBeDisabled();
  falhar = false;
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toBeEnabled();
});

test("503 após commit reconcilia sem repetir POST ou afirmar rollback", async ({ page }) => {
  const atual = lote(1);
  let posts = 0;
  await page.route("**/api/cozinha/**", route => {
    if (route.request().method() === "GET") return json(route, [atual]);
    posts++;
    atual.status = "em_preparacao"; atual.versao = 1;
    return json(route, { error: { code: "DEPENDENCY_UNAVAILABLE", message: "Operação gravada; publicação pendente." } }, 503);
  });
  await page.goto(fixture);
  await page.getByRole("button", { name: /Iniciar preparo/ }).click();
  await expect(page.getByRole("status")).toContainText("pode ter sido registrada");
  await expect(page.getByRole("button", { name: /Marcar como pronto/ })).toBeEnabled();
  expect(posts).toBe(1);
});

test("resposta antiga ignora abort e não desfaz mutação reconciliada", async ({ page }) => {
  const atual = lote(1);
  let segurar = false;
  let antiga: Route | undefined;
  await page.route("**/api/cozinha/**", async route => {
    if (route.request().method() === "GET") {
      if (segurar && !antiga) { antiga = route; return; }
      await json(route, [atual]);
    } else { atual.status = "em_preparacao"; atual.versao = 1; await json(route, atual); }
  });
  await page.goto(fixture + "?ignorarAbort=1");
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toBeEnabled();
  segurar = true;
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect.poll(() => !!antiga).toBe(true);
  await page.getByRole("button", { name: /Iniciar preparo/ }).click();
  await expect(page.getByRole("button", { name: /Marcar como pronto/ })).toBeEnabled();
  await json(antiga!, [lote(1)]);
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Marcar como pronto/ })).toBeEnabled();
});

test("polling pausa oculto, retoma visível e termina ao encerrar sessão", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (window as unknown as { visibilidade?: string }).visibilidade ?? "visible" });
  });
  const chamadas = await api(page, [lote(1)]);
  await page.goto(fixture);
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toBeEnabled();
  const antes = chamadas.leituras;
  await page.clock.runFor(3100);
  await expect.poll(() => chamadas.leituras).toBeGreaterThan(antes);
  await page.evaluate(() => { (window as unknown as { visibilidade: string }).visibilidade = "hidden"; document.dispatchEvent(new Event("visibilitychange")); });
  const oculto = chamadas.leituras;
  await page.clock.runFor(10000);
  expect(chamadas.leituras).toBe(oculto);
  await page.evaluate(() => { (window as unknown as { visibilidade: string }).visibilidade = "visible"; document.dispatchEvent(new Event("visibilitychange")); });
  await expect.poll(() => chamadas.leituras).toBeGreaterThan(oculto);
  await page.evaluate(() => window.__cozinhaQA?.sessao(null));
  await expect(page.getByText("Valide sua sessão para acessar a cozinha.")).toBeVisible();
  const encerrado = chamadas.leituras;
  await page.clock.runFor(10000);
  expect(chamadas.leituras).toBe(encerrado);
  await expect(page.getByRole("heading", { name: "Mesa 01" })).toHaveCount(0);
});

test("401 limpa dados e encerra polling; 403 não libera fila", async ({ page }) => {
  await page.clock.install();
  let status = 200, leituras = 0;
  await page.route("**/api/cozinha/**", route => { leituras++; return json(route, status === 200 ? [lote(1)] : { error: { code: "UNAUTHORIZED" } }, status); });
  await page.goto(fixture);
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toBeEnabled();
  status = 401;
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Sua sessão expirou");
  await expect(page.getByRole("heading", { name: "Mesa 01" })).toHaveCount(0);
  const antes = leituras;
  await page.clock.runFor(10000);
  expect(leituras).toBe(antes);
  status = 403;
  await page.evaluate(() => window.__cozinhaQA?.sessao("sessao-B"));
  await expect(page.getByRole("alert")).toContainText("Seu perfil não tem acesso");
});

test("sessão nova descarta resposta tardia da sessão anterior", async ({ page }) => {
  let antiga: Route | undefined;
  let leituras = 0;
  await page.route("**/api/cozinha/**", route => {
    leituras++;
    // StrictMode pode criar duas leituras iniciais; ambas ficam controladas.
    if (leituras <= 2) { antiga = route; return Promise.resolve(); }
    return json(route, [lote(7)]);
  });
  await page.goto(fixture + "?ignorarAbort=1");
  await expect.poll(() => leituras).toBe(2);
  await page.evaluate(() => window.__cozinhaQA?.sessao("sessao-B"));
  await expect(page.getByRole("heading", { name: "Mesa 07" })).toBeVisible();
  await json(antiga!, [lote(1)]);
  await expect(page.getByRole("heading", { name: "Mesa 01" })).toHaveCount(0);
});

test("carregamento, vazio e resposta inválida têm recuperação explícita", async ({ page }) => {
  let invalido = false;
  await page.route("**/api/cozinha/**", async route => {
    await new Promise(resolve => setTimeout(resolve, 500));
    await json(route, invalido ? [{ ...lote(1), mesaNumero: true }] : []);
  });
  await page.goto(fixture);
  await expect(page.getByText("Carregando fila de preparo…")).toBeVisible();
  await expect(page.getByText(/Nenhum lote na fila\./)).toBeVisible();
  invalido = true;
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: /Iniciar preparo/ })).toHaveCount(0);
});
