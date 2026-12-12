import { describe, it, expect } from "vitest";
import {
  installmentPlan,
  monthDue,
  billingMessage,
  chargeStatus,
  whatsappUrl,
} from "../src/lib/billing";
import {
  validateSubscription,
  safePushUrl,
  equalSecret,
} from "../supabase/functions/billing-push/validation";
import type { RecordData } from "../src/lib/types";
const row = {
  id: "test",
  organization_id: "test",
  name: "Hospedagem",
  amount_cents: 10001,
  paid_cents: 2000,
  status: "Parcial",
  due_date: "2026-12-30",
  details: {},
  created_at: "2026-12-01",
  updated_at: "2026-12-01",
} satisfies RecordData;
describe("Cálculos de cobrança e mensagens", () => {
  it("divide qualquer valor em centavos exatos, mantendo o último dia em meses curtos", () => {
    for (let count = 1; count <= 36; count++) {
      const parts = installmentPlan(10001, count, "2027-01-31");
      expect(parts.reduce((s, p) => s + p.amount_cents, 0)).toBe(10001);
      expect(
        Math.max(...parts.map((p) => p.amount_cents)) -
          Math.min(...parts.map((p) => p.amount_cents)),
      ).toBeLessThanOrEqual(1);
    }
    expect(
      installmentPlan(10000, 3, "2027-01-31").map((p) => p.due_date),
    ).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(monthDue(30, "2028-02")).toBe("2028-02-29");
  });
  it("seleciona antes, no dia e depois, usando o saldo e os dados Pix", () => {
    const client = { ...row, name: "Cliente TESTE" },
      company = {
        ...row,
        name: "MTS ARTS",
        details: { pix_key: "teste@example.com", pix_beneficiary: "MTS" },
      };
    expect(billingMessage(row, client, company, "2026-12-29")).toContain(
      "Passando para lembrar",
    );
    expect(billingMessage(row, client, company, "2026-12-30")).toContain(
      "Hoje vence",
    );
    const message = billingMessage(row, client, company, "2026-12-31");
    expect(message).toContain("ainda consta pendente");
    expect(message).toContain("80,01");
    expect(message).toContain("teste@example.com");
    expect(whatsappUrl("(11) 99999-9999", message)).toMatch(
      /^https:\/\/wa.me\/5511999999999\?text=/,
    );
  });
  it("distingue todos os estados financeiros", () => {
    expect(chargeStatus(row, "2026-12-31")).toBe("Parcialmente pago");
    expect(chargeStatus({ ...row, paid_cents: 0 }, "2026-12-31")).toBe(
      "Atrasado",
    );
    expect(chargeStatus({ ...row, paid_cents: 0 }, "2026-12-30")).toBe(
      "Vence hoje",
    );
    expect(chargeStatus({ ...row, paid_cents: 0 }, "2026-12-29")).toBe(
      "A vencer",
    );
    expect(chargeStatus({ ...row, paid_cents: 10001 })).toBe("Pago");
  });
});
describe("Web Push: segurança de endpoint e links", () => {
  it("aceita provedores oficiais e recusa SSRF/hosts parecidos/chaves inválidas", () => {
    const sub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/token",
      keys: { p256dh: "A".repeat(87), auth: "A".repeat(22) },
    };
    expect(validateSubscription(sub).endpoint).toBe(sub.endpoint);
    for (const endpoint of [
      "https://localhost/private",
      "http://fcm.googleapis.com/x",
      "https://fcm.googleapis.com.evil.test/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user:pass@fcm.googleapis.com/x",
    ])
      expect(() => validateSubscription({ ...sub, endpoint })).toThrow();
    expect(() =>
      validateSubscription({ ...sub, keys: { p256dh: "invalid", auth: "no" } }),
    ).toThrow();
  });
  it("restringe deep links à cobrança e verifica o segredo do cron", () => {
    expect(
      safePushUrl(
        "/cobrancas-mensais?cobranca=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      ),
    ).toContain("cobranca=");
    expect(safePushUrl("//evil.test")).toBe("/notificacoes");
    expect(equalSecret("test", "test")).toBe(true);
    expect(equalSecret("", "")).toBe(false);
    expect(equalSecret("abcd", "abce")).toBe(false);
  });
});

it("mostra o Pix de celular e o saldo em linhas separadas nas três mensagens", () => {
  for (const day of ["2026-12-29", "2026-12-30", "2026-12-31"]) {
    const message = billingMessage(row, undefined, undefined, day);
    expect(message).toContain("😊");
    expect(message).toContain(
      "Pix (celular)*\n32998167347\nMatheus de Souza Carvalho",
    );
    expect(message).toContain("80,01");
    expect(message).not.toContain("{");
  }
});
