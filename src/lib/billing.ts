import type { RecordData } from "./types";
import { brl, dateLabel, today } from "./utils";

export const serviceTypes = [
  "Site",
  "Hospedagem",
  "Domínio",
  "Tráfego pago",
  "Gestão de Instagram",
  "Google Meu Negócio",
  "Manutenção de sistemas",
  "Outros",
];
export const documentKinds = [
  "Orçamento",
  "Proposta comercial",
  "Contrato",
  "Recibo",
  "Relatório financeiro",
];
export type Installment = {
  id?: string;
  amount_cents: number;
  due_date: string;
  label?: string;
};
export type DocumentItem = {
  name: string;
  description?: string;
  quantity: number;
  unit_cents: number;
};
export const live = (rows?: RecordData[]) =>
  (rows || []).filter((r) => !r.deleted_at);
export const remaining = (r: RecordData) =>
  Math.max(0, Number(r.amount_cents) - Number(r.paid_cents));
export function chargeStatus(r: RecordData, day = today()) {
  if (r.status === "Cancelado") return "Cancelado";
  if (!remaining(r)) return "Pago";
  if (r.paid_cents > 0) return "Parcialmente pago";
  if (r.due_date && r.due_date < day) return "Atrasado";
  return r.due_date === day ? "Vence hoje" : "A vencer";
}
export function monthDue(day: number, month: string) {
  if (
    !Number.isInteger(day) ||
    day < 1 ||
    day > 31 ||
    !/^\d{4}-\d{2}/.test(month)
  )
    throw new Error("Vencimento inválido.");
  const [y, m] = month.slice(0, 7).split("-").map(Number);
  return `${month.slice(0, 7)}-${String(Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, "0")}`;
}
export function installmentPlan(
  total: number,
  count: number,
  first: string,
): Installment[] {
  if (
    !Number.isSafeInteger(total) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 36 ||
    total < count ||
    !first
  )
    throw new Error("Confira o valor, as parcelas e o primeiro vencimento.");
  const date = new Date(first + "T12:00:00Z");
  return Array.from({ length: count }, (_, i) => {
    const month = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + i, 1),
    )
      .toISOString()
      .slice(0, 7);
    return {
      amount_cents: Math.floor(total / count) + (i < total % count ? 1 : 0),
      due_date: monthDue(date.getUTCDate(), month),
      label: `Parcela ${i + 1}/${count}`,
    };
  });
}
const previousMessages = {
  before:
    "Olá, {cliente}! Passando para lembrar: {servico}, no valor de {valor}, vence em {vencimento}. Pix: {pix} · Beneficiário: {beneficiario}. Se precisar de algo, estou por aqui. {assinatura}",
  today:
    "Olá, {cliente}! Hoje vence {servico}, no valor de {valor}. Pix: {pix} · Beneficiário: {beneficiario}. Após o pagamento, pode me enviar o comprovante? {assinatura}",
  overdue:
    "Olá, {cliente}! O pagamento de {servico}, no valor de {valor}, venceu em {vencimento} e ainda consta pendente. Pix: {pix} · Beneficiário: {beneficiario}. Se já pagou, por favor me envie o comprovante. {assinatura}",
};
export const defaultPix = {
  key: "32998167347",
  beneficiary: "Matheus de Souza Carvalho",
};
const paymentBlock =
  "💰 *{valor}*\n\n🔑 *Pix{tipo_pix}*\n{pix}\n{beneficiario}\n\nObrigado! 🙏 · {assinatura}";
export const messageDefaults = {
  before:
    "Olá, {cliente}! 😊\nPassando para lembrar que *{servico}* vence em {vencimento}.\n" +
    paymentBlock,
  today:
    "Olá, {cliente}! 😊\nHoje vence o pagamento de *{servico}* ({vencimento}).\n" +
    paymentBlock,
  overdue:
    "Olá, {cliente}! 😊\nO pagamento de *{servico}*, com vencimento em {vencimento}, ainda consta pendente. Se já pagou, pode desconsiderar.\n" +
    paymentBlock,
};
export function messageTemplate(
  key: keyof typeof messageDefaults,
  saved: unknown,
) {
  return typeof saved === "string" &&
    saved.trim() &&
    saved !== previousMessages[key]
    ? saved
    : messageDefaults[key];
}
export function monthlyProfit(row: RecordData) {
  return Number(row.amount_cents) - Number(row.details?.cost_cents || 0);
}
export function billingMessage(
  account: RecordData,
  client?: RecordData,
  company?: RecordData,
  day = today(),
) {
  const key =
    account.due_date && account.due_date < day
      ? "overdue"
      : account.due_date === day
        ? "today"
        : "before";
  const template = messageTemplate(key, company?.details[`message_${key}`]);
  const pix = String(company?.details.pix_key || "").trim() || defaultPix.key;
  const useDefault =
    pix.replace(/\D/g, "").replace(/^55(?=\d{11}$)/, "") === defaultPix.key;
  const values: Record<string, string> = {
    cliente: client?.name || "cliente",
    servico: account.name,
    valor: brl(remaining(account)),
    vencimento: dateLabel(account.due_date),
    pix,
    tipo_pix: useDefault ? " (celular)" : "",
    beneficiario: useDefault
      ? defaultPix.beneficiary
      : String(company?.details.pix_beneficiary || company?.name || "MTS ARTS"),
    assinatura: String(company?.details.signature || "MTS ARTS"),
  };
  return template.replace(
    /\{(cliente|servico|valor|vencimento|pix|tipo_pix|beneficiario|assinatura)\}/g,
    (_, k) => values[k],
  );
}
export function whatsappUrl(phone: string, message: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = "55" + digits;
  if (!/^\d{12,15}$/.test(digits))
    throw new Error("Cadastre um WhatsApp válido com DDD no cliente.");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
export function parseJson<T>(value: unknown, fallback: T): T {
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}
