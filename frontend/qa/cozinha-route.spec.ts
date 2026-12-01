import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const usuario = { id: "11111111-1111-4111-8111-111111111111", login: "cozinha", role: "cozinha" };
const lote = {
  loteId: "22222222-2222-4222-8222-222222222222", pedidoId: "33333333-3333-4333-8333-333333333333",
  garcomId: "44444444-4444-4444-8444-444444444444", mesaNumero: 7, versao: 0,
  status: "aguardando_preparacao", criadoEm: "2026-12-01T15:00:00Z",
  itens: [{ id: "55555555-5555-4555-8555-555555555555", nomeProduto: "Baião de dois", quantidade: 2, removido: false }],
};
function token() {
  return `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: usuario.id, role: "cozinha", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.teste`;
}
async function entrar(page: Page) {
  await page.getByLabel("Usuário", { exact: true }).fill("cozinha");
  await page.getByLabel("Senha", { exact: true }).fill("segredo");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/cozinha$/);
}
test.beforeEach(async ({ page }) => {
  const jwt = token();
  await page.route("**/api/auth/login", route => route.fulfill({ json: { token: jwt, usuario } }));
  await page.route("**/api/auth/me", route => route.fulfill({ json: usuario }));
});

test("rota compõe shell, API autenticada e ações; logout encerra polling e relogin limpa dados", async ({ page }) => {
  await page.clock.install();
  let atual = { ...lote }, leituras = 0, sessaoNova = false;
  const metodos: string[] = [];
  await page.route("**/api/cozinha/**", route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    if (route.request().method() === "GET") {
      leituras++;
      return route.fulfill({ json: sessaoNova ? [] : [atual] });
    }
    metodos.push(new URL(route.request().url()).pathname.split("/").at(-1)!);
    expect(route.request().postData()).toBeNull();
    atual = { ...atual, versao: atual.versao + 1, status: metodos.at(-1) === "iniciar" ? "em_preparacao" : "pronto" };
    return route.fulfill({ json: atual });
  });
  await page.goto("/login");
  await entrar(page);
  await expect(page).toHaveTitle("Cozinha · Sabor & Arte");
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Fila de preparo" })).toBeVisible();
  await page.getByRole("button", { name: /Iniciar preparo da mesa 07/ }).click();
  await page.getByRole("button", { name: /Marcar como pronto da mesa 07/ }).click();
  await expect(page.getByRole("region", { name: /Prontos/ }).getByRole("heading", { name: "Mesa 07" })).toBeVisible();
  expect(metodos).toEqual(["iniciar", "finalizar"]);
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  const encerradas = leituras;
  await page.clock.runFor(10_000);
  expect(leituras).toBe(encerradas);
  sessaoNova = true;
  await entrar(page); // Mesmo JWT, nova geração de sessão.
  await expect(page.getByText(/Nenhum lote na fila/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mesa 07" })).toHaveCount(0);
});

test("restauração aguarda /me e nega perfil adulterado sem consultar cozinha", async ({ page }) => {
  let leituras = 0;
  await page.route("**/api/cozinha/**", route => { leituras++; return route.fulfill({ json: [] }); });
  await page.goto("/login");
  await entrar(page);
  await expect.poll(() => leituras).toBeGreaterThan(0);
  await page.route("**/api/auth/me", route => route.fulfill({ json: { ...usuario, role: "garcom" } }));
  const antes = leituras;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Acesso negado" })).toBeVisible();
  expect(leituras).toBe(antes);
});

for (const status of [401, 403]) {
  test(`${status} da fila limpa dados e para consultas`, async ({ page }) => {
    await page.clock.install();
    let falhar = false, leituras = 0;
    await page.route("**/api/cozinha/**", route => {
      leituras++;
      return route.fulfill(falhar ? { status, json: { error: { code: "ACCESS_DENIED", message: "Acesso recusado" } } } : { json: [lote] });
    });
    await page.goto("/login");
    await entrar(page);
    await expect(page.getByRole("heading", { name: "Mesa 07" })).toBeVisible();
    falhar = true;
    await page.getByRole("button", { name: "Atualizar", exact: true }).click();
    if (status === 401) {
      await expect(page).toHaveURL(/\/login$/);
      expect(await page.evaluate(() => sessionStorage.getItem("sabor-arte.session"))).toBeNull();
    } else {
      await expect(page.getByRole("alert")).toContainText("Seu perfil não tem acesso");
      expect(await page.evaluate(() => sessionStorage.getItem("sabor-arte.session"))).not.toBeNull();
    }
    await expect(page.getByRole("heading", { name: "Mesa 07" })).toHaveCount(0);
    const antes = leituras;
    await page.clock.runFor(10_000);
    expect(leituras).toBe(antes);
  });
}
