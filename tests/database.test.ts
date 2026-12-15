import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
const org = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222",
  user = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  outsider = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  sales = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const account = "33333333-3333-4333-8333-333333333333",
  proposal = "44444444-4444-4444-8444-444444444444";
async function as(id: string) {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`,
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
  await db.exec(
    `insert into auth.users values('${user}'),('${outsider}'),('${sales}');insert into public.organizations(id,name) values('${org}','TESTE MTS'),('${other}','TESTE outra empresa');insert into public.organization_members values('${org}','${user}','admin'),('${other}','${outsider}','admin'),('${org}','${sales}','sales');insert into public.accounts_receivable(id,organization_id,name,status,amount_cents) values('${account}','${org}','TESTE conta','Pendente',15990);insert into public.proposals(id,organization_id,name,status,amount_cents,details) values('${proposal}','${org}','TESTE proposta','Aprovado',15990,'{"deposit_percent":40}');`,
  );
}, 30000);
afterAll(() => db.close());
describe("PostgreSQL: transações e isolamento", () => {
  it("isola os dados por organização", async () => {
    await as(outsider);
    expect(
      (await db.query("select * from accounts_receivable")).rows,
    ).toHaveLength(0);
    await expect(
      db.exec(
        `insert into clients(organization_id,name) values('${org}','Bloqueado')`,
      ),
    ).rejects.toThrow();
  });
  it("bloqueia gravação financeira direta para comercial", async () => {
    await as(sales);
    await expect(
      db.exec(
        `insert into accounts_receivable(organization_id,name,amount_cents) values('${org}','Bloqueado',100)`,
      ),
    ).rejects.toThrow();
  });
  it("confirma pagamento parcial e preserva idempotência", async () => {
    await as(user);
    const args = `'${account}','income',6396,'Pix','55555555-5555-4555-8555-555555555555'`;
    await db.query(`select record_payment(${args})`);
    await db.query(`select record_payment(${args})`);
    const a = await db.query<{ paid_cents: number; status: string }>(
      `select paid_cents,status from accounts_receivable where id='${account}'`,
    );
    expect(Number(a.rows[0].paid_cents)).toBe(6396);
    expect(a.rows[0].status).toBe("Parcialmente pago");
    expect((await db.query("select * from payments")).rows).toHaveLength(1);
    expect((await db.query("select * from receipts")).rows).toHaveLength(1);
  });
  it("impede sobrepagamento, alteração de total e baixa fora da RPC", async () => {
    await as(user);
    await expect(
      db.query(
        `select record_payment('${account}','income',10000,'Pix','66666666-6666-4666-8666-666666666666')`,
      ),
    ).rejects.toThrow();
    await expect(
      db.exec(
        `update accounts_receivable set amount_cents=100 where id='${account}'`,
      ),
    ).rejects.toThrow();
    await expect(
      db.exec(
        `update accounts_receivable set paid_cents=15990 where id='${account}'`,
      ),
    ).rejects.toThrow();
    expect((await db.query("select * from payments")).rows).toHaveLength(1);
  });
  it("converte proposta uma vez e gera entrada / conclusão corretas", async () => {
    await as(user);
    const first = await db.query(
      `select convert_proposal('${proposal}') as id`,
    );
    const second = await db.query(
      `select convert_proposal('${proposal}') as id`,
    );
    expect(first.rows).toEqual(second.rows);
    const rows = await db.query<{ amount_cents: number }>(
      `select amount_cents from accounts_receivable where source_key like 'proposal:%' order by amount_cents`,
    );
    expect(rows.rows.map((r) => Number(r.amount_cents))).toEqual([6396, 9594]);
  });
  it("gera competências recorrentes sem duplicação", async () => {
    await as(user);
    await db.exec(
      `insert into subscriptions(organization_id,name,status,amount_cents,due_date,details) values('${org}','TESTE mensalidade','Ativa',9900,'2026-12-01','{"billing_day":15}')`,
    );
    await db.query(`select generate_invoices('${org}','2026-12-01')`);
    const second = await db.query<{ n: number }>(
      `select generate_invoices('${org}','2026-12-01') as n`,
    );
    expect(second.rows[0].n).toBe(0);
    const rows = await db.query(
      `select * from accounts_receivable where source_key like 'subscription:%'`,
    );
    expect(rows.rows).toHaveLength(1);
  });
  it("impede pagamento de uma conta de outra empresa", async () => {
    await as(outsider);
    await expect(
      db.query(
        `select record_payment('${account}','income',1,'Pix','77777777-7777-4777-8777-777777777777')`,
      ),
    ).rejects.toThrow("Acesso negado");
  });
  it("gera logs e impede a edição do histórico", async () => {
    await as(user);
    expect(
      (await db.query("select * from audit_logs")).rows.length,
    ).toBeGreaterThan(0);
    await expect(db.exec("delete from audit_logs")).rejects.toThrow();
    await expect(db.exec("delete from payments")).rejects.toThrow();
  });
  it("não permite marcar uma conta como paga sem baixa real", async () => {
    await as(user);
    await expect(
      db.exec(
        `insert into accounts_receivable(organization_id,name,status,amount_cents) values('${org}','Pago falso','Pago',100)`,
      ),
    ).rejects.toThrow();
    await expect(
      db.exec(
        `update accounts_receivable set status='Pago' where id='${account}'`,
      ),
    ).rejects.toThrow();
  });
  it("exige segundo fator no banco se cadastrado", async () => {
    await db.exec(
      `reset role;insert into auth.mfa_factors values('${user}','verified')`,
    );
    await as(user);
    expect((await db.query("select * from payments")).rows).toHaveLength(0);
    await db.exec(
      `select set_config('request.jwt.claims','{"aal":"aal2"}',false)`,
    );
    expect(
      (await db.query("select * from payments")).rows.length,
    ).toBeGreaterThan(0);
    await db.exec(
      `reset role;delete from auth.mfa_factors;select set_config('request.jwt.claims','{}',false)`,
    );
  });
  it("converte lead sem duplicar cliente", async () => {
    await as(user);
    const inserted = await db.query<{ id: string }>(
      `insert into leads(organization_id,name,status,phone) values('${org}','TESTE lead','Novo lead','11999999999') returning id`,
    );
    const id = inserted.rows[0].id;
    const first = await db.query(`select convert_lead('${id}')`),
      second = await db.query(`select convert_lead('${id}')`);
    expect(first.rows).toEqual(second.rows);
    expect(
      (await db.query(`select * from clients where source_key='lead:${id}'`))
        .rows,
    ).toHaveLength(1);
  });
  it("limita consultas de IA por usuário no banco", async () => {
    await as(user);
    for (let i = 0; i < 30; i++)
      expect(
        (
          await db.query<{ allowed: boolean }>(
            "select consume_ai_quota() as allowed",
          )
        ).rows[0].allowed,
      ).toBe(true);
    expect(
      (
        await db.query<{ allowed: boolean }>(
          "select consume_ai_quota() as allowed",
        )
      ).rows[0].allowed,
    ).toBe(false);
  });
  it("projeta contas 40/60 ao cadastrar projeto avulso", async () => {
    await as(user);
    const project = await db.query<{ id: string }>(
      `insert into projects(organization_id,name,status,amount_cents) values('${org}','TESTE projeto','Novo projeto',15990) returning id`,
    );
    const rows = await db.query<{ amount_cents: number }>(
      `select amount_cents from accounts_receivable where source_id='${project.rows[0].id}' order by amount_cents`,
    );
    expect(rows.rows.map((r) => Number(r.amount_cents))).toEqual([6396, 9594]);
  });
  it("parcela sem perder centavos ou duplicar o total", async () => {
    await as(user);
    const a = await db.query<{ id: string }>(
      `insert into accounts_receivable(organization_id,name,status,amount_cents,due_date) values('${org}','TESTE parcelar','Pendente',10000,'2026-12-15') returning id`,
    );
    const id = a.rows[0].id;
    await db.query(`select split_account('${id}',3)`);
    await db.query(`select split_account('${id}',3)`);
    const parts = await db.query<{ amount_cents: number }>(
      `select amount_cents from accounts_receivable where source_id='${id}' order by amount_cents`,
    );
    expect(parts.rows.map((r) => Number(r.amount_cents))).toEqual([
      3333, 3333, 3334,
    ]);
    expect(
      (
        await db.query<{ status: string }>(
          `select status from accounts_receivable where id='${id}'`,
        )
      ).rows[0].status,
    ).toBe("Cancelado");
  });
  it("instala catálogo real sem inventar preços ou duplicar serviços", async () => {
    await as(user);
    const first = await db.query<{ n: number }>(
      `select install_catalog('${org}') as n`,
    );
    expect(first.rows[0].n).toBe(39);
    const second = await db.query<{ n: number }>(
      `select install_catalog('${org}') as n`,
    );
    expect(second.rows[0].n).toBe(0);
    expect(
      (await db.query("select * from services where amount_cents<>0")).rows,
    ).toHaveLength(0);
  });
  it("executa rotina diária sem duplicar faturas nem notificações", async () => {
    await as(user);
    await db.exec(
      `insert into automation_rules(organization_id,name,status,details) values('${org}','TESTE regra','Ativa','{"kind":"Lembrete de vencimento","days":0}')`,
    );
    await db.exec(
      `insert into accounts_receivable(organization_id,name,status,amount_cents,due_date) values('${org}','TESTE lembrete','Pendente',100,(now() at time zone 'America/Sao_Paulo')::date)`,
    );
    await db.exec("reset role");
    const first = await db.query("select private.daily_automation()");
    expect(first.rows).toHaveLength(1);
    await db.query("select private.daily_automation()");
    const count = await db.query<{ n: number }>(
      `select count(*)::int as n from notifications where name='TESTE lembrete'`,
    );
    expect(count.rows[0].n).toBe(1);
    await as(user);
    await expect(
      db.query("select private.daily_automation()"),
    ).rejects.toThrow();
  });
  it("aprova proposta por token uma vez e bloqueia token revogado", async () => {
    await db.exec("reset role");
    const token = "a".repeat(64);
    await db.exec(
      `insert into proposal_links(organization_id,proposal_id,token_hash,expires_at) values('${org}','${proposal}','${token}',now()+interval '1 day')`,
    );
    await db.exec("set role service_role");
    await db.query(`select approve_shared('${token}')`);
    await db.query(`select approve_shared('${token}')`);
    await db.exec("reset role");
    expect(
      (await db.query("select * from proposal_approvals")).rows,
    ).toHaveLength(1);
    await db.exec(
      `update proposal_links set revoked_at=now() where token_hash='${token}'`,
    );
    await db.exec("set role service_role");
    await expect(
      db.query(`select approve_shared('${token}')`),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
  it("calcula proposta com múltiplos serviços no servidor e duplica a versão", async () => {
    await as(user);
    const record = JSON.stringify({
        name: "TESTE proposta composta",
        status: "Rascunho",
        details: {
          deposit_percent: 40,
          discount_cents: 1500,
          service: "Site",
          quantity: 2,
          unit_cents: 10000,
        },
      }),
      items = JSON.stringify([
        { name: "Site", quantity: 2, unit_cents: 10000 },
        { name: "Design", quantity: 1, unit_cents: 5000 },
      ]);
    const r = await db.query<{ id: string }>(
      `select save_proposal($1,null,$2::jsonb,$3::jsonb) as id`,
      [org, record, items],
    );
    const id = r.rows[0].id;
    expect(
      Number(
        (
          await db.query<{ amount_cents: number }>(
            `select amount_cents from proposals where id='${id}'`,
          )
        ).rows[0].amount_cents,
      ),
    ).toBe(23500);
    expect(
      (await db.query(`select * from proposal_items where source_id='${id}'`))
        .rows,
    ).toHaveLength(2);
    const copy = await db.query<{ id: string }>(
      `select duplicate_proposal('${id}') as id`,
    );
    expect(copy.rows[0].id).not.toBe(id);
    expect(
      Number(
        (
          await db.query<{ amount_cents: number }>(
            `select amount_cents from proposals where id='${copy.rows[0].id}'`,
          )
        ).rows[0].amount_cents,
      ),
    ).toBe(23500);
    await expect(
      db.exec(`update proposals set amount_cents=1 where id='${id}'`),
    ).rejects.toThrow();
  });
  it("impede remover o último administrador e bloqueia autoprivilégio comercial", async () => {
    await as(user);
    await expect(
      db.query(`select set_member_role('${org}','${user}','member')`),
    ).rejects.toThrow();
    await as(sales);
    await expect(
      db.query(`select set_member_role('${org}','${sales}','admin')`),
    ).rejects.toThrow("Acesso negado");
  });
});
