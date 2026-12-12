import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { buildBillingPdf } from "../src/lib/billing-pdf";
import { documentKinds } from "../src/lib/billing";
import type { RecordData } from "../src/lib/types";
const base: RecordData = {
  id: "test-pdf",
  organization_id: "test",
  name: "Identidade visual · TESTE DE QUALIDADE",
  status: "Emitido",
  amount_cents: 15990,
  paid_cents: 0,
  created_at: "2026-12-11T15:00:00Z",
  updated_at: "2026-12-11T15:00:00Z",
  details: {},
};
describe("PDFs reais A4", () => {
  it("gera os cinco tipos com logomarca, múltiplas páginas e texto extenso", async () => {
    mkdirSync(".qa/pdf", { recursive: true });
    for (const kind of documentKinds) {
      const details = {
        kind,
        number: "TESTE-2026-00001",
        items_json: JSON.stringify([
          {
            name: "Identidade visual completa",
            description:
              "Criação de logotipo, versões, paleta de cores e aplicações.",
            quantity: 1,
            unit_cents: 15990,
          },
        ]),
        payment_terms: "40% de entrada e 60% na entrega.",
        deadline: "15 dias úteis após aprovação.",
        payment_date: "2026-12-10",
        method: "Pix",
        report_from: "2026-12-01",
        report_to: "2026-12-31",
        report_json: JSON.stringify([
          {
            name: "Identidade visual",
            date: "2026-12-10",
            amount_cents: 15990,
            direction: "income",
          },
        ]),
        body:
          kind === "Contrato"
            ? "Cláusula de prestação de serviços: ".repeat(400)
            : "Condições acordadas entre as partes. Este é um documento de teste.",
      };
      const bytes = await buildBillingPdf({
        document: { ...base, details },
        client: {
          ...base,
          name: "CLIENTE DE TESTE",
          phone: "(11) 99999-9999",
          email: "teste@example.com",
          details: { document: "DADO DE TESTE", address: "Endereço de teste" },
        },
        company: {
          ...base,
          name: "MTS ARTS",
          phone: "(11) 99999-9999",
          email: "teste@example.com",
          details: { website: "https://mtsarts.com.br" },
        },
        logo: new Uint8Array(readFileSync("public/mts-arts.png")),
      });
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getTitle()).toBe(base.name);
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(
        kind === "Contrato" ? 3 : 1,
      );
      for (const page of pdf.getPages()) {
        expect(page.getWidth()).toBeCloseTo(595.28);
        expect(page.getHeight()).toBeCloseTo(841.89);
      }
      writeFileSync(`.qa/pdf/${kind}.pdf`, bytes);
    }
  }, 15000);
});
