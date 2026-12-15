import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import type { RecordData } from "../../src/lib/types";
test.use({ baseURL: "http://127.0.0.1:5174", locale:"pt-BR" });
const org = "11111111-1111-4111-8111-111111111111",
  user = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  client = "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  account = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const day = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
}).format(new Date());
function record(value: Partial<RecordData>): RecordData {
  return {
    id: randomUUID(),
    organization_id: org,
    name: "TESTE",
    status: "Ativo",
    amount_cents: 0,
    paid_cents: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    details: {},
    ...value,
  };
}
async function fixture(page: Page) {
  const data: Record<string, RecordData[]> = {
    clients: [
      record({ id: client, name: "CLIENTE TESTE", phone: "11999999999" }),
    ],
    accounts_receivable: [
      record({
        id: account,
        name: "TESTE Hospedagem",
        client_id: client,
        due_date: day,
        amount_cents: 10001,
        status: "Pendente",
      }),
    ],
    company_settings: [
      record({
        name: "MTS ARTS",
        details: {
          pix_key: "teste@example.com",
          pix_beneficiary: "BENEFICIÁRIO TESTE",
        },
      }),
    ],
  };
  const calls: { name: string; body: Record<string, unknown> }[] = [];
  const jwt =
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
      "base64url",
    ) +
    "." +
    Buffer.from(
      JSON.stringify({
        sub: user,
        role: "authenticated",
        aal: "aal1",
        exp: Math.floor(Date.now() / 1000) + 3600,
        amr: [],
      }),
    ).toString("base64url") +
    ".test";
  await page.addInitScript(
    ({ jwt, user }) => {
      localStorage.setItem(
        "sb-test-project-auth-token",
        JSON.stringify({
          access_token: jwt,
          refresh_token: "test-refresh",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          expires_in: 3600,
          token_type: "bearer",
          user: {
            id: user,
            email: "teste@example.com",
            aud: "authenticated",
            role: "authenticated",
            factors: [],
          },
        }),
      );
    },
    { jwt, user },
  );
  await page.route("https://test-project.supabase.co/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      headers = {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
      };
    const reply = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, body: JSON.stringify(body) });
    if (url.pathname.includes("/auth/"))
      return reply({ id: user, email: "teste@example.com", factors: [] });
    const name = url.pathname.split("/").pop()!,
      body = req.postDataJSON() || {};
    if (url.pathname.includes("/rpc/")) {
      calls.push({ name, body });
      if (name === "finance_entry") {
        const p = body.p_record,
          ad = body.p_action === "ad";
        const order =
          body.p_action === "create"
            ? record({
                name: p.name,
                client_id: p.client_id,
                amount_cents: p.total_cents,
                due_date: p.due_date,
              })
            : data.one_off_charges?.find((o) => o.id === p.order_id);
        if (body.p_action === "create") {
          (data.one_off_charges ||= []).unshift(order!);
          data.accounts_receivable.push(
            record({
              name: p.name,
              client_id: p.client_id,
              source_id: order!.id,
              amount_cents: p.total_cents,
              due_date: p.due_date,
            }),
          );
        }
        const account = ad
          ? undefined
          : data.accounts_receivable.find((a) => a.source_id === order!.id)!;
        if (account) account.paid_cents += p.amount_cents;
        if (body.p_action === "finish") order!.finalized_on = p.date;
        if (p.amount_cents)
          (data.payments ||= []).unshift(
            record({
              name: ad ? p.name : order!.name,
              client_id: order?.client_id,
              source_id: account?.id,
              amount_cents: p.amount_cents,
              due_date: p.date,
              details: ad
                ? {
                    direction: "expense",
                    kind: "ad",
                    platform: p.name,
                    method: p.method,
                  }
                : { direction: "income", method: p.method },
            }),
          );
        return reply(order?.id || randomUUID());
      }
      if (name === "edit_billing_charge" || name === "delete_billing_charge") {
        const table = body.p_scope === "monthly" ? "subscriptions"
          : body.p_scope === "oneoff" ? "one_off_charges" : "accounts_receivable";
        const found = data[table].find(a => a.id === body.p_id)!;
        if (name === "edit_billing_charge") Object.assign(found, body.p_record);
        else found.deleted_at = new Date().toISOString();
        return reply(null);
      }
      if (name === "record_billing_payment") {
        const a = data.accounts_receivable.find(
          (a) => a.id === body.p_account,
        )!;
        a.paid_cents += body.p_amount;
        a.status = a.paid_cents === a.amount_cents ? "Pago" : "Parcial";
        const p = record({
          name: a.name,
          source_id: a.id,
          client_id: client,
          amount_cents: body.p_amount,
          due_date: body.p_date,
          details: { direction: "income", method: body.p_method },
        });
        (data.payments ||= []).push(p);
        (data.billing_documents ||= []).push(
          record({
            name: "Recibo TESTE",
            source_id: p.id,
            client_id: client,
            amount_cents: p.amount_cents,
            details: {
              kind: "Recibo",
              number: "REC-TESTE",
              payment_date: p.due_date || "",
              method: body.p_method,
              items_json: JSON.stringify([
                { name: p.name, quantity: 1, unit_cents: p.amount_cents },
              ]),
            },
          }),
        );
        return reply(p.id);
      }
      if (name === "save_monthly_charge") {
        const r = record(body.p_record as Partial<RecordData>);
        (data.subscriptions ||= []).push(r);
        return reply(r.id);
      }
      if (name === "save_oneoff_charge") {
        const r = record(body.p_record as Partial<RecordData>);
        (data.one_off_charges ||= []).push(r);
        for (const part of body.p_plan as {
          amount_cents: number;
          due_date: string;
        }[])
          (data.accounts_receivable ||= []).push(
            record({
              name: r.name,
              client_id: r.client_id,
              source_id: r.id,
              amount_cents: part.amount_cents,
              due_date: part.due_date,
              status: "Pendente",
            }),
          );
        return reply(r.id);
      }
      if(name==='save_billing_document'){
        const saved=body.p_record as RecordData;const old=data.billing_documents?.find(r=>r.id===body.p_id);
        const r=record({...saved,id:old?.id||randomUUID(),details:{...saved.details,number:old?.details.number||'ORC-TESTE-'+(data.billing_documents?.length||0)}});
        if(old)Object.assign(old,r);else(data.billing_documents||=[]).push(r);return reply(r.id);
      }
      return reply(0);
    }
    if (name === "organization_members")
      return reply({
        organization_id: org,
        role: "admin",
        organizations: { name: "MTS ARTS" },
      });
    if (req.method() === "POST") {
      const row = record(body);
      (data[name] ||= []).push(row);
      return reply([{ id: row.id }]);
    }
    if (req.method() === "PATCH") {
      const id = url.searchParams.get("id")?.replace("eq.", ""),
        row = data[name]?.find((r) => r.id === id);
      if (row) Object.assign(row, body);
      return reply(row ? [{ id: row.id }] : []);
    }
    const start=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||1000);
    return reply((data[name] || []).slice(start,start+limit));
  });
  return { data, calls };
}

