import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PDFDocument } from "pdf-lib";
test("navegação tem oito áreas, tema persistente e menu responsivo", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Visão geral", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Conecte o Supabase para acessar seus dados."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ativar tema claro" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Abrir menu" }).click();
  expect(
    await page
      .getByRole("navigation", { name: "Navegação principal" })
      .getByRole("link")
      .count(),
  ).toBe(8);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Clientes", exact: true })
    .click();
  await expect(page).toHaveURL(/clientes$/);
  if (info.project.name === "mobile")
    await expect(page.getByRole("navigation")).not.toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("cadastro preserva os campos quando o Supabase não está conectado", async ({
  page,
}) => {
  await page.goto("/clientes?novo=1");
  await page.getByLabel("Nome do cliente ou empresa").fill("TESTE LOCAL");
  await page.getByLabel("WhatsApp com DDD").fill("11999999999");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Supabase");
  await expect(page.getByLabel("Nome do cliente ou empresa")).toHaveValue(
    "TESTE LOCAL",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("parcelas somam o total em integral, entrada, Pix e personalizado", async ({
  page,
}) => {
  await page.goto("/cobrancas-avulsas?novo=1");
  await page.getByLabel("Valor total (R$)").fill("159,90");
  await page
    .getByLabel("Condição de pagamento")
    .selectOption("40% de entrada / 60% na entrega");
  await expect(page.getByText(/Entrada \(40%\).*63,96/)).toBeVisible();
  await expect(page.getByText(/Entrega \(60%\).*95,94/)).toBeVisible();
  await page.getByLabel("Condição de pagamento").selectOption("Pix parcelado");
  await page.getByLabel("Quantidade de parcelas").fill("3");
  await expect(page.getByText(/Total das parcelas:.*159,90/)).toBeVisible();
  await page.getByLabel("Condição de pagamento").selectOption("Personalizado");
  await page.getByLabel("Parcela 1 (R$)").fill("59,90");
  await page.getByRole("button", { name: "Adicionar parcela" }).click();
  await page.getByLabel("Parcela 2 (R$)").fill("100,00");
  await expect(page.getByText(/Total das parcelas:.*159,90/)).toBeVisible();
  await page.getByRole("button", { name: "Excluir parcela 1" }).click();
  await expect(page.getByLabel("Parcela 1 (R$)")).toHaveValue("100,00");
});
test("mensalidade mostra somente os campos da categoria escolhida", async ({
  page,
}) => {
  await page.goto("/cobrancas-mensais?novo=1");
  await expect(page.getByLabel("Endereço do site (opcional)")).toBeVisible();
  await page.getByLabel("Dia fixo de vencimento").fill("31");
  await page.getByLabel("Tipo de serviço").selectOption("Tráfego pago");
  await expect(page.getByLabel("Plataforma dos anúncios")).toBeVisible();
  await expect(page.getByLabel("Endereço do site (opcional)")).toHaveCount(0);
  await page.getByLabel("Tipo de serviço").selectOption("Outros");
  await expect(page.getByLabel("Categoria personalizada")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("PDF tem prévia real, download A4 e não depende de salvar no banco", async ({
  page,
}) => {
  await page.goto("/documentos?novo=1");
  await page.getByLabel("Título", { exact: true }).fill("TESTE Orçamento");
  await page.getByLabel("Serviço 1", { exact: true }).fill("Identidade visual");
  await page.getByLabel("Unitário (R$)").fill("159,90");
  await page.getByRole("button", { name: "Pré-visualizar" }).click();
  const preview = page.getByRole("dialog").last();
  await expect(preview.getByTitle("PDF de TESTE Orçamento")).toBeVisible();
  const wait = page.waitForEvent("download");
  await preview.getByRole("button", { name: "Baixar PDF" }).click();
  const file = await wait;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const b of stream!) chunks.push(b);
  const pdf = await PDFDocument.load(Buffer.concat(chunks));
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28);
  expect(pdf.getTitle()).toBe("TESTE Orçamento");
});
test("todas as oito áreas abrem sem erro ou transbordamento", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const route of [
    "/",
    "/financeiro",
    "/clientes",
    "/cobrancas-mensais",
    "/cobrancas-avulsas",
    "/documentos",
    "/notificacoes",
    "/configuracoes",
  ]) {
    await page.goto(route);
    await expect(page.locator("main h1")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      route,
    ).toBe(true);
  }
  expect(errors).toEqual([]);
});
test("visão geral e formulário passam na auditoria básica de acessibilidade", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("heading", { name: "Visão geral", exact: true })
    .waitFor();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.goto("/clientes?novo=1");
  await page.getByRole("dialog").waitFor();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});
test('o caminho de recuperação de senha abre a segurança da conta',async({page})=>{await page.goto('/seguranca');await expect(page.getByRole('heading',{name:'Alterar senha',exact:true})).toBeVisible();await expect(page.getByLabel('Nova senha',{exact:true})).toBeVisible();await expect(page).toHaveURL(/configuracoes\?aba=seguranca/)});
