import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
  type PDFImage,
} from "pdf-lib";
import type { RecordData } from "./types";
import { parseJson, type DocumentItem } from "./billing";
import { brl, dateLabel } from "./utils";
export type PdfInput = {
  document: RecordData;
  client?: RecordData;
  company?: RecordData;
  items?: DocumentItem[];
  logo?: Uint8Array;
};
export async function buildBillingPdf(input: PdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const record = input.document,
    details = record.details,
    client = parseJson<RecordData | undefined>(
      details.client_json,
      input.client,
    ),
    company = parseJson<RecordData | undefined>(
      details.company_json,
      input.company,
    ),
    items = input.items || parseJson<DocumentItem[]>(details.items_json, []);
  doc.setTitle(record.name);
  doc.setAuthor(company?.name || "MTS ARTS");
  doc.setSubject(String(details.kind || "Documento financeiro"));
  doc.setCreator("MTS Control");
  const dark = rgb(0.07, 0.075, 0.085),
    red = rgb(0.79, 0.12, 0.17),
    ink = rgb(0.12, 0.13, 0.15),
    muted = rgb(0.38, 0.4, 0.44),
    line = rgb(0.86, 0.87, 0.89);
  let page: PDFPage,
    y = 0;
  const width = 595.28,
    height = 841.89,
    margin = 44,
    content = width - 2 * margin;
  let logo: PDFImage | undefined;
  if (input.logo) {
    try {
      logo = await doc.embedPng(input.logo);
    } catch {
      try {
        logo = await doc.embedJpg(input.logo);
      } catch {
        /* Company name remains legible if the optional logo is unavailable. */
      }
    }
  }
  const clean = (s: string, font: PDFFont) =>
    Array.from(s.replace(/\r/g, "").replace(/\t/g, "  "))
      .map((c) => {
        try {
          font.encodeText(c);
          return c;
        } catch {
          return c === "\n" ? "\n" : "?";
        }
      })
      .join("");
  function newPage() {
    page = doc.addPage([width, height]);
    page.drawRectangle({
      x: 0,
      y: height - 112,
      width,
      height: 112,
      color: dark,
    });
    page.drawRectangle({ x: 0, y: height - 115, width, height: 3, color: red });
    if (logo) {
      const scale = Math.min(100 / logo.width, 60 / logo.height);
      page.drawImage(logo, {
        x: margin,
        y: height - 86,
        width: logo.width * scale,
        height: logo.height * scale,
      });
    } else
      page.drawText("MTS ARTS", {
        x: margin,
        y: height - 64,
        font: bold,
        size: 20,
        color: rgb(1, 1, 1),
      });
    page.drawText(clean(String(details.kind || "Documento"), bold), {
      x: width - margin - 235,
      y: height - 51,
      font: bold,
      size: 17,
      color: rgb(1, 1, 1),
      maxWidth: 235,
    });
    page.drawText(
      clean(String(details.number || "PRÉVIA · NÃO EMITIDO"), regular),
      {
        x: width - margin - 235,
        y: height - 73,
        font: regular,
        size: 10,
        color: rgb(0.75, 0.76, 0.79),
      },
    );
    y = height - 145;
  }
  function space(required = 30) {
    if (y - required < 58) newPage();
  }
  function text(
    value: unknown,
    size = 10,
    font = regular,
    color = ink,
    maxWidth = content,
    x = margin,
  ) {
    const raw = clean(String(value ?? ""), font);
    for (const paragraph of raw.split("\n")) {
      const words = paragraph.split(/\s+/);
      let current = "";
      const lines: string[] = [];
      for (let word of words) {
        while (font.widthOfTextAtSize(word, size) > maxWidth) {
          let cut = word.length;
          while (
            cut > 1 &&
            font.widthOfTextAtSize(word.slice(0, cut), size) > maxWidth
          )
            cut--;
          if (current) {
            lines.push(current);
            current = "";
          }
          lines.push(word.slice(0, cut));
          word = word.slice(cut);
        }
        const candidate = current ? current + " " + word : word;
        if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
          lines.push(current);
          current = word;
        } else current = candidate;
      }
      lines.push(current);
      for (const l of lines) {
        space(size + 7);
        if (l) page.drawText(l, { x, y, font, size, color });
        y -= size + 6;
      }
    }
  }
  function section(title: string) {
    space(45);
    y -= 12;
    text(title, 11, bold, red);
    y -= 3;
  }
  function rule() {
    space(16);
    page.drawLine({
      start: { x: margin, y },
      end: { x: width - margin, y },
      thickness: 0.6,
      color: line,
    });
    y -= 16;
  }
  newPage();
  text(record.name, 20, bold);
  text(
    `Emissão: ${dateLabel(record.created_at)}${record.due_date ? "  |  Validade / prazo: " + dateLabel(record.due_date) : ""}`,
    9,
    regular,
    muted,
  );
  rule();
  section("PRESTADOR");
  text(company?.name || "MTS ARTS", 11, bold);
  const cd = company?.details || {};
  text(
    [cd.document, company?.phone, company?.email, cd.website, cd.instagram]
      .filter(Boolean)
      .join("  ·  "),
    9,
    regular,
    muted,
  );
  if (cd.address) text(cd.address, 9, regular, muted);
  if (client) {
    section("CLIENTE");
    text(client.name, 11, bold);
    text(
      [
        client.details.document || client.details.cpf_cnpj,
        client.phone,
        client.email,
      ]
        .filter(Boolean)
        .join("  ·  "),
      9,
      regular,
      muted,
    );
    if (client.details.address) text(client.details.address, 9, regular, muted);
  }
  if (String(details.kind) === "Relatório financeiro") {
    section("PERÍODO");
    text(
      `${dateLabel(String(details.report_from || ""))} a ${dateLabel(String(details.report_to || ""))}`,
    );
    const rows = parseJson<
      { name: string; date: string; amount_cents: number; direction: string }[]
    >(details.report_json, []);
    const received = rows
        .filter((r) => r.direction === "income")
        .reduce((s, r) => s + Number(r.amount_cents), 0),
      expense = rows
        .filter((r) => r.direction === "expense")
        .reduce((s, r) => s + Number(r.amount_cents), 0);
    section("PAGAMENTOS CONFIRMADOS");
    for (const r of rows) {
      text(
        `${dateLabel(r.date)} · ${r.direction === "expense" ? "Saída" : "Entrada"} · ${brl(r.amount_cents)}`,
        10,
        bold,
      );
      text(r.name, 9, regular, muted);
      y -= 5;
    }
    if (!rows.length) text("Nenhum pagamento confirmado no período.");
    rule();
    text(`Recebido: ${brl(received)}`, 12, bold);
    text(`Despesas: ${brl(expense)}`, 11);
    text(`Saldo: ${brl(received - expense)}`, 12, bold);
  } else {
    section(details.kind === "Recibo" ? "PAGAMENTO RECEBIDO" : "SERVIÇOS");
    for (const item of items) {
      space(60);
      text(item.name, 11, bold, ink, content - 110);
      text(
        `${item.quantity} × ${brl(item.unit_cents)}  =  ${brl(item.quantity * item.unit_cents)}`,
        10,
        regular,
        muted,
      );
      if (item.description) text(item.description, 9, regular, muted);
      y -= 7;
      rule();
    }
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unit_cents, 0),
      discount = Number(details.discount_cents || 0);
    if (discount) {
      text(`Subtotal: ${brl(subtotal)}`, 10, regular, muted);
      text(`Desconto: ${brl(discount)}`, 10, regular, muted);
    }
    text(
      `${details.kind === "Recibo" ? "Valor recebido" : "Total"}: ${brl(record.amount_cents)}`,
      16,
      bold,
    );
    if (details.kind === "Recibo") {
      section("CONFIRMAÇÃO");
      text(
        `Pagamento em ${dateLabel(String(details.payment_date || record.due_date || record.created_at))} · ${String(details.method || "Não informado")}`,
      );
      text(
        `Declaramos o recebimento de ${brl(record.amount_cents)} referente ao serviço acima. Este recibo corresponde exclusivamente ao pagamento registrado.`,
        10,
      );
    }
  }
  for (const [key, title] of [
    ["body", "CONDIÇÕES E TERMOS"],
    ["payment_terms", "CONDIÇÕES DE PAGAMENTO"],
    ["recurring", "MENSALIDADES"],
    ["deadline", "PRAZOS"],
  ] as const) {
    if (details[key]) {
      section(title);
      text(details[key]);
    }
  }
  if (record.description) {
    section("OBSERVAÇÕES");
    text(record.description);
  }
  if (details.kind === "Contrato") {
    section("ASSINATURAS");
    space(85);
    y -= 40;
    rule();
    text(
      `${company?.name || "MTS ARTS"} / ${client?.name || "Contratante"}`,
      10,
      regular,
      muted,
    );
    text(
      "A assinatura e a aceitação devem ser realizadas pelas partes.",
      9,
      regular,
      muted,
    );
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({
      start: { x: margin, y: 42 },
      end: { x: width - margin, y: 42 },
      thickness: 0.6,
      color: line,
    });
    p.drawText(clean(company?.name || "MTS ARTS", regular), {
      x: margin,
      y: 27,
      size: 8,
      font: regular,
      color: muted,
    });
    p.drawText(`${i + 1} / ${pages.length}`, {
      x: width - margin - 35,
      y: 27,
      size: 8,
      font: regular,
      color: muted,
    });
  });
  return doc.save();
}
export function pdfBlob(bytes: Uint8Array) {
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}
export function downloadPdf(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(pdfBlob(bytes)),
    a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 120) + ".pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
