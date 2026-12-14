import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  Eye,
  Download,
  Copy,
  Pencil,
  Printer,
  Share2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useWorkspace } from "@/hooks/use-workspace";
import { db } from "@/lib/supabase";
import type { RecordData } from "@/lib/types";
import { brl, toCents, today, dateLabel } from "@/lib/utils";
import {
  live,
  documentKinds,
  parseJson,
  type DocumentItem,
} from "@/lib/billing";
import { buildBillingPdf, pdfBlob, downloadPdf } from "@/lib/billing-pdf";
import { Input } from "@/components/ui/input";
import {
  PageHeading,
  Button,
  Empty,
  Modal,
  SaveForm,
  TextField,
  SelectField,
  NotesField,
} from "./ui";
async function logo(company?: RecordData) {
  let url = "/mts-arts.png";
  if (company?.details?.logo_path) {
    const signed = await db()
      .storage.from("mts-private")
      .createSignedUrl(String(company.details.logo_path), 60);
    if (signed.error) throw signed.error;
    url = signed.data.signedUrl;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error("Não foi possível carregar a logomarca.");
  return new Uint8Array(await r.arrayBuffer());
}
export default function DocumentsPage() {
  const { data, archive } = useWorkspace();
  const [params, setParams] = useSearchParams(),
    [form, setForm] = useState<{ row?: RecordData; duplicate?: boolean }>(),
    [preview, setPreview] = useState<RecordData>(),
    [search, setSearch] = useState(""),
    [kind, setKind] = useState("Todos");
  const company = live(data.company_settings)[0];
  const docs = live(data.billing_documents),
    receiptSources = new Set(
      docs.filter((d) => d.details.kind === "Recibo").map((d) => d.source_id),
    );
  const legacy: RecordData[] = [
    ...live(data.proposals).map((r) => ({
      ...r,
      details: {
        ...r.details,
        kind: "Proposta comercial",
        items_json: JSON.stringify(
          live(data.proposal_items)
            .filter(
              (i) => i.source_id === r.id || i.details.proposal_id === r.id,
            )
            .map((i) => ({
              name: i.name,
              quantity: Number(i.details.quantity || 1),
              unit_cents: Number(i.details.unit_cents || i.amount_cents),
              description: i.description,
            })),
        ),
      },
    })),
    ...live(data.contracts).map((r) => ({
      ...r,
      details: { ...r.details, kind: "Contrato" },
    })),
    ...live(data.receipts)
      .filter(
        (r) =>
          r.details.direction !== "expense" && !receiptSources.has(r.source_id),
      )
      .map((r) => {
        const payment = data.payments?.find((p) => p.id === r.source_id);
        return {
          ...r,
          details: {
            ...r.details,
            kind: "Recibo",
            payment_date: payment?.due_date || r.due_date,
            method: payment?.details.method || r.details.method,
            items_json: JSON.stringify([
              { name: r.name, quantity: 1, unit_cents: r.amount_cents },
            ]),
          },
        };
      }),
  ];
  const rows = [...docs, ...legacy].filter(
    (d) =>
      (kind === "Todos" || d.details.kind === kind) &&
      `${d.name} ${d.details.number || ""} ${data.clients?.find((c) => c.id === d.client_id)?.name || ""}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!params.get("pagamento") || d.source_id === params.get("pagamento")),
  );
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (params.get("novo") === "1") {
        setForm({});
        setParams(
          (p) => {
            p.delete("novo");
            return p;
          },
          { replace: true },
        );
      }
      const id = params.get("documento"),
        d = data.billing_documents?.find((d) => d.id === id);
      if (d) {
        setPreview(d);
        setParams(
          (p) => {
            p.delete("documento");
            return p;
          },
          { replace: true },
        );
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [params, data, setParams]);
  async function pdf(row: RecordData) {
    return buildBillingPdf({
      document: row,
      client: data.clients?.find((c) => c.id === row.client_id),
      company,
      logo: await logo(
        parseJson<RecordData | undefined>(row.details.company_json, company),
      ),
    });
  }
  async function download(row: RecordData) {
    try {
      downloadPdf(await pdf(row), `${row.details.number || row.name}`);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Não foi possível gerar o PDF.",
      );
    }
  }
  return (
    <>
      <PageHeading
        title="Central de documentos"
        description="Orçamentos, propostas, contratos, recibos e relatórios em A4."
      >
        <Button onClick={() => setForm({})}>
          <Plus />
          Novo documento
        </Button>
      </PageHeading>
      <section className="b-panel">
        <div className="b-panel-head">
          <div className="b-toolbar">
            <select
              aria-label="Tipo de documento"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              {["Todos", ...documentKinds].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <Input
              aria-label="Buscar documento"
              placeholder="Buscar documento ou cliente…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {params.get("pagamento") && (
              <Button variant="outline" onClick={() => setParams({})}>
                Ver todos
              </Button>
            )}
          </div>
        </div>
        {rows.length ? (
          <div className="b-table-wrap">
            <table className="b-table b-table-mobile">
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Cliente / emissão</th>
                  <th>Valor</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.name}</strong>
                      <small>
                        {String(d.details.kind)} ·{" "}
                        {String(d.details.number || "Documento anterior")}
                      </small>
                    </td>
                    <td>
                      {data.clients?.find((c) => c.id === d.client_id)?.name ||
                        "MTS ARTS"}
                      <small>{dateLabel(d.created_at)}</small>
                    </td>
                    <td className="b-money">{brl(d.amount_cents)}</td>
                    <td>
                      <div className="b-row-actions">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setPreview(d)}
                        >
                          <Eye />
                          Ver PDF
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Baixar ${d.name}`}
                          onClick={() => void download(d)}
                        >
                          <Download />
                        </Button>
                        {d.details.kind !== "Recibo" && (
                          <>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={`Editar ${d.name}`}
                              onClick={() =>
                                setForm({
                                  row: d,
                                  duplicate: !docs.some((r) => r.id === d.id),
                                })
                              }
                            >
                              <Pencil />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={`Duplicar ${d.name}`}
                              onClick={() =>
                                setForm({ row: d, duplicate: true })
                              }
                            >
                              <Copy />
                            </Button>
                          </>
                        )}
                        {docs.some((r) => r.id === d.id) && (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Arquivar ${d.name}`}
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Arquivar este documento? Ele será preservado no banco.",
                                )
                              )
                                void archive("billing_documents", d).catch(
                                  (e) => toast.error(e.message),
                                );
                            }}
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Documentos que acompanham seu trabalho."
            description="Crie um documento com os dados do cliente. Os recibos também são gerados ao confirmar pagamentos."
            action={
              <Button onClick={() => setForm({})}>Criar documento</Button>
            }
          />
        )}
      </section>
      {form && (
        <DocumentForm
          {...form}
          onClose={() => setForm(undefined)}
          onPreview={setPreview}
        />
      )}{" "}
      {preview && (
        <PdfPreview
          row={preview}
          company={company}
          client={data.clients?.find((c) => c.id === preview.client_id)}
          onClose={() => setPreview(undefined)}
        />
      )}
    </>
  );
}
function DocumentForm({
  row,
  duplicate,
  onClose,
  onPreview,
}: {
  row?: RecordData;
  duplicate?: boolean;
  onClose: () => void;
  onPreview: (r: RecordData) => void;
}) {
  const { data, membership, refresh } = useWorkspace(),
    company = live(data.company_settings)[0];
  const initial = String(row?.details.kind || "Orçamento");
  const [v, setV] = useState({
    kind: initial,
    name: row?.name ? `${row.name}${duplicate ? " (cópia)" : ""}` : "",
    client: row?.client_id || "",
    discount: String(Number(row?.details.discount_cents || 0) / 100).replace(
      ".",
      ",",
    ),
    due: row?.due_date || "",
    description: row?.description || "",
    terms: String(
      row?.details.payment_terms ||
        company?.details.default_payment ||
        "40% de entrada e 60% na entrega.",
    ),
    recurring: String(row?.details.recurring || ""),
    deadline: String(row?.details.deadline || ""),
    body: String(
      row?.details.body || company?.details[`template_${initial}`] || "",
    ),
    payment: row?.source_id || "",
    from: String(row?.details.report_from || today().slice(0, 7) + "-01"),
    to: String(row?.details.report_to || today()),
  });
  const [items, setItems] = useState<DocumentItem[]>(
      parseJson(row?.details.items_json, [
        { name: "", quantity: 1, unit_cents: 0 },
      ]),
    ),
    [key] = useState(() => crypto.randomUUID());
  const set = (k: keyof typeof v) => (s: string) => setV({ ...v, [k]: s });
  const [itemAmounts, setItemAmounts] = useState(
    items.map((i) => (i.unit_cents / 100).toFixed(2).replace(".", ",")),
  );
  function record(): RecordData {
    const sum = items.reduce((s, i) => s + i.quantity * i.unit_cents, 0),
      payment = data.payments?.find((p) => p.id === v.payment),
      client = data.clients?.find((c) => c.id === v.client);
    const report = live(data.payments)
      .filter((p) => p.due_date && p.due_date >= v.from && p.due_date <= v.to)
      .map((p) => ({
        name: p.name,
        amount_cents: p.amount_cents,
        date: p.due_date,
        direction: p.details.direction,
      }));
    return {
      id: duplicate ? "" : row?.id || "",
      organization_id: membership?.organization_id || "",
      name: v.name || v.kind,
      status: "Emitido",
      amount_cents:
        v.kind === "Recibo"
          ? payment?.amount_cents || 0
          : v.kind === "Relatório financeiro"
            ? report
                .filter((p) => p.direction === "income")
                .reduce((s, p) => s + p.amount_cents, 0)
            : sum - toCents(v.discount || "0"),
      paid_cents: 0,
      client_id: v.kind === "Recibo" ? payment?.client_id : v.client || null,
      source_id: v.kind === "Recibo" ? v.payment : null,
      due_date: v.due || null,
      description: v.description,
      created_at: row?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      details: {
        ...row?.details,
        kind: v.kind,
        number: undefined as never,
        discount_cents: toCents(v.discount || "0"),
        payment_terms: ["Recibo", "Relatório financeiro"].includes(v.kind)
          ? ""
          : v.terms,
        recurring: ["Recibo", "Relatório financeiro"].includes(v.kind)
          ? ""
          : v.recurring,
        deadline: ["Recibo", "Relatório financeiro"].includes(v.kind)
          ? ""
          : v.deadline,
        body: ["Recibo", "Relatório financeiro"].includes(v.kind) ? "" : v.body,
        report_from: v.from,
        report_to: v.to,
        report_json: JSON.stringify(report),
        payment_date: payment?.due_date || null,
        method: payment?.details.method || "",
        items_json: JSON.stringify(
          v.kind === "Recibo"
            ? [
                {
                  name: payment?.name || "Pagamento",
                  quantity: 1,
                  unit_cents: payment?.amount_cents || 0,
                },
              ]
            : items,
        ),
        client_json: JSON.stringify(
          v.kind === "Recibo"
            ? data.clients?.find((c) => c.id === payment?.client_id)
            : client,
        ),
        company_json: JSON.stringify(company),
      },
    };
  }
  return (
    <Modal
      title={row && !duplicate ? "Editar documento" : "Novo documento"}
      description="Preencha e confira o PDF antes de emitir."
      onClose={onClose}
      wide
    >
      <SaveForm
        onClose={onClose}
        label="Salvar documento"
        extra={
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              try {
                onPreview(record());
              } catch (e) {
                toast.error(
                  e instanceof Error ? e.message : "Confira os campos.",
                );
              }
            }}
          >
            <Eye />
            Pré-visualizar
          </Button>
        }
        onSave={async () => {
          if (!membership)
            throw new Error("Conecte o Supabase e entre na sua conta.");
          items.forEach((item, i) => {
            if (toCents(itemAmounts[i] || "0") !== item.unit_cents)
              throw new Error("Confira os valores dos serviços.");
          });
          const r = record();
          const { error } = await db().rpc("save_billing_document", {
            p_org: membership.organization_id,
            p_id: duplicate ? null : row?.id || null,
            p_record: r,
            p_items: items,
            p_request: key,
          });
          if (error) throw error;
          await refresh();
        }}
      >
        <SelectField
          label="Tipo de documento"
          value={v.kind}
          onChange={(s) =>
            setV({
              ...v,
              kind: s,
              body: String(company?.details[`template_${s}`] || ""),
            })
          }
          options={documentKinds}
        />
        <TextField
          label="Título"
          value={v.name}
          onChange={set("name")}
          required
        />
        {v.kind === "Recibo" ? (
          <SelectField
            label="Pagamento confirmado"
            value={v.payment}
            onChange={set("payment")}
            options={[
              { value: "", label: "Selecione um pagamento" },
              ...live(data.payments)
                .filter((p) => p.details.direction === "income")
                .map((p) => ({
                  value: p.id,
                  label: `${p.name} · ${dateLabel(p.due_date)} · ${brl(p.amount_cents)}`,
                })),
            ]}
            required
          />
        ) : v.kind === "Relatório financeiro" ? (
          <>
            <TextField
              label="Período inicial"
              type="date"
              value={v.from}
              onChange={set("from")}
              required
            />
            <TextField
              label="Período final"
              type="date"
              value={v.to}
              onChange={set("to")}
              required
            />
          </>
        ) : (
          <>
            <SelectField
              label="Cliente"
              value={v.client}
              onChange={set("client")}
              options={[
                { value: "", label: "Selecione um cliente" },
                ...live(data.clients).map((c) => ({
                  value: c.id,
                  label: c.name,
                })),
              ]}
              required
            />
            <TextField
              label="Validade / prazo (opcional)"
              value={v.due}
              onChange={set("due")}
              type="date"
            />
            <div className="b-doc-items">
              {items.map((item, i) => (
                <div className="b-doc-item" key={i}>
                  <TextField
                    label={`Serviço ${i + 1}`}
                    value={item.name}
                    onChange={(s) =>
                      setItems(
                        items.map((x, j) => (j === i ? { ...x, name: s } : x)),
                      )
                    }
                    required
                  />
                  <TextField
                    label="Qtd."
                    value={String(item.quantity)}
                    onChange={(s) =>
                      setItems(
                        items.map((x, j) =>
                          j === i ? { ...x, quantity: Number(s) } : x,
                        ),
                      )
                    }
                    type="number"
                    min={1}
                    max={10000}
                    required
                  />
                  <TextField
                    label="Unitário (R$)"
                    value={itemAmounts[i] || ""}
                    onChange={(s) => {
                      setItemAmounts(
                        itemAmounts.map((x, j) => (j === i ? s : x)),
                      );
                      try {
                        setItems(
                          items.map((x, j) =>
                            j === i
                              ? { ...x, unit_cents: toCents(s || "0") }
                              : x,
                          ),
                        );
                      } catch {}
                    }}
                    required
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={items.length === 1}
                    aria-label={`Excluir serviço ${i + 1}`}
                    onClick={() => {
                      setItems(items.filter((_, j) => j !== i));
                      setItemAmounts(itemAmounts.filter((_, j) => j !== i));
                    }}
                  >
                    <Trash2 />
                  </Button>
                  <div className="b-span">
                    <TextField
                      label={`Descrição do serviço ${i + 1} (opcional)`}
                      value={item.description || ""}
                      onChange={(s) =>
                        setItems(
                          items.map((x, j) =>
                            j === i ? { ...x, description: s } : x,
                          ),
                        )
                      }
                    />
                  </div>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                disabled={items.length >= 50}
                onClick={() => {
                  setItems([
                    ...items,
                    { name: "", quantity: 1, unit_cents: 0 },
                  ]);
                  setItemAmounts([...itemAmounts, ""]);
                }}
              >
                <Plus />
                Adicionar serviço
              </Button>
            </div>
            <TextField
              label="Desconto (R$)"
              value={v.discount}
              onChange={set("discount")}
            />
            <TextField
              label="Mensalidades (opcional)"
              value={v.recurring}
              onChange={set("recurring")}
            />
            <NotesField
              label="Condições de pagamento"
              value={v.terms}
              onChange={set("terms")}
            />
            <TextField
              label="Prazo de execução"
              value={v.deadline}
              onChange={set("deadline")}
            />
            <NotesField
              label="Termos / conteúdo do documento"
              value={v.body}
              onChange={set("body")}
            />
          </>
        )}
        <NotesField value={v.description} onChange={set("description")} />
      </SaveForm>
    </Modal>
  );
}
function PdfPreview({
  row,
  company,
  client,
  onClose,
}: {
  row: RecordData;
  company?: RecordData;
  client?: RecordData;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(""),
    [bytes, setBytes] = useState<Uint8Array>(),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      object = "";
    void logo(
      parseJson<RecordData | undefined>(row.details.company_json, company),
    )
      .then((image) =>
        buildBillingPdf({ document: row, company, client, logo: image }),
      )
      .then((b) => {
        if (active) {
          object = URL.createObjectURL(pdfBlob(b));
          setBytes(b);
          setUrl(object);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
      if (object) URL.revokeObjectURL(object);
    };
  }, [row, company, client]);
  async function share() {
    if (!bytes) return;
    const file = new File(
      [pdfBlob(bytes)],
      `${row.details.number || row.name}.pdf`,
      { type: "application/pdf" },
    );
    try {
      if (navigator.canShare?.({ files: [file] }))
        await navigator.share({ files: [file], title: row.name });
      else {
        downloadPdf(bytes, row.name);
        toast.info(
          "PDF baixado. Compartilhe o arquivo no aplicativo que preferir.",
        );
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        toast.error("Não foi possível compartilhar. Use Baixar PDF.");
    }
  }
  return (
    <Modal
      title="Pré-visualização do PDF"
      description={`${row.name} · Formato A4`}
      onClose={onClose}
      wide
    >
      {error ? (
        <p className="b-error" role="alert">
          {error}
        </p>
      ) : url ? (
        <iframe className="b-preview" src={url} title={`PDF de ${row.name}`} />
      ) : (
        <p role="status" className="b-loading">
          Preparando PDF…
        </p>
      )}
      <div className="b-form-footer">
        <Button
          variant="outline"
          disabled={!bytes}
          onClick={() =>
            bytes && downloadPdf(bytes, String(row.details.number || row.name))
          }
        >
          <Download />
          Baixar PDF
        </Button>
        <Button
          variant="outline"
          disabled={!url}
          onClick={() => {
            const frame =
              document.querySelector<HTMLIFrameElement>(".b-preview");
            try {
              frame?.contentWindow?.print();
            } catch {
              window.open(url, "_blank", "noopener");
            }
          }}
        >
          <Printer />
          Imprimir
        </Button>
        <Button disabled={!bytes} onClick={() => void share()}>
          <Share2 />
          Compartilhar
        </Button>
      </div>
    </Modal>
  );
}
