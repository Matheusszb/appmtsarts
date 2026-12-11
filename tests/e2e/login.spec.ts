import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("painel privado tem entrada administrativa sem cadastro público", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Entre no seu painel." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Entrar no painel", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Continuar conectado" }),
  ).toBeChecked();
  await expect(
    page.getByRole("link", { name: /criar conta|cadastre|registrar/i }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(a11y.violations).toEqual([]);
});
test("preferência Continuar conectado permanece entre acessos", async ({
  page,
}) => {
  await page.goto("/login");
  const remember = page.getByRole("checkbox", { name: "Continuar conectado" });
  await remember.uncheck();
  await expect(
    page.getByText("O acesso ficará salvo somente nesta aba."),
  ).toBeVisible();
  await page.reload();
  await expect(remember).not.toBeChecked();
  await remember.check();
  await page.reload();
  await expect(remember).toBeChecked();
  await page.getByLabel("Senha", { exact: true }).fill("senha-teste-local");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );
});
