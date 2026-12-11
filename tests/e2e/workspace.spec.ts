import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("dashboard honesto, tema e atalhos de teclado", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Sua operação, em perspectiva." }),
  ).toBeVisible();
  await expect(
    page.getByText("Ambiente sem conexão.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ativar modo claro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("textbox", { name: "Buscar no sistema" })
    .fill("Clientes");
  await page.getByRole("button", { name: "Clientes", exact: true }).click();
  await expect(page).toHaveURL(/\/clientes$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
test("cadastro retém dados e avisa que o banco não está conectado", async ({
  page,
}) => {
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente", exact: true }).click();
  await page.getByLabel("Nome / descrição").fill("TESTE LOCAL");
  await page.getByLabel("E-mail", { exact: true }).fill("teste@example.com");
  await page.getByRole("button", { name: "Salvar registro" }).click();
  await expect(page.getByRole("alert")).toContainText("Supabase");
  await expect(page.getByLabel("Nome / descrição")).toHaveValue("TESTE LOCAL");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("orçamento mostra divisão exata de 40% / 60%", async ({ page }) => {
  await page.goto("/orcamentos");
  await page
    .getByRole("button", { name: "Novo orçamento", exact: true })
    .click();
  await page.getByLabel("Valor (R$)", { exact: true }).fill("159,90");
  await expect(page.getByText("Entrada · R$ 63,96")).toBeVisible();
  await expect(page.getByText("Conclusão · R$ 95,94")).toBeVisible();
  await page.getByRole('button',{name:'Adicionar serviço',exact:true}).click();
  await page.getByLabel('Serviço adicional 1',{exact:true}).fill('Manutenção');
  await page.getByLabel('Preço do serviço adicional 1',{exact:true}).fill('100,00');
  await page.getByLabel('Desconto (R$)',{exact:true}).fill('10,00');
  await expect(page.getByText('Entrada · R$ 99,96')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
test("as áreas principais abrem sem erro de renderização", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const route of [
    "/projetos",
    "/mensalidades",
    "/arquivos",
    "/financeiro",
    "/crm",
    "/servicos",
    "/agenda",
    "/ai",
    "/sites",
    "/relatorios",
    "/configuracoes",
    "/seguranca",
    "/usuarios",
    "/notificacoes",
  ]) {
    await page.goto(route);
    await expect(page.locator("main")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      route,
    ).toBeTruthy();
  }
  expect(errors).toEqual([]);
});
test("dashboard e formulário têm acessibilidade básica", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("heading", { name: "Sua operação, em perspectiva." })
    .waitFor();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente", exact: true }).click();
  const modal = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(modal.violations).toEqual([]);
});
test("menu mobile e Kanban funcionam", async ({ page }, testInfo) => {
  await page.goto("/projetos");
  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
    await expect(
      page.getByRole("link", { name: "Clientes", exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Clientes", exact: true }).click();
    await expect(
      page.getByRole("link", { name: "Clientes", exact: true }),
    ).not.toBeInViewport();
    await page.goto("/projetos");
  }
  await page.getByRole("button", { name: "Visualização Kanban" }).click();
  await expect(
    page.getByRole("heading", { name: "Novo projeto 0" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
