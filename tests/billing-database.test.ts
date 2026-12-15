import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
const org = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222",
  user = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  outsider = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  _sales = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const client = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
async function as(id: string) {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;`,
  );
}
beforeAll(async () => {
  await db.exec(
    `create role anon nologin;create role authenticated nologin;create schema auth;create schema storage;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid,name text,bucket_id text);alter table storage.objects enable row level security;create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(name,'/')$$;grant usage on schema public to authenticated;`,
  );
  await db.exec(
    `create role service_role nologin bypassrls;alter default privileges in schema public grant all on tables to anon,authenticated;create table auth.mfa_factors(user_id uuid,status text);create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;`,
  );
  await db.exec(
    readFileSync("supabase/migrations/20261211171849_foundation.sql", "utf8"),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261211174405_security_workflows.sql",
      "utf8",
    ),
  );
  // Existing records are inserted BEFORE the upgrade to verify preservation.
  await db.exec(`insert into organizations(id,name) values('77777777-7777-4777-8777-777777777777','TESTE LEGADO');
  insert into websites(id,organization_id,name,amount_cents,due_date,details) values('88888888-8888-4888-8888-888888888888','77777777-7777-4777-8777-777777777777','TESTE Site anterior',2990,'2026-12-30','{"url":"https://example.com"}');
  insert into accounts_receivable(id,organization_id,name,status,amount_cents,paid_cents,due_date) values('99999999-9999-4999-8999-999999999999','77777777-7777-4777-8777-777777777777','TESTE Conta anterior','Parcial',2990,1000,'2026-12-30');
  insert into payments(organization_id,name,status,source_id,amount_cents,due_date,details) values('77777777-7777-4777-8777-777777777777','TESTE Pagamento anterior','Confirmado','99999999-9999-4999-8999-999999999999',1000,'2026-12-10','{"direction":"income","method":"Pix"}');`);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261211185144_simple_billing.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261212200234_manage_charges.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261214194643_finance_orders.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261215004407_finance_order_name.sql",
      "utf8",
    ),
  );
  await db.exec(
    `insert into auth.users values('${user}'),('${outsider}');insert into organizations(id,name) values('${org}','TESTE'),('${other}','TESTE OUTRA');insert into organization_members values('${org}','${user}','admin'),('${other}','${outsider}','admin');insert into clients(id,organization_id,name,phone) values('${client}','${org}','TESTE CLIENTE','5511999999999');`,
  );
}, 30000);
afterAll(() => db.close());
describe("Migração de cobranças", () => {
  it("preserva sites, contas e pagamentos cadastrados antes da atualização", async () => {
    const site = await db.query<{ amount: number; name: string; url: string }>(
      `select amount_cents::int amount,name,details->>'url' url from websites where id='88888888-8888-4888-8888-888888888888'`,
    );
    expect(site.rows[0]).toEqual({
      amount: 2990,
      name: "TESTE Site anterior",
      url: "https://example.com",
    });
    const account = await db.query<{
      amount: number;
      paid: number;
      date: string;
    }>(
      `select amount_cents::int amount,paid_cents::int paid,due_date::text date from accounts_receivable where id='99999999-9999-4999-8999-999999999999'`,
    );
    expect(account.rows[0]).toEqual({
      amount: 2990,
      paid: 1000,
      date: "2026-12-30",
    });
    const payment = await db.query<{ amount: number; date: string }>(
      `select amount_cents::int amount,due_date::text date from payments where source_id='99999999-9999-4999-8999-999999999999'`,
    );
    expect(payment.rows[0]).toEqual({ amount: 1000, date: "2026-12-10" });
  });
  it("aplica todas as migrations e preserva isolamento", async () => {
    await as(outsider);
    expect((await db.query("select * from clients")).rows).toHaveLength(0);
    await expect(db.query(`select sync_billing('${org}')`)).rejects.toThrow();
    await expect(
      db.query(`select private.billing_sync('${org}')`),
    ).rejects.toThrow();
  });
  it("limita os dias ao último dia, inclusive em ano bissexto", async () => {
    await as(user);
    const { rows } = await db.query<{ d: string }>(
      "select private.billing_due_date(31,'2027-02-01')::text d union all select private.billing_due_date(30,'2028-02-01')::text",
    );
    expect(rows.map((r) => r.d)).toEqual(["2027-02-28", "2028-02-29"]);
  });
});
let subscription: string, oneoff: string, accountId: string, paymentId: string;
const command = "10000000-0000-4000-8000-000000000001",
  paymentKey = "10000000-0000-4000-8000-000000000002";
const monthly = {
  client_id: client,
  name: "TESTE Site dia 31",
  category: "Site",
  status: "Ativa",
  amount_cents: 10001,
  due_date: "2026-12-30",
  details: { billing_day: 31, url: "https://example.com" },
};
describe("Recorrência, pagamentos e documentos reais no PostgreSQL", () => {
  it("emite a primeira data exata e depois limita os dias por competência, sem duplicar", async () => {
    await as(user);
    const saved = await db.query<{ id: string }>(
      `select save_monthly_charge($1,null,$2::jsonb) id`,
      [org, JSON.stringify(monthly)],
    );
    subscription = saved.rows[0].id;
    await db.query(`select generate_invoices($1,'2027-02-01')`, [org]);
    await db.query(`select generate_invoices($1,'2027-02-01')`, [org]);
    const r = await db.query<{ due: string; amount: number }>(
      `select due_date::text due,amount_cents::int amount from accounts_receivable where source_id=$1 order by due_date`,
      [subscription],
    );
    expect(r.rows.map((r) => r.due)).toEqual([
      "2026-12-30",
      "2027-01-31",
      "2027-02-28",
    ]);
    expect(r.rows.every((r) => r.amount === 10001)).toBe(true);
  });
  it("rejeita categorias e dias inválidos e clientes de outra organização", async () => {
    for (const changes of [
      { details: { billing_day: 32 } },
      { category: "Inválida" },
      { status: null },
      { client_id: outsider },
    ])
      await expect(
        db.query("select save_monthly_charge($1,null,$2::jsonb)", [
          org,
          JSON.stringify({ ...monthly, ...changes }),
        ]),
      ).rejects.toThrow();
  });
  it("preserva faturas já emitidas ao editar e permite vários serviços por cliente", async () => {
    await db.query("select save_monthly_charge($1,$2,$3::jsonb)", [
      org,
      subscription,
      JSON.stringify({ ...monthly, amount_cents: 15000 }),
    ]);
    await db.query("select generate_invoices($1,'2027-03-01')", [org]);
    const rows = await db.query<{ amount: number }>(
      `select amount_cents::int amount from accounts_receivable where source_id=$1 order by due_date`,
      [subscription],
    );
    expect(rows.rows.map((r) => r.amount)).toEqual([
      10001, 10001, 10001, 15000,
    ]);
    await db.query("select save_monthly_charge($1,null,$2::jsonb)", [
      org,
      JSON.stringify({
        ...monthly,
        name: "TESTE Hospedagem",
        category: "Hospedagem",
        status: "Pausada",
      }),
    ]);
    expect(
      (
        await db.query("select id from subscriptions where client_id=$1", [
          client,
        ])
      ).rows,
    ).toHaveLength(2);
  });
  it("cria o parcelamento exato uma vez e recusa somas incorretas", async () => {
    const record = JSON.stringify({
        name: "TESTE Identidade",
        client_id: client,
        amount_cents: 10001,
        details: { condition: "Pix parcelado" },
      }),
      plan = JSON.stringify([
        { amount_cents: 3334, due_date: "2026-12-11" },
        { amount_cents: 3334, due_date: "2027-01-11" },
        { amount_cents: 3333, due_date: "2027-02-11" },
      ]);
    await expect(
      db.query("select save_oneoff_charge($1,null,$2::jsonb,$3::jsonb,$4)", [
        org,
        record,
        '[{"amount_cents":10000,"due_date":"2026-12-11"}]',
        command,
      ]),
    ).rejects.toThrow("soma");
    const first = await db.query<{ id: string }>(
      "select save_oneoff_charge($1,null,$2::jsonb,$3::jsonb,$4) id",
      [org, record, plan, command],
    );
    oneoff = first.rows[0].id;
    const second = await db.query<{ id: string }>(
      "select save_oneoff_charge($1,null,$2::jsonb,$3::jsonb,$4) id",
      [org, record, plan, command],
    );
    expect(second.rows[0].id).toBe(oneoff);
    const rows = await db.query<{ id: string; amount: number }>(
      "select id,amount_cents::int amount from accounts_receivable where source_id=$1 order by due_date",
      [oneoff],
    );
    expect(rows.rows.map((r) => r.amount)).toEqual([3334, 3334, 3333]);
    accountId = rows.rows[0].id;
  });
  it("confirma pagamento parcial com data real e recibo imutável, de forma idempotente", async () => {
    const args = [accountId, 1000, "Pix", "2026-12-10", paymentKey];
    const result = await db.query<{ id: string }>(
      "select record_billing_payment($1,$2,$3,$4,$5) id",
      args,
    );
    paymentId = result.rows[0].id;
    await db.query("select record_billing_payment($1,$2,$3,$4,$5)", args);
    expect(
      (
        await db.query("select id from payments where source_id=$1", [
          accountId,
        ])
      ).rows,
    ).toHaveLength(1);
    const paid = await db.query<{ paid: number }>(
      "select paid_cents::int paid from accounts_receivable where id=$1",
      [accountId],
    );
    expect(paid.rows[0].paid).toBe(1000);
    const receipt = await db.query<{
      date: string;
      amount: number;
      kind: string;
    }>(
      `select details->>'payment_date' date,amount_cents::int amount,details->>'kind' kind from billing_documents where source_id=$1`,
      [paymentId],
    );
    expect(receipt.rows).toEqual([
      { date: "2026-12-10", amount: 1000, kind: "Recibo" },
    ]);
    const txn = await db.query<{ date: string }>(
      "select due_date::text date from financial_transactions where source_id=$1",
      [paymentId],
    );
    expect(txn.rows[0].date).toBe("2026-12-10");
    await expect(
      db.query("select record_billing_payment($1,1001,'Pix','2026-12-10',$2)", [
        accountId,
        paymentKey,
      ]),
    ).rejects.toThrow("confirmação");
    const rid = (
      await db.query<{ id: string }>(
        "select id from billing_documents where source_id=$1",
        [paymentId],
      )
    ).rows[0].id;
    await expect(
      db.query("select save_billing_document($1,$2,$3::jsonb,'[]'::jsonb,$4)", [
        org,
        rid,
        JSON.stringify({
          name: "Alterado",
          source_id: paymentId,
          details: { kind: "Contrato" },
        }),
        crypto.randomUUID(),
      ]),
    ).rejects.toThrow();
  });
  it("impede sobrepagamento, comprovante externo e cancelamento de cobrança com pagamento", async () => {
    await expect(
      db.query("select record_billing_payment($1,9999,'Pix','2026-12-10',$2)", [
        accountId,
        crypto.randomUUID(),
      ]),
    ).rejects.toThrow();
    await expect(
      db.query(
        "select record_billing_payment($1,100,'Pix','2026-12-10',$2,'outra/payments/proof.pdf')",
        [accountId, crypto.randomUUID()],
      ),
    ).rejects.toThrow("Comprovante");
    await expect(
      db.query("select cancel_billing_account($1)", [accountId]),
    ).rejects.toThrow("histórico");
    expect(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from payments where source_id=$1",
          [accountId],
        )
      ).rows[0].n,
    ).toBe(1);
  });
  it("registra abertura de WhatsApp sem simular envio ou entrega", async () => {
    await db.query("select log_billing_whatsapp($1,$2)", [
      accountId,
      "TESTE mensagem editada",
    ]);
    const logs = await db.query<{
      status: string;
      kind: string;
      description: string;
    }>(
      `select status,details->>'kind' kind,details->>'message' description from lead_activities where source_id=$1`,
      [accountId],
    );
    expect(logs.rows).toEqual([
      {
        status: "Aberta",
        kind: "whatsapp_open",
        description: "TESTE mensagem editada",
      },
    ]);
  });
  it("salva documentos numerados com snapshot do cliente e itens e duplica com novo número", async () => {
    const record = JSON.stringify({
        name: "TESTE orçamento",
        client_id: client,
        details: { kind: "Orçamento", discount_cents: 100 },
      }),
      items = JSON.stringify([
        { name: "TESTE Design", quantity: 2, unit_cents: 5000 },
      ]),
      key = crypto.randomUUID();
    const result = await db.query<{ id: string }>(
      "select save_billing_document($1,null,$2::jsonb,$3::jsonb,$4) id",
      [org, record, items, key],
    );
    await db.query(
      "select save_billing_document($1,null,$2::jsonb,$3::jsonb,$4)",
      [org, record, items, key],
    );
    const row = await db.query<{
      amount: number;
      number: string;
      client_json: string;
    }>(
      `select amount_cents::int amount,details->>'number' number,details->>'client_json' client_json from billing_documents where id=$1`,
      [result.rows[0].id],
    );
    expect(row.rows[0].amount).toBe(9900);
    expect(row.rows[0].number).toMatch(/^ORC-\d{4}-00001$/);
    expect(JSON.parse(row.rows[0].client_json).name).toBe("TESTE CLIENTE");
    await db.query(
      "select save_billing_document($1,null,$2::jsonb,$3::jsonb,$4)",
      [org, record, items, crypto.randomUUID()],
    );
    expect(
      (
        await db.query(
          `select id from billing_documents where details->>'kind'='Orçamento'`,
        )
      ).rows,
    ).toHaveLength(2);
  });
  it("gera relatório a partir dos pagamentos confirmados e recusa recibo inventado", async () => {
    const record = JSON.stringify({
      name: "TESTE relatório",
      details: {
        kind: "Relatório financeiro",
        report_from: "2026-12-01",
        report_to: "2026-12-31",
      },
    });
    const result = await db.query<{ id: string }>(
      "select save_billing_document($1,null,$2::jsonb,'[]'::jsonb,$3) id",
      [org, record, crypto.randomUUID()],
    );
    const rows = await db.query<{ report: string }>(
      `select details->>'report_json' report from billing_documents where id=$1`,
      [result.rows[0].id],
    );
    expect(JSON.parse(rows.rows[0].report)[0].amount_cents).toBe(1000);
    await expect(
      db.query(
        "select save_billing_document($1,null,$2::jsonb,'[]'::jsonb,$3)",
        [
          org,
          JSON.stringify({
            name: "Recibo falso",
            source_id: client,
            details: { kind: "Recibo" },
          }),
          crypto.randomUUID(),
        ],
      ),
    ).rejects.toThrow("confirmado");
  });
  it("agenda lembretes idempotentes, elimina cobranças pagas/pausadas e protege o dispatcher", async () => {
    await db.exec("reset role");
    await db.query(
      `insert into billing_notification_settings(organization_id,push_enabled,time_local) values($1,true,'09:00')`,
      [org],
    );
    await db.query(
      `insert into web_push_subscriptions(organization_id,user_id,endpoint,subscription) values($1,$2,'https://fcm.googleapis.com/test','{}')`,
      [org, user],
    );
    // Keep notification creation on the same simulated day as the scheduler.
    await db.exec(
      "alter table notifications alter column created_at set default '2026-12-11T15:00:00Z'::timestamptz",
    );
    await db.query(
      `select private.billing_queue_notifications('2026-12-11T15:00:00Z')`,
    );
    await db.query(
      `select private.billing_queue_notifications('2026-12-11T15:00:00Z')`,
    );
    await db.exec(
      "alter table notifications alter column created_at set default now()",
    );
    expect(
      (
        await db.query("select id from notifications where source_id=$1", [
          accountId,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (await db.query("select id from notification_deliveries")).rows,
    ).toHaveLength(1);
    await db.exec("set role service_role");
    const claimed = await db.query<{ url: string; title: string }>(
      "select * from claim_billing_push()",
    );
    expect(claimed.rows).toHaveLength(1);
    expect(claimed.rows[0].url).toContain(accountId);
    await as(user);
    await expect(db.query("select claim_billing_push()")).rejects.toThrow();
    await expect(
      db.query("select private.billing_queue_notifications()"),
    ).rejects.toThrow();
    await db.query(
      "select record_billing_payment($1,2334,'Pix','2026-12-11',$2)",
      [accountId, crypto.randomUUID()],
    );
    await db.exec("reset role;set role service_role");
    expect(
      (await db.query("select * from claim_billing_push()")).rows,
    ).toHaveLength(0);
    await db.exec("reset role");
    expect(
      (
        await db.query<{ status: string }>(
          "select status from notification_deliveries",
        )
      ).rows[0].status,
    ).toBe("cancelled");
  });
  it("novas tabelas usam RLS e não abrem escrita financeira direta", async () => {
    await as(user);
    await expect(
      db.query("update accounts_receivable set paid_cents=1 where id=$1", [
        accountId,
      ]),
    ).rejects.toThrow();
    await expect(
      db.query(
        `insert into billing_documents(organization_id,name) values($1,'proibido')`,
        [org],
      ),
    ).rejects.toThrow();
    await as(outsider);
    expect(
      (await db.query("select * from billing_documents")).rows,
    ).toHaveLength(0);
    await expect(
      db.query("select record_billing_payment($1,1,'Pix','2026-12-11',$2)", [
        accountId,
        crypto.randomUUID(),
      ]),
    ).rejects.toThrow();
    await db.exec("reset role");
    expect(
      (
        await db.query(
          `select tablename from pg_tables where schemaname='public' and not rowsecurity`,
        )
      ).rows,
    ).toHaveLength(0);
  });
  it("respeita horário, intervalos e pausa e não gera lembretes de contas pagas ou canceladas", async () => {
    await db.exec("reset role");
    await db.query(
      `insert into billing_notification_settings(organization_id,time_local,offsets) values($1,'09:00',array[3,1,0,-1])`,
      [other],
    );
    for (const [date, status, paid] of [
      ["2026-12-14", "Pendente", 0],
      ["2026-12-12", "Pendente", 0],
      ["2026-12-11", "Pendente", 0],
      ["2026-12-10", "Pendente", 0],
      ["2026-12-11", "Pago", 100],
      ["2026-12-11", "Cancelado", 0],
    ])
      await db.query(
        "insert into accounts_receivable(organization_id,name,status,amount_cents,paid_cents,due_date) values($1,'TESTE lembrete',$2,100,$3,$4)",
        [other, status, paid, date],
      );
    const paused = (
      await db.query<{ id: string }>(
        `insert into subscriptions(organization_id,name,status,amount_cents,due_date,details) values($1,'TESTE Pausada','Pausada',100,'2026-12-11','{"billing_day":11}') returning id`,
        [other],
      )
    ).rows[0].id;
    await db.query(
      "insert into accounts_receivable(organization_id,name,status,amount_cents,due_date,source_id) values($1,'TESTE Pausada','Pendente',100,'2026-12-11',$2)",
      [other, paused],
    );
    await db.query(
      `select private.billing_queue_notifications('2026-12-11T11:59:00Z')`,
    );
    expect(
      (
        await db.query(
          "select id from notifications where organization_id=$1",
          [other],
        )
      ).rows,
    ).toHaveLength(0);
    await db.query(
      `select private.billing_queue_notifications('2026-12-11T12:00:00Z')`,
    );
    expect(
      (
        await db.query(
          "select id from notifications where organization_id=$1",
          [other],
        )
      ).rows,
    ).toHaveLength(4);
    await db.query(
      `select private.billing_queue_notifications('2026-12-11T12:15:00Z')`,
    );
    expect(
      (
        await db.query(
          "select id from notifications where organization_id=$1",
          [other],
        )
      ).rows,
    ).toHaveLength(4);
  });
  it("exige AAL2 quando existe MFA e limita testes de Push no servidor", async () => {
    await db.exec("reset role");
    await db.query(
      "insert into auth.mfa_factors(user_id,status) values($1,'verified')",
      [user],
    );
    await as(user);
    expect(
      (
        await db.query<{ ok: boolean }>("select can_manage_billing($1) ok", [
          org,
        ])
      ).rows[0].ok,
    ).toBe(false);
    await expect(
      db.query("select consume_billing_push_quota($1,$2)", [user, org]),
    ).rejects.toThrow();
    await db.exec(
      `select set_config('request.jwt.claims','{"aal":"aal2"}',false)`,
    );
    expect(
      (
        await db.query<{ ok: boolean }>("select can_manage_billing($1) ok", [
          org,
        ])
      ).rows[0].ok,
    ).toBe(true);
    await db.exec("reset role;set role service_role");
    for (let i = 0; i < 6; i++) {
      const result = await db.query<{ ok: boolean }>(
        "select consume_billing_push_quota($1,$2) ok",
        [user, org],
      );
      expect(result.rows[0].ok).toBe(i < 5);
    }
    await db.exec("reset role");
    await db.query("delete from auth.mfa_factors where user_id=$1", [user]);
    await db.exec(`select set_config('request.jwt.claims','{}',false)`);
  });
});

describe("Edição e exclusão de cobranças", () => {
  it("preserva o bruto, isola organizações e não recria uma competência excluída", async () => {
    await as(user);
    const input = {
      ...monthly,
      details: { ...monthly.details, cost_cents: 2501 },
    };
    await expect(
      db.query("select save_monthly_charge($1,null,$2)", [
        org,
        { ...input, details: { billing_day: 1, cost_cents: -1 } },
      ]),
    ).rejects.toThrow();
    const id = (
      await db.query<{ id: string }>(
        "select save_monthly_charge($1,null,$2) id",
        [org, input],
      )
    ).rows[0].id;
    await db.query("select generate_invoices($1,'2027-01-01')", [org]);
    const a = (
      await db.query<{ id: string; amount: number }>(
        "select id,amount_cents::int amount from accounts_receivable where source_id=$1 order by due_date",
        [id],
      )
    ).rows[0];
    expect(a.amount).toBe(10001);
    const edit = { ...input, name: "Mensal corrigida", amount_cents: 12500 };
    await as(outsider);
    await expect(
      db.query("select edit_billing_charge($1,$2,$3)", [org, a.id, edit]),
    ).rejects.toThrow();
    await expect(
      db.query("select delete_billing_charge($1,'monthly',$2)", [org, id]),
    ).rejects.toThrow();
    await as(user);
    await db.query("select edit_billing_charge($1,$2,$3)", [org, a.id, edit]);
    expect(
      (
        await db.query(
          "select name from subscription_invoices where source_id=$1 and amount_cents=12500",
          [id],
        )
      ).rows,
    ).toEqual([{ name: edit.name }]);
    await db.query("select delete_billing_charge($1,'account',$2)", [
      org,
      a.id,
    ]);
    await db.query("select sync_billing($1)", [org]);
    expect(
      (
        await db.query(
          "select id from accounts_receivable where source_id=$1 and deleted_at is null and due_date='2026-12-30'",
          [id],
        )
      ).rows,
    ).toHaveLength(0);
    expect(
      (
        await db.query(
          "select id from accounts_receivable where source_id=$1 and deleted_at is null",
          [id],
        )
      ).rows.length,
    ).toBeGreaterThan(0);
    await db.query("select delete_billing_charge($1,'monthly',$2)", [org, id]);
    await db.query("select generate_invoices($1,'2027-05-01')", [org]);
    expect(
      (
        await db.query(
          "select id from accounts_receivable where source_id=$1 and deleted_at is null",
          [id],
        )
      ).rows,
    ).toHaveLength(0);
  });
  it("edita o plano e a parcela paga, recalcula o total e mantém o recibo após excluir", async () => {
    await as(user);
    const plan = (
      await db.query<{ id: string; amount_cents: number; due_date: string }>(
        "select id,amount_cents::int,due_date::text from accounts_receivable where source_id=$1 and deleted_at is null order by due_date",
        [oneoff],
      )
    ).rows;
    const paid = plan.find((a) => a.id === accountId)!;
    const edit = {
      name: "Avulsa revisada",
      client_id: client,
      due_date: "2027-01-05",
      amount_cents: 999,
    };
    await expect(
      db.query("select edit_billing_charge($1,$2,$3)", [org, paid.id, edit]),
    ).rejects.toThrow();
    paid.amount_cents = 5000;
    await db.query("select save_oneoff_charge($1,$2,$3,$4,$5)", [
      org,
      oneoff,
      { ...edit, amount_cents: plan.reduce((s, a) => s + a.amount_cents, 0) },
      JSON.stringify(plan),
      crypto.randomUUID(),
    ]);
    await db.query("select edit_billing_charge($1,$2,$3)", [
      org,
      paid.id,
      { ...edit, amount_cents: 3334 },
    ]);
    expect(
      (
        await db.query(
          "select status,paid_cents::int from accounts_receivable where id=$1",
          [paid.id],
        )
      ).rows[0],
    ).toEqual({ status: "Pago", paid_cents: 3334 });
    await expect(
      db.query("update accounts_receivable set deleted_at=now() where id=$1", [
        paid.id,
      ]),
    ).rejects.toThrow();
    await db.query("select delete_billing_charge($1,'account',$2)", [
      org,
      paid.id,
    ]);
    expect(
      (
        await db.query(
          "select amount_cents::int from one_off_charges where id=$1",
          [oneoff],
        )
      ).rows[0],
    ).toEqual({ amount_cents: 6667 });
    await db.query("select delete_billing_charge($1,'oneoff',$2)", [
      org,
      oneoff,
    ]);
    expect(
      (
        await db.query(
          "select id from accounts_receivable where source_id=$1 and deleted_at is null",
          [oneoff],
        )
      ).rows,
    ).toHaveLength(0);
    expect(
      (
        await db.query(
          "select p.amount_cents::int from payments p join billing_documents d on d.source_id=p.id where p.id=$1 and d.deleted_at is null",
          [paymentId],
        )
      ).rows[0],
    ).toEqual({ amount_cents: 1000 });
  });
});

describe("Financeiro", () => {
  async function entry(
    action: string,
    record: object,
    key = crypto.randomUUID(),
  ) {
    const result = await db.query<{ id: string }>(
      "select finance_entry($1,$2,$3,$4) id",
      [
        org,
        key,
        action,
        JSON.stringify({ date: "2026-10-10", method: "Pix", ...record }),
      ],
    );
    return result.rows[0].id;
  }
  it("identifica o pedido pelo nome sem cadastrar cliente, inclusive nos recibos", async () => {
    await as(user);
    const order = {
      name: "  Logotipo da Ana  ",
      total_cents: 10000,
      amount_cents: 6000,
      due_date: "2026-11-01",
    };
    for (const name of [null, "  ", "\t", "a".repeat(251)])
      await expect(entry("create", { ...order, name })).rejects.toThrow(
        "nome do pedido",
      );
    await expect(
      entry("create", { ...order, client_id: crypto.randomUUID() }),
    ).rejects.toThrow("cliente ativo");
    const key = crypto.randomUUID();
    const id = await entry("create", order, key);
    expect(await entry("create", order, key)).toBe(id);
    const part = (
      await db.query<{ id: string }>(
        "select id from accounts_receivable where source_id=$1 and client_id is null",
        [id],
      )
    ).rows[0];
    const record = { name: "Logotipo da Ana", amount_cents: 10000 };
    const plan = [{ id: part.id, amount_cents: 10000, due_date: "2026-11-02" }];
    await db.query("select save_oneoff_charge($1,$2,$3,$4,gen_random_uuid())", [
      org,
      id,
      JSON.stringify(record),
      JSON.stringify(plan),
    ]);
    await entry("finish", {
      order_id: id,
      expected_paid: 6000,
      amount_cents: 4000,
    });
    const result = await db.query(
      `select p.name, p.amount_cents::int amount, d.name receipt
       from one_off_charges o join accounts_receivable a on a.source_id=o.id
       join payments p on p.source_id=a.id join billing_documents d on d.source_id=p.id
       where o.id=$1 and o.finalized_on is not null and o.client_id is null
         and a.client_id is null and p.client_id is null and d.client_id is null
       order by p.amount_cents`,
      [id],
    );
    expect(result.rows).toEqual(
      [4000, 6000].map((amount) => ({
        name: record.name,
        amount,
        receipt: "Recibo · " + record.name,
      })),
    );
    await expect(
      db.query("select save_oneoff_charge($1,null,$2,$3,gen_random_uuid())", [
        org,
        JSON.stringify(record),
        JSON.stringify([{ amount_cents: 10000, due_date: order.due_date }]),
      ]),
    ).rejects.toThrow("Informe o cliente");
  });
  it("registra a entrada, quita e finaliza o pedido uma vez", async () => {
    await as(user);
    const order = {
      name: "Logo",
      client_id: client,
      total_cents: 10000,
      amount_cents: 6000,
      due_date: "2026-11-01",
      method: "Cartão",
    };
    const key = crypto.randomUUID();
    const id = await entry("create", order, key);
    expect(await entry("create", order, key)).toBe(id);
    const balance = async () =>
      (
        await db.query(
          "select a.paid_cents::int paid,o.finalized_on::text closed from accounts_receivable a join one_off_charges o on o.id=a.source_id where o.id=$1",
          [id],
        )
      ).rows;
    expect(await balance()).toEqual([{ paid: 6000, closed: null }]);
    const finish = {
      order_id: id,
      amount_cents: 4000,
      expected_paid: 6000,
      date: "2026-11-01",
      method: "Transferência",
    };
    await expect(
      entry("receive", { ...finish, amount_cents: 4001 }),
    ).rejects.toThrow();
    await expect(
      entry("finish", { ...finish, amount_cents: 3999 }),
    ).rejects.toThrow();
    await expect(
      entry("finish", { ...finish, date: "2026-09-01" }),
    ).rejects.toThrow();
    await expect(
      entry("finish", { ...finish, expected_paid: 0 }),
    ).rejects.toThrow();
    expect(await balance()).toEqual([{ paid: 6000, closed: null }]);
    const confirm = crypto.randomUUID();
    await entry("finish", finish, confirm);
    await entry("finish", finish, confirm);
    await expect(entry("finish", finish)).rejects.toThrow();
    await expect(
      db.query("select delete_billing_charge($1,'oneoff',$2)", [org, id]),
    ).rejects.toThrow();
    expect(await balance()).toEqual([{ paid: 10000, closed: "2026-11-01" }]);
    expect(
      (
        await db.query(
          "select p.amount_cents::int amount from payments p join accounts_receivable a on p.source_id=a.id join billing_documents d on d.source_id=p.id where a.source_id=$1 order by p.due_date",
          [id],
        )
      ).rows,
    ).toEqual([{ amount: 6000 }, { amount: 4000 }]);
  });
  it("distribui recebimentos por vencimento e finaliza um pedido já pago sem duplicar", async () => {
    await as(user);
    const order = (
      await db.query<{ id: string }>(
        "select save_oneoff_charge($1,null,$2,$3,gen_random_uuid()) id",
        [
          org,
          JSON.stringify({
            name: "Arte",
            client_id: client,
            amount_cents: 9999,
          }),
          JSON.stringify([
            { amount_cents: 4000, due_date: "2026-09-10" },
            { amount_cents: 5999, due_date: "2026-09-11" },
          ]),
        ],
      )
    ).rows[0].id;
    await entry("receive", {
      order_id: order,
      amount_cents: 6000,
      expected_paid: 0,
    });
    expect(
      (
        await db.query(
          "select paid_cents::int paid from accounts_receivable where source_id=$1 order by due_date",
          [order],
        )
      ).rows,
    ).toEqual([{ paid: 4000 }, { paid: 2000 }]);
    await entry("receive", {
      order_id: order,
      amount_cents: 3999,
      expected_paid: 6000,
    });
    await entry("finish", {
      order_id: order,
      amount_cents: 0,
      expected_paid: 9999,
    });
    expect(
      (
        await db.query(
          "select p.id from payments p join accounts_receivable a on p.source_id=a.id where a.source_id=$1",
          [order],
        )
      ).rows,
    ).toHaveLength(3);
  });
  it("separa anúncios por data e organização e permite vários aportes no dia", async () => {
    const ad = { name: "Meta Ads", amount_cents: 2590, method: "Cartão" };
    await as(outsider);
    await expect(entry("ad", ad)).rejects.toThrow();
    await as(user);
    await expect(entry("ad", { ...ad, amount_cents: 0 })).rejects.toThrow();
    await expect(entry("ad", { ...ad, date: "2999-12-31" })).rejects.toThrow();
    const key = crypto.randomUUID();
    const id = await entry("ad", ad, key);
    expect(await entry("ad", ad, key)).toBe(id);
    await expect(
      entry("ad", { ...ad, amount_cents: 90 }, key),
    ).rejects.toThrow();
    await entry("ad", ad);
    expect(
      (
        await db.query(
          "select sum(p.amount_cents)::int spent from payments p join financial_transactions t on t.source_id=p.id where p.details->>'kind'='ad' and p.details->>'direction'='expense' and t.due_date=p.due_date and p.due_date='2026-10-10'",
        )
      ).rows[0],
    ).toEqual({ spent: 5180 });
  });
});
