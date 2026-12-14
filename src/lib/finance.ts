import { live } from "./billing";
import type { RecordData } from "./types";
import { toCents } from "./utils";

export type Order = {
  service: RecordData;
  client: string;
  paid: number;
  balance: number;
};

export function paymentPercent(paid: number, total: number) {
  if (paid === total && total > 0) return "100%";
  if (paid <= 0 || total <= 0) return "0%";
  const percent = (paid * 100) / total;
  if (percent < 0.1) return "<0,1%";
  if (percent > 99.9) return ">99,9%";
  return percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
}

export function depositCents(value: string, total: number, unit: string) {
  if (!value.trim()) return 0;
  if (unit === "%") {
    if (!/^\d{1,3}([.,]\d{1,2})?$/.test(value.trim()))
      throw new Error("Informe uma porcentagem de 0 a 100.");
    const basisPoints = toCents(value);
    if (basisPoints > 10000)
      throw new Error("Informe uma porcentagem de 0 a 100.");
    const amount = Math.round((total * basisPoints) / 10000);
    if (basisPoints && !amount)
      throw new Error("A entrada deve ser de pelo menos R$ 0,01.");
    return amount;
  }
  const amount = toCents(value);
  if (amount > total) throw new Error("O valor recebido ultrapassa o saldo.");
  return amount;
}

export function financeSummary(
  data: Record<string, RecordData[]>,
  month: string,
) {
  const clients = new Map((data.clients || []).map((c) => [c.id, c.name]));
  const paidByOrder = new Map<string, number>();
  for (const row of live(data.accounts_receivable)) {
    if (!row.source_id || row.status === "Cancelado") continue;
    paidByOrder.set(
      row.source_id,
      (paidByOrder.get(row.source_id) || 0) + Number(row.paid_cents),
    );
  }
  const orders: Order[] = [];
  let finalized = 0;
  for (const service of live(data.one_off_charges)) {
    if (!paidByOrder.has(service.id) || service.status === "Cancelado")
      continue;
    const paid = paidByOrder.get(service.id)!;
    const balance = Number(service.amount_cents) - paid;
    if (service.finalized_on) {
      if (!service.finalized_on.startsWith(month)) continue;
      if (balance === 0) finalized += Number(service.amount_cents);
    }
    orders.push({
      service,
      client: clients.get(service.client_id || "") || "Cliente não informado",
      paid,
      balance,
    });
  }
  const movements = live(data.payments)
    .filter((p) => p.due_date?.startsWith(month))
    .sort((a, b) => b.due_date!.localeCompare(a.due_date!));
  const income = movements.filter((p) => p.details.direction === "income");
  const ads = movements.filter(
    (p) => p.details.direction === "expense" && p.details.kind === "ad",
  );
  const sum = (rows: RecordData[]) =>
    rows.reduce((n, p) => n + Number(p.amount_cents), 0);
  const spent = sum(ads);
  return {
    clients,
    orders,
    income,
    ads,
    received: sum(income),
    finalized,
    spent,
    result: finalized - spent,
  };
}
