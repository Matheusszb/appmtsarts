import { monthlyProfit } from "./billing";
import type { RecordData } from "./types";
export function financialMetrics(
  data: Record<string, RecordData[]>,
  from: string,
  to: string,
) {
  const active = (key: string) =>
    (data[key] ?? []).filter((r) => !r.deleted_at);
  const payments = active("payments"),
    period = payments.filter(
      (p) => p.due_date && p.due_date >= from && p.due_date <= to,
    );
  const sum = (r: RecordData[]) => r.reduce((s, r) => s + r.amount_cents, 0);
  const revenue = sum(period.filter((p) => p.details.direction === "income")),
    expenses = sum(period.filter((p) => p.details.direction === "expense"));
  const receivable = active("accounts_receivable").filter(
      (r) => r.status !== "Cancelado",
    ),
    payable = active("accounts_payable").filter(
      (r) => r.status !== "Cancelado",
    );
  const mrr = active("subscriptions")
    .filter((s) => s.status === "Ativa" || s.status === "Atrasada")
    .reduce((total, r) => total + monthlyProfit(r), 0);
  return {
    revenue,
    expenses,
    profit: revenue - expenses,
    balance:
      sum(payments.filter((p) => p.details.direction === "income")) -
      sum(payments.filter((p) => p.details.direction === "expense")),
    receivable: receivable.reduce(
      (s, r) => s + r.amount_cents - r.paid_cents,
      0,
    ),
    payable: payable.reduce((s, r) => s + r.amount_cents - r.paid_cents, 0),
    mrr,
    arr: mrr * 12,
    activeClients: active("clients").filter((c) => c.status === "Ativo").length,
    projects: active("projects").filter(
      (p) => !["Finalizado", "Cancelado"].includes(p.status),
    ).length,
  };
}
