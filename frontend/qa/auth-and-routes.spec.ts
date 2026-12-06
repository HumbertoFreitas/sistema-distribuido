import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const usuario = { id: "11111111-1111-4111-8111-111111111111", login: "atendimento", role: "garcom" };
const invalidCredentials = "Usuário ou senha inválidos. Confira os dados e tente novamente.";
function token(exp = Math.floor(Date.now() / 1000) + 3600) {
  return `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: usuario.id, role: usuario.role, exp })).toString("base64url")}.assinatura-de-teste`;
}
async function fillLogin(page: Page, senha = "segredo") {
  await page.getByLabel("Usuário", { exact: true }).fill("  atendimento  ");
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}
async function mockMe(page: Page) {
  await page.route("**/api/auth/me", route => route.fulfill({ json: usuario }));
}
async function login(page: Page) {
  await page.route("**/api/auth/login", route => route.fulfill({ json: { token: token(), usuario } }));
  await page.goto("/login");
  await fillLogin(page);
  await expect(page).toHaveURL(/\/garcom$/);
}

test("login preserva espaços na senha, alterna visibilidade e abre atendimento", async ({ page }) => {
  await page.route("**/api/auth/login", async route => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ login: "atendimento", senha: "  segredo  " });
    await route.fulfill({ json: { token: token(), usuario } });
  });
  await page.goto("/login");
  await expect(page).toHaveTitle("Entrar · Sabor & Arte");
  await expect(page.getByRole("heading", { name: "Entre para o atendimento." })).toBeVisible();
  await expect(page.locator(".skip-link")).toHaveAttribute("href", "#conteudo");
  await expect(page.locator(".lab")).toHaveCount(0);
  await page.getByLabel("Senha", { exact: true }).fill("  segredo  ");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Ocultar senha" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await fillLogin(page, "  segredo  ");
  await expect(page).toHaveURL(/\/garcom$/);
  await expect(page).toHaveTitle("Atendimento · Sabor & Arte");
});

for (const status of [401, 503]) {
  test(`login diferencia erro ${status}`, async ({ page }) => {
    await page.route("**/api/auth/login", route => route.fulfill({ status, json: { error: { code: "TEST_ERROR", message: "Falha simulada" } } }));
    await page.goto("/login");
    await fillLogin(page);
    const alert = page.getByRole("alert");
    if (status === 401) {
      await expect(alert).toHaveText(invalidCredentials);
      for (const label of ["Usuário", "Senha"]) {
        await expect(page.getByLabel(label, { exact: true })).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByLabel(label, { exact: true })).toHaveAccessibleDescription(invalidCredentials);
      }
    } else {
      await expect(alert).toContainText("servidor está indisponível");
      await expect(alert).not.toContainText("inválidos");
      await expect(page.getByLabel("Senha", { exact: true })).not.toHaveAttribute("aria-invalid", "true");
    }
    await expect(page).toHaveURL(/\/login$/);
  });
}

test("CT-01: reload usa perfil do servidor e mantém sessão ao negar gerência", async ({ page }) => {
  await mockMe(page);
  await login(page);
  await page.evaluate(() => {
    const saved = JSON.parse(sessionStorage.getItem("sabor-arte.session")!);
    saved.usuario.role = "gerente";
    sessionStorage.setItem("sabor-arte.session", JSON.stringify(saved));
    history.replaceState(null, "", "/gerente");
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Acesso negado" })).toBeVisible();
  await expect(page).toHaveURL(/\/gerente$/);
  await page.getByRole("link", { name: "Ir para meu painel" }).click();
  await expect(page).toHaveURL(/\/garcom$/);
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("sabor-arte.session")!).usuario.role)).toBe("garcom");
});

test("boot com 503 preserva sessão e permite revalidar", async ({ page }) => {
  await login(page);
  let attempts = 0;
  await page.route("**/api/auth/me", route => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: { error: { code: "DEPENDENCY_UNAVAILABLE", message: "Indisponível" } } })
      : route.fulfill({ json: usuario });
  });
  await page.reload();
  await expect(page.getByText("Não foi possível verificar sua sessão", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Atendimento", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByRole("heading", { name: "Atendimento", exact: true })).toBeVisible();
  expect(attempts).toBe(2);
});

test("claim exp encerra sessão e redireciona ao login automaticamente", async ({ page }) => {
  // O relógio controlado evita depender da velocidade do navegador/CI mesmo com Vite frio.
  const now = new Date("2026-12-01T15:00:00Z");
  await page.clock.install({ time: now });
  await page.route("**/api/auth/login", route => route.fulfill({ json: { token: token(now.getTime() / 1000 + 30), usuario } }));
  await page.goto("/login");
  await fillLogin(page);
  await expect(page).toHaveURL(/\/garcom$/);
  await page.clock.fastForward(30_500);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Entre para o atendimento." })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("sabor-arte.session"))).toBeNull();
});

test("401 atrasado da sessão anterior não derruba relogin mesmo com token idêntico", async ({ page }) => {
  const fixedJwt = token();
  let releasePending!: () => void;
  const pendingGate = new Promise<void>(resolve => { releasePending = resolve; });
  let markIntercepted!: () => void;
  const intercepted = new Promise<void>(resolve => { markIntercepted = resolve; });
  await page.route("**/api/auth/login", route => route.fulfill({ json: { token: fixedJwt, usuario } }));
  await page.route("**/api/produtos", route => route.fulfill({ json: [] }));
  await page.route("**/api/mesas", route => route.fulfill({ json: [] }));
  await page.goto("/login");
  await fillLogin(page);
  await expect(page).toHaveURL(/\/garcom$/);
  await expect(page.getByText("Nenhuma mesa ativa cadastrada.")).toBeVisible();
  let requests = 0;
  await page.route("**/api/mesas", async route => {
    if (++requests > 1) return route.fulfill({ json: [] });
    markIntercepted();
    await pendingGate;
    await route.fulfill({ status: 401, json: { error: { code: "UNAUTHORIZED", message: "Sessão anterior expirada" } } });
  });
  const staleCall = page.evaluate(async () => {
    const moduleUrl = "/src/shared/services/api.ts";
    const { api } = (await import(/* @vite-ignore */ moduleUrl)) as typeof import("@/shared/services/api");
    try { await api("/api/mesas"); return null; } catch (error) { return (error as { status: number }).status; }
  });
  await intercepted;
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await fillLogin(page);
  await expect(page).toHaveURL(/\/garcom$/);
  await expect(page.getByText("Nenhuma mesa ativa cadastrada.")).toBeVisible();
  releasePending();
  expect(await staleCall).toBe(401);
  await expect(page).toHaveURL(/\/garcom$/);
  expect(await page.evaluate(() => sessionStorage.getItem("sabor-arte.session"))).not.toBeNull();
});

test("validação local impede envio vazio e layout mobile mantém formulário visível", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/auth/login", route => { requests++; return route.abort(); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Informe seu usuário.");
  await page.getByLabel("Usuário", { exact: true }).fill("atendimento");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Informe sua senha.");
  await expect(page.getByRole("img", { name: "Prato de carne grelhada com legumes e acompanhamentos" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeInViewport();
  expect(requests).toBe(0);
});

test("rotas públicas, privadas e 404 respeitam navegação e sessão", async ({ page }) => {
  await mockMe(page);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/cozinha");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/inexistente");
  await expect(page).toHaveTitle("Página não encontrada · Sabor & Arte");
  await page.getByRole("link", { name: "Voltar ao início" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await login(page);
  for (const path of ["/", "/login"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/garcom$/);
  }
});