test("financeiro separa entrada parcial, anúncio e pedido finalizado", async ({
  page,
}, info) => {
  const { calls, data } = await fixture(page);
  data.clients = [];
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const metrics = page.locator(".finance .b-metric strong");
  await page.goto("/financeiro");
  await button("Novo pedido").click();
  await expect(page.getByLabel("Cliente", { exact: true })).toHaveCount(0);
  const name = page.getByLabel("Nome do pedido");
  await name.fill("  ");
  await page.getByLabel("Valor total (R$)").fill("100");
  await button("Salvar pedido").click();
  await expect(name).toBeFocused();
  expect(
    await name.evaluate((el: HTMLInputElement) => el.validity.patternMismatch),
  ).toBe(true);
  await name.fill("Logotipo da Ana");
  await page.getByLabel("Tipo de entrada").selectOption("%");
  await page.getByLabel("Entrada (%)").fill("60");
  await expect(page.getByRole("dialog")).toContainText("60% pago");
  expect(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  if (process.env.MTS_QA_DIR)
    await page.screenshot({
      scale: "css",
      path:
        process.env.MTS_QA_DIR + "/finance-form-" + info.project.name + ".png",
    });
  await button("Salvar pedido").click();
  await expect(page.getByText("60% pago", { exact: true })).toBeVisible();
  expect(data.clients).toEqual([]);
  expect(
    calls.find((c) => c.name === "finance_entry")?.body.p_record,
  ).not.toHaveProperty("client_id");
  await page.getByLabel("Buscar pedido ou cliente").fill("ana");
  await expect(page.getByText("Logotipo da Ana")).toBeVisible();
  await expect(page.getByText("Cliente não informado")).toHaveCount(0);
  await expect(metrics).toHaveText([
    /60,00/,
    /R\$\s0,00/,
    /R\$\s0,00/,
    /R\$\s0,00/,
  ]);
  await button("Lançar anúncio").click();
  await page
    .getByLabel("Plataforma ou campanha", { exact: true })
    .fill("Meta Ads");
  await page.getByLabel("Valor do anúncio (R$)").fill("15,90");
  await button("Salvar anúncio").click();
  await expect(page.getByText("Meta Ads")).toBeVisible();
  await expect(page.getByLabel("Dia e total dos lançamentos")).toContainText(
    "15,90",
  );
  await expect(page.getByRole("searchbox")).toBeVisible();
  if (process.env.MTS_QA_DIR) {
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
    await page.screenshot({
      scale: "css",
      path:
        process.env.MTS_QA_DIR + "/finance-ads-" + info.project.name + ".png",
      fullPage: true,
    });
  }
  await expect(metrics.nth(3)).toContainText(/-R\$\s15,90/);
  await button("Pedidos").click();
  await button("Finalizar").click();
  await expect(page.getByLabel("Restante recebido (R$)")).toHaveValue("40,00");
  await page.getByLabel("Restante recebido (R$)").fill("30");
  await button("Finalizar pedido").click();
  await expect(page.getByRole("alert")).toContainText("todo o saldo");
  await page.getByLabel("Restante recebido (R$)").fill("40");
  await button("Finalizar pedido").click();
  await expect(page.getByText("100% pago")).toBeVisible();
  await expect(metrics).toHaveText([/100,00/, /100,00/, /15,90/, /84,10/]);
  await page.reload();
  await button("Entradas").click();
  await page.getByLabel("Dia e total dos lançamentos").selectOption(day);
  await expect(page.getByLabel("Dia e total dos lançamentos")).toContainText(
    "100,00",
  );
  await expect(
    page.getByRole("row").filter({ hasText: "Logotipo" }),
  ).toHaveCount(2);
  expect(
    calls.filter((c) => c.name === "finance_entry").map((c) => c.body.p_action),
  ).toEqual(["create", "ad", "finish"]);
  await page.getByLabel("Mês do resumo").fill("2020-01");
  await expect(page.getByText("Nenhuma entrada neste mês.")).toBeVisible();
  await expect(metrics.nth(3)).toContainText(/R\$\s0,00/);
});

test("financeiro mantém a leitura dos pedidos no desktop e celular", async ({
  page,
}, info) => {
  const { data } = await fixture(page);
  const closed = "2026-12-12";
  data.clients = [
    record({ name: "Ana Lima" }),
    record({ name: "Café Central" }),
    record({ name: "Lucas Reis" }),
  ];
  data.one_off_charges = [
    "Logotipo",
    "Identidade visual",
    "Cartão digital",
  ].map((name, i) =>
    record({
      name,
      client_id: data.clients[i].id,
      amount_cents: [10000, 40000, 8000][i],
      finalized_on: i === 1 ? closed : null,
    }),
  );
  data.accounts_receivable = data.one_off_charges.map((o, i) =>
    record({
      source_id: o.id,
      name: o.name,
      client_id: o.client_id,
      amount_cents: o.amount_cents,
      paid_cents: [6000, 40000, 0][i],
    }),
  );
  data.payments = data.accounts_receivable
    .slice(0, 2)
    .map((a) =>
      record({
        source_id: a.id,
        amount_cents: a.paid_cents,
        due_date: closed,
        name: a.name,
        client_id: a.client_id,
        details: { direction: "income", method: "Pix" },
      }),
    );
  data.payments.push(
    record({
      name: "Anúncio · Meta Ads",
      amount_cents: 5000,
      due_date: closed,
      details: {
        direction: "expense",
        kind: "ad",
        platform: "Meta Ads",
        method: "Pix",
      },
    }),
  );
  await page.goto("/financeiro");
  await page.getByLabel("Mês do resumo").fill("2026-12");
  await expect(page.getByText("Finalizado 12/12/2026")).toBeVisible();
  await page.getByLabel("Mês do resumo").blur();
  await page.evaluate(() => document.fonts.ready);
  if (process.env.MTS_QA_DIR)
    await page.screenshot({
      scale: "css",
      path: process.env.MTS_QA_DIR + "/finance-" + info.project.name + ".png",
      fullPage: true,
    });
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  for (const width of [320, 390, 768, 851, 1024, 1200, 1536]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      String(width),
    ).toBe(true);
  }
  await page.getByLabel("Situação do pedido").selectOption("Finalizados");
  await expect(page.getByText("Ana Lima")).toHaveCount(0);
  await page.getByLabel("Situação do pedido").selectOption("Todos");
  await page.getByLabel("Buscar pedido ou cliente").fill("ana");
  await page.getByRole("button", { name: "Receber", exact: true }).click();
  await page.getByLabel("Valor recebido (R$)").fill("20");
  await page.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(page.getByText("80% pago")).toBeVisible();
});

