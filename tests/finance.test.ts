import { describe, it, expect } from "vitest";
import { toCents, splitPayment, csv } from "../src/lib/utils";
import { financialMetrics } from "../src/lib/metrics";
import {
  depositCents,
  financeSummary,
  paymentPercent,
} from "../src/lib/finance";
import type { RecordData } from "../src/lib/types";
describe("dinheiro sem arredondamento acumulado", () => {
  it("calcula entrada em reais e porcentagem sem mostrar quitação antes do último centavo", () => {
    expect(depositCents("60", 10000, "%")).toBe(6000);
    expect(depositCents("60,00", 10000, "R$")).toBe(6000);
    expect(depositCents("33,33", 9999, "%")).toBe(3333);
    expect(() => depositCents("1", 1, "%")).toThrow();
    expect(depositCents("", 9999, "R$")).toBe(0);
    expect(() => depositCents("101", 10000, "%")).toThrow();
    expect(() => depositCents("40,01", 4000, "R$")).toThrow();
    expect(paymentPercent(9999, 10000)).toBe(">99,9%");
    expect(paymentPercent(6000, 10000)).toBe("60%");
  });
  it("separa caixa por data, pedidos quitados e finalizados e gastos com anúncios", () => {
    const row = (value: Partial<RecordData>) => value as RecordData;
    const order = row({ id: "a", amount_cents: 10000 });
    const account = row({ source_id: "a", paid_cents: 6000 });
    const data = {
      one_off_charges: [order],
      accounts_receivable: [account],
      payments: [
        row({
          amount_cents: 6000,
          due_date: "2026-10-20",
          details: { direction: "income" },
        }),
        row({
          amount_cents: 4000,
          due_date: "2026-11-01",
          details: { direction: "income" },
        }),
        row({
          amount_cents: 750,
          due_date: "2026-11-01",
          details: { direction: "expense", kind: "ad" },
        }),
        row({
          amount_cents: 1250,
          due_date: "2026-11-01",
          details: { direction: "expense", kind: "ad" },
        }),
        row({
          amount_cents: 2490,
          due_date: "2026-11-01",
          details: { direction: "expense" },
        }),
      ],
    };
    expect(financeSummary(data, "2026-10")).toMatchObject({
      received: 6000,
      finalized: 0,
      result: 0,
      orders: [{ balance: 4000 }],
    });
    account.paid_cents = 10000;
    expect(financeSummary(data, "2026-11").finalized).toBe(0);
    order.finalized_on = "2026-11-03";
    expect(financeSummary(data, "2026-10")).toMatchObject({
      received: 6000,
      finalized: 0,
      orders: [],
    });
    expect(financeSummary(data, "2026-11")).toMatchObject({
      received: 4000,
      finalized: 10000,
      spent: 2000,
      result: 8000,
    });
  });
  it("calcula entrada de 40% e conclusão de 60%", () => {
    expect(toCents("159.90")).toBe(15990);
    expect(toCents("159,90")).toBe(15990);
    expect(splitPayment(15990)).toEqual({ deposit: 6396, remaining: 9594 });
  });
  it("preserva o total para percentuais diferentes e valores ímpares", () => {
    for (const cents of [1, 99, 15990, 123457])
      for (const percent of [0, 33, 40, 50, 100]) {
        const v = splitPayment(cents, percent);
        expect(v.deposit + v.remaining).toBe(cents);
      }
  });
  it("valida valores inválidos e precisão", () => {
    for (const value of ["-1", "1,999", "NaN", "abc"])
      expect(() => toCents(value)).toThrow();
    expect(toCents("1.234,56")).toBe(123456);
  });
  it("não trata contas pendentes como dinheiro disponível", () => {
    const r = {
      amount_cents: 15990,
      paid_cents: 0,
      status: "Pendente",
      deleted_at: null,
    } as RecordData;
    const m = financialMetrics(
      { accounts_receivable: [r] },
      "2026-12-01",
      "2026-12-31",
    );
    expect(m.revenue).toBe(0);
    expect(m.balance).toBe(0);
    expect(m.receivable).toBe(15990);
  });
  it("usa só pagamentos confirmados e separa entrada de saída", () => {
    const p = (amount: number, direction: string, date: string) =>
      ({
        amount_cents: amount,
        due_date: date,
        details: { direction },
      }) as RecordData;
    const m = financialMetrics(
      {
        payments: [
          p(10000, "income", "2026-12-11"),
          p(2500, "expense", "2026-12-12"),
          p(90000, "income", "2026-11-01"),
        ],
      },
      "2026-12-01",
      "2026-12-31",
    );
    expect(m.revenue).toBe(10000);
    expect(m.profit).toBe(7500);
    expect(m.balance).toBe(97500);
  });
  it("neutraliza fórmulas em CSV", () => {
    expect(csv([{ nome: '=HYPERLINK("evil")' }])).toContain("'=HYPERLINK");
    expect(csv([{ nome: "Matheus; MTS" }])).toContain('"Matheus; MTS"');
  });
});
