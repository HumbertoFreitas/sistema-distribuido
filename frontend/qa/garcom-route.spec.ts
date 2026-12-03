import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const USUARIO = {
  id: "11111111-1111-4111-8111-111111111111",
  login: "garcom1",
  role: "garcom",
};
const MESA_1_ID = "a1111111-1111-4111-8111-111111111111";
const MESA_2_ID = "a2222222-2222-4222-8222-222222222222";
const PROD_SUCO_ID = "33333333-3333-4333-8333-333333333333";
const PEDIDO_1_ID = "44444444-4444-4444-8444-444444444444";
const ITEM_1_ID = "55555555-5555-4555-8555-555555555555";

function criarToken() {
  const payload = Buffer.from(
    JSON.stringify({
      sub: USUARIO.id,
      role: "garcom",
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.teste`;
}

async function entrarGarcom(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Usuário", { exact: true }).fill("garcom1");
  await page.getByLabel("Senha", { exact: true }).fill("segredo");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/garcom$/);
}

test.beforeEach(async ({ page }) => {
  const jwt = criarToken();
  await page.route("**/api/auth/login", route =>
    route.fulfill({ json: { token: jwt, usuario: USUARIO } }),
  );
  await page.route("**/api/auth/me", route => route.fulfill({ json: USUARIO }));
  await page.route("**/config.json", route =>
    route.fulfill({ json: { socketUrl: "http://127.0.0.1:3001" } }),
  );
});

test("fluxo completo do garçom (abrir, adicionar, enviar, entregar, encerrar) e logout para polling", async ({
  page,
}) => {
  await page.clock.install();
  let leiturasMesas = 0;
  let mesa1Ocupada = false;
  let pedido: {
    id: string;
    mesaId: string;
    mesaNumero: number;
    garcomId: string;
    status: string;
    totalCentavos: number;
    criadoEm: string;
    finalizadoEm: string | null;
    itens: Array<{
      id: string;
      produtoId: string;
      nomeProduto: string;
      quantidade: number;
      precoUnitarioCentavos: number;
      loteId: string | null;
      removido: boolean;
    }>;
    lotes: Array<{ id: string; status: string; envioPendente: boolean }>;
  } | null = null;

  await page.route("**/api/mesas", route => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    leiturasMesas++;
    return route.fulfill({
      json: [
        {
          id: MESA_1_ID,
          numero: 1,
          ativa: true,
          ocupada: mesa1Ocupada,
          pedidoId: mesa1Ocupada && pedido && !pedido.finalizadoEm ? pedido.id : null,
        },
        {
          id: MESA_2_ID,
          numero: 2,
          ativa: true,
          ocupada: true,
          pedidoId: null,
        },
      ],
    });
  });

  await page.route("**/api/produtos", route =>
    route.fulfill({
      json: [
        {
          id: PROD_SUCO_ID,
          nome: "Suco",
          precoCentavos: 800,
          disponivel: true,
          ativo: true,
        },
      ],
    }),
  );

  await page.route("**/api/pedidos", route => {
    if (route.request().method() === "POST") {
      mesa1Ocupada = true;
      pedido = {
        id: PEDIDO_1_ID,
        mesaId: MESA_1_ID,
        mesaNumero: 1,
        garcomId: USUARIO.id,
        status: "criado",
        totalCentavos: 0,
        criadoEm: "2026-12-01T15:00:00Z",
        finalizadoEm: null,
        itens: [],
        lotes: [],
      };
      return route.fulfill({ status: 201, json: pedido });
    }
    return route.fulfill({ json: pedido ? [pedido] : [] });
  });

  await page.route("**/api/pedidos/**", route => {
    const req = route.request();
    const pathname = new URL(req.url()).pathname;

    if (req.method() === "GET") {
      return route.fulfill({ json: pedido });
    }
    if (pathname.endsWith("/itens") && req.method() === "POST") {
      const novo = {
        id: ITEM_1_ID,
        produtoId: PROD_SUCO_ID,
        nomeProduto: "Suco",
        quantidade: 2,
        precoUnitarioCentavos: 800,
        loteId: null,
        removido: false,
      };
      pedido = {
        ...pedido!,
        totalCentavos: 1600,
        itens: [novo],
      };
      return route.fulfill({ status: 201, json: novo });
    }
    if (pathname.endsWith("/lotes") && req.method() === "POST") {
      const body = req.postDataJSON() as { loteId: string };
      pedido = {
        ...pedido!,
        status: "aguardando_preparacao",
        itens: pedido!.itens.map(i => ({ ...i, loteId: body.loteId })),
        lotes: [{ id: body.loteId, status: "aguardando_preparacao", envioPendente: false }],
      };
      return route.fulfill({
        status: 201,
        json: { id: body.loteId, status: "aguardando_preparacao", envioPendente: false },
      });
    }
    if (pathname.endsWith("/entregar") && req.method() === "POST") {
      expect(req.postData()).toBeNull();
      const loteId = pedido!.lotes[0].id;
      pedido = {
        ...pedido!,
        status: "entregue",
        lotes: [{ id: loteId, status: "entregue", envioPendente: false }],
      };
      return route.fulfill({
        json: { id: loteId, status: "entregue", envioPendente: false },
      });
    }
    if (pathname.endsWith("/encerrar") && req.method() === "POST") {
      expect(req.postData()).toBeNull();
      mesa1Ocupada = false;
      pedido = {
        ...pedido!,
        status: "finalizado",
        finalizadoEm: "2026-12-01T15:20:00Z",
      };
      return route.fulfill({ json: pedido });
    }
    return route.fulfill({ status: 404, json: { error: { code: "NOT_FOUND", message: "Não encontrado" } } });
  });

  await entrarGarcom(page);
  await expect(page).toHaveTitle("Atendimento · Sabor & Arte");
  await expect(page.getByRole("heading", { name: "Atendimento", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Indisponível" })).toBeDisabled();

  await page.getByRole("button", { name: "Abrir comanda" }).click();
  await expect(page.getByRole("heading", { name: "Mesa 01", level: 2 })).toBeVisible();

  await page.getByLabel("Quantidade").fill("2");
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(page.getByText("2x Suco")).toBeVisible();
  await expect(page.getByText("R$ 16,00").first()).toBeVisible();

  await page.getByRole("button", { name: "Enviar lote para cozinha" }).click();
  await expect(page.getByText("Aguardando preparo")).toBeVisible();

  // Simula avanco na Cozinha para pronto e atualiza via REST
  pedido = {
    ...pedido!,
    status: "pronto",
    lotes: [{ id: pedido!.lotes[0].id, status: "pronto", envioPendente: false }],
  };
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Registrar entrega" })).toBeVisible();

  await page.getByRole("button", { name: "Registrar entrega" }).click();
  await expect(page.getByRole("button", { name: "Encerrar comanda" })).toBeVisible();

  await page.getByRole("button", { name: "Encerrar comanda" }).click();
  await expect(page.getByText("Finalizada")).toBeVisible();

  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  const leiturasAntes = leiturasMesas;
  await page.clock.runFor(10_000);
  expect(leiturasMesas).toBe(leiturasAntes);
});

test("reutiliza mesmo loteId em sessionStorage após falha 503 e bloqueia edição de rascunho", async ({
  page,
}) => {
  const loteIdsRecebidos: string[] = [];
  let falhar = true;
  let pedido = {
    id: PEDIDO_1_ID,
    mesaId: MESA_1_ID,
    mesaNumero: 1,
    garcomId: USUARIO.id,
    status: "criado",
    totalCentavos: 800,
    criadoEm: "2026-12-01T15:00:00Z",
    finalizadoEm: null,
    itens: [
      {
        id: ITEM_1_ID,
        produtoId: PROD_SUCO_ID,
        nomeProduto: "Suco",
        quantidade: 1,
        precoUnitarioCentavos: 800,
        loteId: null as string | null,
        removido: false,
      },
    ],
    lotes: [] as Array<{ id: string; status: string; envioPendente: boolean }>,
  };

  await page.route("**/api/mesas", route =>
    route.fulfill({
      json: [{ id: MESA_1_ID, numero: 1, ativa: true, ocupada: true, pedidoId: PEDIDO_1_ID }],
    }),
  );
  await page.route("**/api/produtos", route =>
    route.fulfill({
      json: [{ id: PROD_SUCO_ID, nome: "Suco", precoCentavos: 800, disponivel: true, ativo: true }],
    }),
  );
  await page.route("**/api/pedidos/**", route => {
    const req = route.request();
    if (req.method() === "GET") {
      return route.fulfill({ json: pedido });
    }
    if (new URL(req.url()).pathname.endsWith("/lotes")) {
      const { loteId } = req.postDataJSON() as { loteId: string };
      loteIdsRecebidos.push(loteId);
      if (falhar) {
        return route.fulfill({
          status: 503,
          json: {
            error: {
              code: "DEPENDENCY_UNAVAILABLE",
              message: "Publicação pendente.",
              loteId,
              envioPendente: true,
            },
          },
        });
      }
      pedido = {
        ...pedido,
        status: "aguardando_preparacao",
        itens: pedido.itens.map(i => ({ ...i, loteId })),
        lotes: [{ id: loteId, status: "aguardando_preparacao", envioPendente: false }],
      };
      return route.fulfill({
        status: 200,
        json: { id: loteId, status: "aguardando_preparacao", envioPendente: false },
      });
    }
    return route.fulfill({ status: 404, json: { error: { code: "NOT_FOUND", message: "Não encontrado" } } });
  });

  await entrarGarcom(page);
  await page.getByRole("button", { name: "Ver comanda" }).click();
  await expect(page.getByText("1x Suco")).toBeVisible();

  await page.getByRole("button", { name: "Enviar lote para cozinha" }).click();
  await expect(page.getByRole("button", { name: "Tentar reenvio do lote" })).toBeVisible();
  await expect(page.getByText("Publicação pendente.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar", exact: true })).toBeDisabled();

  const chaveStorage = `garcom:lote-pendente:${USUARIO.id}:${PEDIDO_1_ID}`;
  const salvo = await page.evaluate(chave => sessionStorage.getItem(chave), chaveStorage);
  expect(salvo).toBe(loteIdsRecebidos[0]);

  falhar = false;
  await page.getByRole("button", { name: "Tentar reenvio do lote" }).click();
  await expect(page.getByText("Aguardando preparo")).toBeVisible();
  expect(loteIdsRecebidos).toHaveLength(2);
  expect(loteIdsRecebidos[1]).toBe(loteIdsRecebidos[0]);
  await expect(page.getByRole("button", { name: "Adicionar", exact: true })).toBeEnabled();
  expect(await page.evaluate(chave => sessionStorage.getItem(chave), chaveStorage)).toBeNull();
});

test("falha de /config.json mantém REST funcional e exibe alertas indisponíveis", async ({
  page,
}) => {
  await page.route("**/config.json", route => route.fulfill({ status: 503 }));
  await page.route("**/api/mesas", route =>
    route.fulfill({
      json: [{ id: MESA_1_ID, numero: 1, ativa: true, ocupada: false, pedidoId: null }],
    }),
  );
  await page.route("**/api/produtos", route => route.fulfill({ json: [] }));

  await entrarGarcom(page);
  await expect(page.getByText("Alertas indisponíveis", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reconectar" })).toBeVisible();
  await expect(page.getByText("Mesa 01")).toBeVisible();
});

test("layout responsivo em 360 px sem rolagem horizontal obrigatória", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const pedido = {
    id: PEDIDO_1_ID,
    mesaId: MESA_1_ID,
    mesaNumero: 1,
    garcomId: USUARIO.id,
    status: "criado",
    totalCentavos: 800,
    criadoEm: "2026-12-01T15:00:00Z",
    finalizadoEm: null,
    itens: [
      {
        id: ITEM_1_ID,
        produtoId: PROD_SUCO_ID,
        nomeProduto: "Suco",
        quantidade: 1,
        precoUnitarioCentavos: 800,
        loteId: null,
        removido: false,
      },
    ],
    lotes: [],
  };

  await page.route("**/api/mesas", route =>
    route.fulfill({
      json: [{ id: MESA_1_ID, numero: 1, ativa: true, ocupada: true, pedidoId: PEDIDO_1_ID }],
    }),
  );
  await page.route("**/api/produtos", route =>
    route.fulfill({
      json: [{ id: PROD_SUCO_ID, nome: "Suco", precoCentavos: 800, disponivel: true, ativo: true }],
    }),
  );
  await page.route("**/api/pedidos/**", route => route.fulfill({ json: pedido }));

  await entrarGarcom(page);
  await page.getByRole("button", { name: "Ver comanda" }).click();
  await expect(page.getByText("1x Suco")).toBeVisible();

  const semOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(semOverflow).toBe(true);
});
