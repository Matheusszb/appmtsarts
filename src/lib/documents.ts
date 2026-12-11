import { dateLabel, brl } from "./utils";
import type { RecordData } from "./types";
export function printDocument(
  row: RecordData,
  client?: RecordData,
  company?: RecordData,
  items: RecordData[] = [],
) {
  const win = window.open("", "_blank");
  if (!win)
    throw new Error(
      "Permita a abertura de uma janela para imprimir o documento.",
    );
  const doc = win.document;
  doc.title = `${row.name} · MTS ARTS`;
  const style = doc.createElement("style");
  style.textContent =
    "body{font:14px/1.7 Arial,sans-serif;color:#222;max-width:760px;margin:40px auto;padding:24px}header{display:flex;align-items:center;gap:24px;border-bottom:3px solid #ed393e;padding-bottom:20px}img{width:100px;background:#151618;border-radius:8px}h1{font-size:24px}h2{font-size:18px;margin-top:32px}p{white-space:pre-wrap}small{color:#555}footer{border-top:1px solid #ddd;margin-top:48px;padding-top:16px}@media print{body{margin:0;max-width:none}button{display:none}}";
  doc.head.append(style);
  const header = doc.createElement("header"),
    img = doc.createElement("img");
  img.src = `${window.location.origin}/mts-arts.png`;
  img.alt = "MTS ARTS";
  header.append(img);
  const brand = doc.createElement("div");
  brand.textContent = `${company?.name ?? "MTS ARTS"} · MTS CONTROL`;
  header.append(brand);
  doc.body.append(header);
  const add = (tag: string, text: string) => {
    const e = doc.createElement(tag);
    e.textContent = text;
    doc.body.append(e);
  };
  add("h1", row.name);
  add(
    "small",
    `Documento ${row.id.slice(0, 8).toUpperCase()} · Emitido em ${dateLabel(new Date().toISOString())}`,
  );
  if (client)
    add(
      "p",
      `Cliente: ${client.name}\nEmpresa: ${client.details.company ?? "—"}\nContato: ${client.email ?? client.phone ?? "—"}`,
    );
  add("h2", "Descrição");
  for (const item of items)
    add(
      "p",
      `${item.name} · ${item.details.quantity ?? 1} × ${brl(Number(item.details.unit_cents ?? item.amount_cents))} = ${brl(item.amount_cents)}`,
    );
  add(
    "p",
    String(
      row.details.body ?? row.details.service ?? row.description ?? row.name,
    ),
  );
  add("h2", `Valor total: ${brl(row.amount_cents)}`);
  if (row.details.deposit_percent != null) {
    const deposit = Math.round(
      (row.amount_cents * Number(row.details.deposit_percent)) / 100,
    );
    add(
      "p",
      `Entrada (${row.details.deposit_percent}%): ${brl(deposit)}\nConclusão: ${brl(row.amount_cents - deposit)}`,
    );
  }
  if (row.due_date) add("p", `Prazo / validade: ${dateLabel(row.due_date)}`);
  if (row.description) add("p", row.description);
  add(
    "footer",
    `${company?.name ?? "MTS ARTS"} · ${company?.email ?? "mtsarts.com.br"}\nA aprovação comercial não representa assinatura eletrônica certificada.`,
  );
  const b = doc.createElement("button");
  b.textContent = "Imprimir / salvar PDF";
  b.onclick = () => win.print();
  doc.body.append(b);
  img.onload = () => win.print();
}
export function chargeMessage(
  row: RecordData,
  client?: RecordData,
  company?: RecordData,
) {
  if (company?.details.message_template) {
    const values: Record<string, string> = {
      cliente: client?.name ?? "cliente",
      servico: row.name,
      valor: brl(row.amount_cents - row.paid_cents),
      vencimento: dateLabel(row.due_date),
      pix: String(company.details.pix ?? "não configurada"),
    };
    return String(company.details.message_template).replace(
      /\{(cliente|servico|valor|vencimento|pix)\}/g,
      (_, key: string) => values[key],
    );
  }
  return `Olá, ${client?.name ?? "tudo bem"}! Tudo bem?\nPassando para lembrar do pagamento de ${row.name}, no valor de ${brl(row.amount_cents - row.paid_cents)}, com vencimento em ${dateLabel(row.due_date)}.${company?.details.pix ? `\nChave Pix: ${company.details.pix}` : ""}\nSe já realizou o pagamento, por favor envie o comprovante. Obrigado!\nMTS ARTS`;
}
export function whatsapp(phone: string, text: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (digits.length < 12 || digits.length > 15)
    throw new Error("Cadastre um WhatsApp válido com DDD para este cliente.");
  window.open(
    `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
    "_blank",
    "noopener,noreferrer",
  );
}