test("endereço antigo de sites abre as cobranças mensais após entrar", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/sites");
  await expect(page).toHaveURL(/\/cobrancas-mensais$/);
  await expect(
    page.getByRole("heading", { name: "Cobranças mensais", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Este caminho não está disponível.")).toHaveCount(0);
});

test("registra pagamento parcial pela visão geral e consulta recibo e histórico", async ({
  page,
}) => {
  const f = await fixture(page);
  await page.goto("/");
  await expect(page.getByText("CLIENTE TESTE", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Receber", exact: true }).click();
  await page.getByLabel("Valor recebido (R$)").fill("40,01");
  await page.getByLabel("Data do pagamento").fill(day);
  await page.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.locator('.b-status[data-status="Parcialmente pago"]'),
  ).toBeVisible();
  expect(
    f.calls.find((c) => c.name === "record_billing_payment")?.body,
  ).toMatchObject({
    p_amount: 4001,
    p_method: "Pix",
    p_date: day,
    p_account: account,
  });
  await page
    .getByRole("button", { name: "Histórico de TESTE Hospedagem" })
    .click();
  await expect(
    page.getByRole("dialog").getByText(/40,01/).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Recibos", exact: true }).click();
  await expect(page.getByText("Recibo TESTE", { exact: true })).toBeVisible();
  expect(f.data.payments).toHaveLength(1);
});
test('edita o cadastro sem perder o vínculo e o perfil reflete a alteração',async({page})=>{
 const f=await fixture(page);await page.goto('/clientes');await page.getByRole('button',{name:'CLIENTE TESTE',exact:true}).click();await page.getByRole('button',{name:'Editar cliente',exact:true}).click();await page.getByLabel('Nome do cliente ou empresa').fill('CLIENTE TESTE ATUALIZADO');await page.getByRole('dialog').last().getByRole('button',{name:'Salvar',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(1);await expect(page.getByRole('heading',{name:'CLIENTE TESTE ATUALIZADO'})).toBeVisible();expect(f.data.clients[0].id).toBe(client);expect(f.data.accounts_receivable[0].client_id).toBe(client);
});
test('cria cobrança avulsa 40/60 e envia as parcelas exatas ao servidor',async({page})=>{
 const f=await fixture(page);await page.goto('/cobrancas-avulsas?novo=1');await page.getByLabel('Cliente',{exact:true}).selectOption(client);await page.getByLabel('Serviço',{exact:true}).fill('TESTE Projeto avulso');await page.getByLabel('Valor total (R$)').fill('159,90');await page.getByLabel('Condição de pagamento').selectOption('40% de entrada / 60% na entrega');await page.getByRole('button',{name:'Salvar',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);expect(f.calls.find(c=>c.name==='save_oneoff_charge')?.body.p_plan).toEqual([{amount_cents:6396,due_date:day,label:'Entrada (40%)'},{amount_cents:9594,due_date:day,label:'Entrega (60%)'}]);await expect(page.getByRole('button',{name:'Editar parcelas'})).toBeVisible();
});
test('salva, edita e duplica um documento com os dados do cliente',async({page})=>{
 const f=await fixture(page);await page.goto('/documentos?novo=1');await page.getByLabel('Título',{exact:true}).fill('TESTE Orçamento salvo');await page.getByLabel('Cliente',{exact:true}).selectOption(client);await page.getByLabel('Serviço 1',{exact:true}).fill('TESTE Design');await page.getByLabel('Unitário (R$)').fill('100,01');await page.getByRole('button',{name:'Salvar documento'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'Editar TESTE Orçamento salvo',exact:true}).click();await page.getByLabel('Título',{exact:true}).fill('TESTE Orçamento editado');await page.getByRole('button',{name:'Salvar documento'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'Duplicar TESTE Orçamento editado'}).click();await expect(page.getByLabel('Título',{exact:true})).toHaveValue('TESTE Orçamento editado (cópia)');await page.getByRole('button',{name:'Salvar documento'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);expect(f.data.billing_documents).toHaveLength(2);const call=f.calls.find(c=>c.name==='save_billing_document')!;expect((call.body.p_record as RecordData).client_id).toBe(client);expect(JSON.parse(String((call.body.p_record as RecordData).details.client_json)).phone).toBe('11999999999');
});
test('carrega registros depois do limite de mil sem esconder o cliente',async({page})=>{
 const f=await fixture(page);for(let i=0;i<1001;i++)f.data.clients.push(record({name:`CLIENTE DE TESTE ${i}`,phone:'11999999999'}));await page.goto('/clientes');await page.getByLabel('Buscar cliente').fill('CLIENTE DE TESTE 1000');await expect(page.getByRole('button',{name:'CLIENTE DE TESTE 1000',exact:true})).toBeVisible();
});
test("cliente salvo aparece no perfil e preenche o WhatsApp da mensalidade", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/clientes?novo=1");
  await page
    .getByLabel("Nome do cliente ou empresa")
    .fill("SEGUNDO CLIENTE TESTE");
  await page.getByLabel("WhatsApp com DDD").fill("21988888888");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "SEGUNDO CLIENTE TESTE", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Nova mensalidade", exact: true })
    .click();
  await expect(page.getByLabel("WhatsApp do cliente")).toHaveValue(
    "21988888888",
  );
  await page.getByLabel("Nome ou descrição do serviço").fill("TESTE Site");
  await page.getByLabel("Valor mensal (R$)").fill("29,90");
  await page.getByLabel("Dia fixo de vencimento").fill("30");
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(
    page.getByRole("dialog").getByText("TESTE Site", { exact: true }),
  ).toBeVisible();
});
test("WhatsApp escolhe o modelo, permite editar e registra somente a abertura", async ({
  page,
}) => {
  const f = await fixture(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await expect(page.getByLabel("Mensagem de cobrança")).toHaveValue(
    /Hoje vence/,
  );
  await expect(page.getByLabel("Mensagem de cobrança")).toHaveValue(
    /teste@example.com/,
  );
  await page.getByLabel("Mensagem de cobrança").fill("Mensagem revisada TESTE");
  await page.evaluate(() => {
    window.open = () =>
      ({ opener: null, location: { replace: () => {} } }) as unknown as Window;
  });
  await page
    .getByRole("button", { name: "Abrir WhatsApp", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    f.calls.find((c) => c.name === "log_billing_whatsapp")?.body,
  ).toMatchObject({ p_account: account, p_message: "Mensagem revisada TESTE" });
});
test("deep link da notificação abre a cobrança correta e filtros funcionam", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/cobrancas-avulsas?cobranca=" + account);
  await expect(
    page.getByRole("dialog", { name: "TESTE Hospedagem" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("combobox", { name: "Filtrar status" })
    .selectOption("Pago");
  await expect(
    page.getByText("Nenhum resultado neste filtro.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Filtrar status" })
    .selectOption("Todos");
  await expect(page.getByText("CLIENTE TESTE", { exact: true })).toBeVisible();
});

test("separa cadastro e cobrança mensal, edita a competência e confirma exclusão", async ({
  page,
}, info) => {
  const { data, calls } = await fixture(page);
  data.company_settings[0].details = {};
  const sub = record({
    name: "Hospedagem",
    client_id: client,
    category: "Site",
    amount_cents: 15000,
    status: "Ativa",
    due_date: day,
    details: { billing_day: 10, cost_cents: 4500 },
  });
  data.subscriptions = [sub];
  Object.assign(data.accounts_receivable[0], {
    source_id: sub.id,
    name: sub.name,
    amount_cents: 15000,
    paid_cents: 3000,
  });
  await page.goto("/cobrancas-mensais");
  const snapshot = async (step: string) => {
    if (process.env.MTS_QA_DIR) {
      await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
      await page.screenshot({
        scale: "css",
        path:
          process.env.MTS_QA_DIR +
          "/mts-" +
          info.project.name +
          "-" +
          step +
          ".png",
      });
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  };
  await expect(
    page.getByRole("button", { name: "Cobrar", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Nova mensalidade")).toHaveCount(0);
  const actionButtons = page.locator(".b-row-actions button");
  expect(
    await actionButtons.evaluateAll(
      (nodes) =>
        new Set(
          nodes.map((n) =>
            Math.round(
              n.getBoundingClientRect().y +
                n.getBoundingClientRect().height / 2,
            ),
          ),
        ).size,
    ),
  ).toBe(1);
  await snapshot("cobrar");
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await expect(page.getByLabel("Mensagem de cobrança")).toHaveValue(
    /120,00[\s\S]*32998167347/,
  );
  await snapshot("pix");
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Editar cobrança Hospedagem" })
    .click();
  await page.getByLabel("Valor da cobrança (R$)").fill("155,00");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText(/125,00/)).toBeVisible();
  await page
    .getByRole("button", { name: "Excluir cobrança Hospedagem" })
    .click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(page.getByText("Nenhuma cobrança nesta seleção.")).toBeVisible();
  expect(
    calls.find((c) => c.name === "delete_billing_charge")?.body.p_scope,
  ).toBe("account");
  await page.getByRole("button", { name: "Cadastrar mensalidades" }).click();
  await expect(page.getByText("Serviços mensais")).toBeVisible();
  await expect(page.getByLabel("Competência")).toHaveCount(0);
  await snapshot("cadastro");
  await page.getByRole("button", { name: "Nova mensalidade" }).click();
  await page.getByLabel("Cliente", { exact: true }).selectOption(client);
  await page.getByLabel("Nome ou descrição do serviço").fill("Manutenção");
  await page.getByLabel("Valor mensal (R$)").fill("80,50");
  await page.getByLabel("Custo mensal (R$)").fill("20,50");
  await expect(page.locator("output")).toContainText("60,00");
  await page.locator("output").scrollIntoViewIfNeeded();
  await snapshot("form");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(data.subscriptions[1].details.cost_cents).toBe(2050);
  await page.goto("/");
  await expect(page.locator(".b-metric").first()).toContainText("165,00");
});
test("explica a função de notificações ausente em vez de exibir non-2xx", async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      value: {
        permission: "granted",
        requestPermission: async () => "granted",
      },
    });
    if (!("PushManager" in window))
      Object.defineProperty(window, "PushManager", { value: {} });
  });
  await page.route("**/functions/v1/billing-push", (route) =>
    route.fulfill({
      status: 404,
      json: { code: "NOT_FOUND", message: "Requested function was not found" },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.goto("/notificacoes");
  await page.getByRole("button", { name: "Ativar neste aparelho" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "billing-push" }),
  ).toContainText("não foi encontrada");
});

test("permite revisar e excluir avulsas com pagamentos", async ({ page }) => {
  const { data, calls } = await fixture(page);
  const one = record({
    name: "Logo",
    amount_cents: 10001,
    client_id: client,
    due_date: day,
  });
  data.one_off_charges = [one];
  Object.assign(data.accounts_receivable[0], {
    name: "Logo",
    source_id: one.id,
    paid_cents: 10001,
  });
  await page.goto("/cobrancas-avulsas");
  await page.getByRole("button", { name: "Editar parcelas" }).click();
  await expect(page.getByLabel("Parcela 1 (R$)")).toHaveValue("100,01");
  await expect(page.getByLabel("Cliente", { exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Editar cobrança Logo" }).click();
  await page.getByLabel("Valor da cobrança (R$)").fill("95");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("alert")).toContainText("recebido");
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Excluir serviço avulso Logo" })
    .click();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(calls.some((c) => c.name === "delete_billing_charge")).toBe(false);
  await page
    .getByRole("button", { name: "Excluir serviço avulso Logo" })
    .click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(
    page.getByRole("button", { name: "Editar parcelas" }),
  ).toHaveCount(0);
  expect(
    calls.find((c) => c.name === "delete_billing_charge")?.body.p_scope,
  ).toBe("oneoff");
});
test("ativa o aparelho e testa push com respostas confirmadas", async ({
  page,
}) => {
  await fixture(page);
  const actions: string[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(window, "Notification", {
      value: {
        permission: "granted",
        requestPermission: async () => "granted",
      },
    });
    if (!("PushManager" in window))
      Object.defineProperty(window, "PushManager", { value: {} });
    const sub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/TEST",
      options: {},
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/TEST" }),
    };
    const fake = { pushManager: { getSubscription: async () => sub } };
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register: async () => fake, ready: Promise.resolve(fake) },
    });
  });
  await page.route("**/functions/v1/billing-push", (route) => {
    const action = route.request().postDataJSON().action;
    actions.push(action);
    return route.fulfill({
      json:
        action === "config"
          ? { publicKey: "BAAA" }
          : action === "subscribe"
            ? { registered: true }
            : { accepted: true },
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto("/notificacoes");
  await page.getByRole("button", { name: "Ativar neste aparelho" }).click();
  await expect(page.getByLabel("Enviar lembretes Web Push")).toBeChecked();
  await page.getByRole("button", { name: "Testar notificação" }).click();
  await expect(page.getByText(/aceitou o teste/)).toBeVisible();
  expect(actions).toEqual(["config", "subscribe", "test"]);
});

test("aplica os novos modelos com Pix a uma configuração personalizada", async ({
  page,
}) => {
  const { data } = await fixture(page);
  await page.goto("/configuracoes");
  await expect(page.getByLabel("Chave Pix")).toHaveValue("teste@example.com");
  await page.getByRole("button", { name: "Mensagens", exact: true }).click();
  await page
    .getByRole("button", { name: "Usar modelos com Pix de celular" })
    .click();
  await page.getByRole("button", { name: "Salvar configurações" }).click();
  await expect
    .poll(() => data.company_settings[0].details.pix_key)
    .toBe("32998167347");
  await page.goto("/");
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await expect(page.getByLabel("Mensagem de cobrança")).toHaveValue(
    /Pix \(celular\)[\s\S]*Matheus de Souza Carvalho/,
  );
});
