import { describe, it, expect } from "vitest";
import { toCents, splitPayment, csv } from "../src/lib/utils";
import { financialMetrics } from "../src/lib/metrics";
import type { RecordData } from "../src/lib/types";
describe("dinheiro sem arredondamento acumulado", () => {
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
