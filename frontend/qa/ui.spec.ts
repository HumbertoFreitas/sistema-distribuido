import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => { await page.goto("/qa/ui.html"); });

test("campos preservam rótulos, erros, busca e alternância de senha", async ({ page }) => {
  const senha = page.getByLabel("Senha", { exact: true });
  await senha.fill("exemplo-local");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(senha).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(senha).toHaveAttribute("type", "password");
  await expect(senha).toHaveValue("exemplo-local");
  await expect(page.getByLabel("Nome do produto")).toHaveAccessibleDescription("Informe o nome do produto.");
  await expect(page.getByLabel("Nome do produto")).toHaveAttribute("aria-invalid", "true");
  const busca = page.getByRole("searchbox", { name: "Buscar produtos" });
  await busca.fill("salada");
  await page.getByRole("button", { name: "Limpar busca" }).click();
  await expect(busca).toHaveValue("");
  await expect(busca).toBeFocused();
  await page.getByRole("button", { name: "Prontos", exact: true }).click();
  await expect(page.getByRole("button", { name: "Prontos", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowLeft");
  const todos = page.getByRole("button", { name: "Todos", exact: true });
  await expect(todos).toBeFocused();
  await page.keyboard.press("Space");
  await expect(todos).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Space");
  await expect(todos).toHaveAttribute("aria-pressed", "true");
});

test("modal e painel gerenciam foco, Escape, clique externo e fechamento bloqueado", async ({ page }) => {
  const abrir = page.getByRole("button", { name: "Abrir modal" });
  await abrir.click();
  const dialog = page.getByRole("dialog", { name: "Revisar item" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Fechar", exact: true }).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Bloquear fechamento" })).toBeFocused();
  await dialog.getByRole("button", { name: "Bloquear fechamento" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Fechar", exact: true })).toBeDisabled();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Concluir ação" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(abrir).toBeFocused();
  await abrir.click();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
  const abrirPainel = page.getByRole("button", { name: "Abrir painel" });
  await abrirPainel.click();
  await expect(page.getByRole("dialog", { name: "Detalhes da comanda" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(abrirPainel).toBeFocused();
});

test("popover e combobox funcionam com teclado, acentos e lista vazia", async ({ page }) => {
  const mais = page.getByRole("button", { name: "Mais ações" });
  await mais.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Ações do item" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(mais).toBeFocused();
  await mais.click();
  await page.getByRole("button", { name: "Ver detalhes" }).click();
  await expect(page.getByText("Detalhes selecionados", { exact: true })).toBeVisible();
  const combo = page.getByRole("combobox", { name: "Produto", exact: true });
  await combo.fill("cafe");
  await expect(page.getByRole("option", { name: /Café/ })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(combo).toHaveValue("Café");
  await expect(page.locator("output").filter({ hasText: /^cafe$/ })).toBeVisible();
  await combo.fill("Suco");
  await expect(page.getByRole("option", { name: "Suco" })).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await combo.click();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("listbox")).toBeHidden();
  await page.getByRole("button", { name: "Alternar lista vazia" }).click();
  await combo.fill("indisponível");
  await expect(page.getByText("Nenhuma opção encontrada.")).toBeVisible();
});

test("tokens e Tailwind geram cores legíveis em claro e escuro", async ({ page }) => {
  for (const dark of [false, true]) {
    if (dark) await page.getByRole("button", { name: "Alternar tema" }).click();
    const contrastes = await page.locator("[data-slot=button]:not(:disabled), input:not(:disabled), [role=status], section[aria-label=Estados] span").evaluateAll(elements => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d")!;
      const luminancia = () => {
        const values = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
        return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
      };
      return elements.filter(element => element.textContent?.trim() || element.tagName === "INPUT").map(element => {
        const css = getComputedStyle(element);
        const ancestors: Element[] = [];
        let ancestor: Element | null = element;
        while (ancestor) { ancestors.unshift(ancestor); ancestor = ancestor.parentElement; }
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "white"; ctx.fillRect(0, 0, 1, 1);
        // O navegador resolve OKLCH/color-mix e compõe fundos semitransparentes.
        for (const parent of ancestors) { ctx.fillStyle = getComputedStyle(parent).backgroundColor; ctx.fillRect(0, 0, 1, 1); }
        const back = luminancia();
        ctx.fillStyle = css.color; ctx.fillRect(0, 0, 1, 1);
        const foreground = luminancia();
        return { text: element.textContent?.trim().slice(0, 40), ratio: (Math.max(foreground, back) + .05) / (Math.min(foreground, back) + .05) };
      });
    });
    for (const item of contrastes) expect(item.ratio, `${dark ? "escuro" : "claro"}: ${item.text}`).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({ path: `test-results/ui-${dark ? "escuro" : "claro"}.png`, fullPage: true });
  }
});

test("mobile mantém alvos de toque, campos legíveis e conteúdo dentro da tela", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("/qa/ui.html");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const pequenos = await page.locator("button:visible").evaluateAll(elements => elements.filter(element => {
    const box = element.getBoundingClientRect(); return box.height < 44 || box.width < 44;
  }).map(element => element.getAttribute("aria-label") || element.textContent));
  expect(pequenos).toEqual([]);
  for (const input of await page.locator("input:visible").all()) {
    expect(await input.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
  }
  await page.screenshot({ path: "test-results/ui-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Abrir opções de Produto" }).click();
  const opcao = page.getByRole("option", { name: /Café/ });
  await expect(opcao).toBeVisible();
  // Aguarda o fim do zoom de abertura antes de medir o alvo de toque.
  await expect.poll(async () => (await opcao.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await opcao.click();
  await expect(page.getByRole("combobox", { name: "Produto", exact: true })).toHaveValue("Café");
  await page.getByRole("button", { name: "Abrir painel" }).click();
  await expect(page.getByRole("dialog", { name: "Detalhes da comanda" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});
