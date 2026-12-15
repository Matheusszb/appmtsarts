import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/hooks/use-workspace";
import { db } from "@/lib/supabase";
import type { RecordData } from "@/lib/types";
import { brl, toCents, today, splitPayment } from "@/lib/utils";
import {
  serviceTypes,
  live,
  installmentPlan,
  type Installment,
} from "@/lib/billing";
import {
  Button,
  Modal,
  SaveForm,
  TextField,
  SelectField,
  NotesField,
} from "./ui";
export function ClientForm({
  row,
  onClose,
}: {
  row?: RecordData;
  onClose: () => void;
}) {
  const { save } = useWorkspace();
  const [v, setV] = useState({
    name: row?.name || "",
    phone: row?.phone || String(row?.details.whatsapp || ""),
    email: row?.email || "",
    document: String(row?.details.document || row?.details.cpf_cnpj || ""),
    address: String(row?.details.address || ""),
    description: row?.description || "",
  });
  const set = (k: keyof typeof v) => (s: string) => setV({ ...v, [k]: s });
  return (
    <Modal
      title={row ? "Editar cliente" : "Novo cliente"}
      description="Os dados serão usados nas cobranças e nos documentos."
      onClose={onClose}
    >
      <SaveForm
        onClose={onClose}
        onSave={async () => {
          if (!v.name.trim()) throw new Error("Informe o nome do cliente.");
          if (v.phone.replace(/\D/g, "").length < 10)
            throw new Error("Informe um WhatsApp com DDD.");
          await save(
            "clients",
            {
              name: v.name.trim(),
              phone: v.phone,
              email: v.email,
              status: row?.status || "Ativo",
              description: v.description,
              details: {
                ...row?.details,
                document: v.document,
                address: v.address,
              },
            },
            row?.id,
          );
        }}
      >
        <TextField
          label="Nome do cliente ou empresa"
          value={v.name}
          onChange={set("name")}
          required
        />
        <TextField
          label="WhatsApp com DDD"
          value={v.phone}
          onChange={set("phone")}
          type="tel"
          required
        />
        <TextField
          label="E-mail (opcional)"
          value={v.email}
          onChange={set("email")}
          type="email"
        />
        <TextField
          label="CPF ou CNPJ (opcional)"
          value={v.document}
          onChange={set("document")}
        />
        <div className="b-span">
          <TextField
            label="Endereço (opcional)"
            value={v.address}
            onChange={set("address")}
          />
        </div>
        <NotesField value={v.description} onChange={set("description")} />
      </SaveForm>
    </Modal>
  );
}
export function MonthlyForm({
  row,
  onClose,
  clientId,
}: {
  row?: RecordData;
  onClose: () => void;
  clientId?: string;
}) {
  const { data, membership, refresh } = useWorkspace();
  const [v, setV] = useState({
    client_id: row?.client_id || clientId || "",
    category: row?.category || "Site",
    name: row?.name || "",
    amount: row ? (row.amount_cents / 100).toFixed(2).replace(".", ",") : "",
    cost: row?.details.cost_cents
      ? (Number(row.details.cost_cents) / 100).toFixed(2).replace(".", ",")
      : "",
    day: String(row?.details.billing_day || row?.due_date?.slice(-2) || 30),
    first: row?.due_date || today(),
    description: row?.description || "",
    status: row?.status || "Ativa",
    url: String(row?.details.url || row?.details.website || ""),
    ad: String(row?.details.ad_platform || "Google Ads"),
    custom: String(row?.details.custom_category || ""),
  });
  const set = (k: keyof typeof v) => (s: string) => setV({ ...v, [k]: s });
  const client = data.clients?.find((c) => c.id === v.client_id);
  let profit = "";
  try {
    if (v.amount)
      profit = brl(toCents(v.amount) - toCents(v.cost.trim() || "0"));
  } catch {
    // SaveForm shows the validation error on submit.
  }
  const [creationKey] = useState(() => crypto.randomUUID());
  return (
    <Modal
      title={row ? "Editar mensalidade" : "Nova cobrança mensal"}
      description="Uma cobrança por mês, com o histórico de cada competência."
      onClose={onClose}
    >
      <SaveForm
        onClose={onClose}
        onSave={async () => {
          if (!membership)
            throw new Error("Conecte o Supabase e entre na sua conta.");
          const { error } = await db().rpc("save_monthly_charge", {
            p_org: membership.organization_id,
            p_id: row?.id || null,
            p_record: {
              client_id: v.client_id,
              name: v.name,
              category: v.category,
              status: v.status,
              amount_cents: toCents(v.amount),
              due_date: v.first,
              description: v.description,
              details: {
                ...row?.details,
                billing_day: Number(v.day),
                cost_cents: toCents(v.cost.trim() || "0"),
                creation_key: row?.details.creation_key || creationKey,
                url: v.url,
                ad_platform: v.ad,
                custom_category: v.custom,
              },
            },
          });
          if (error) throw error;
          await refresh();
        }}
      >
        <SelectField
          label="Cliente"
          value={v.client_id}
          onChange={set("client_id")}
          options={[
            { value: "", label: "Selecione um cliente" },
            ...(data.clients || [])
              .filter((c) => !c.deleted_at || c.id === row?.client_id)
              .map((c) => ({ value: c.id, label: c.name })),
          ]}
          required
        />
        <TextField
          label="WhatsApp do cliente"
          value={client?.phone || ""}
          onChange={() => {}}
          disabled
          hint="Preenchido a partir do cadastro do cliente."
        />
        <SelectField
          label="Tipo de serviço"
          value={v.category}
          onChange={set("category")}
          options={serviceTypes}
        />
        <TextField
          label="Nome ou descrição do serviço"
          value={v.name}
          onChange={set("name")}
          required
        />
        {["Site", "Hospedagem", "Manutenção de sistemas"].includes(
          v.category,
        ) && (
          <div className="b-span">
            <TextField
              label="Endereço do site (opcional)"
              value={v.url}
              onChange={set("url")}
              type="url"
            />
          </div>
        )}
        {v.category === "Tráfego pago" && (
          <SelectField
            label="Plataforma dos anúncios"
            value={v.ad}
            onChange={set("ad")}
            options={["Google Ads", "Meta Ads", "Ambos"]}
          />
        )}{" "}
        {v.category === "Outros" && (
          <TextField
            label="Categoria personalizada"
            value={v.custom}
            onChange={set("custom")}
            required
          />
        )}
        <TextField
          label="Valor mensal (R$)"
          value={v.amount}
          onChange={set("amount")}
          required
        />
        <TextField
          label="Custo mensal (R$)"
          value={v.cost}
          onChange={set("cost")}
          hint="Opcional. Só entra no cálculo do lucro."
        />
        {profit && (
          <output className="b-profit b-span">
            Lucro mensal <strong>{profit}</strong>
          </output>
        )}
        <TextField
          label="Dia fixo de vencimento"
          value={v.day}
          onChange={set("day")}
          type="number"
          min={1}
          max={31}
          required
          hint="Nos meses mais curtos, usamos o último dia."
        />
        <TextField
          label="Primeiro vencimento"
          type="date"
          value={v.first}
          onChange={set("first")}
          required
        />
        <SelectField
          label="Status da mensalidade"
          value={v.status}
          onChange={set("status")}
          options={[
            "Ativa",
            "Pausada",
            "Cancelada",
            "Atrasada",
            "Suspensa",
            "Encerrada",
          ]}
        />
        <NotesField value={v.description} onChange={set("description")} />
        {row && (
          <p className="b-hint b-span">
            Alterações de valor valem para novas cobranças. As já emitidas e os
            pagamentos anteriores são preservados.
          </p>
        )}
      </SaveForm>
    </Modal>
  );
}
export function OneOffForm({
  row,
  onClose,
  clientId,
}: {
  row?: RecordData;
  onClose: () => void;
  clientId?: string;
}) {
  const { data, membership, refresh } = useWorkspace(),
    company = live(data.company_settings)[0];
  const existing = live(data.accounts_receivable)
    .filter((a) => row && a.source_id === row.id && a.status !== "Cancelado")
    .sort(
      (a, b) => Number(a.details.installment) - Number(b.details.installment),
    );
  const hasPayments = existing.some((a) => a.paid_cents > 0);
  const withoutClient = !!row && !row.client_id;
  const [v, setV] = useState({
    client: row?.client_id || clientId || "",
    name: row?.name || "",
    amount: row ? (row.amount_cents / 100).toFixed(2).replace(".", ",") : "",
    condition: row
      ? "Personalizado"
      : String(company?.details.default_payment || "Integral"),
    count: "3",
    first: row?.due_date || today(),
    delivery: today(),
    description: row?.description || "",
  });
  const [custom, setCustom] = useState<Installment[]>(
    existing.length
      ? existing.map((a) => ({
          id: a.id,
          amount_cents: a.amount_cents,
          due_date: a.due_date || today(),
          label: String(a.details.label || "Parcela"),
        }))
      : [{ amount_cents: 0, due_date: today() }],
  );
  const [customValues, setCustomValues] = useState(
    custom.map((p) => (p.amount_cents / 100).toFixed(2).replace(".", ",")),
  );
  const [key] = useState(() => crypto.randomUUID());
  const set = (k: keyof typeof v) => (s: string) => setV({ ...v, [k]: s });
  let plan: Installment[] = [],
    error = "";
  try {
    const total = toCents(v.amount || "0");
    if (v.condition === "Personalizado") plan = custom;
    else if (v.condition === "40% de entrada / 60% na entrega") {
      const { deposit, remaining } = splitPayment(total);
      plan = [
        { amount_cents: deposit, due_date: v.first, label: "Entrada (40%)" },
        {
          amount_cents: remaining,
          due_date: v.delivery,
          label: "Entrega (60%)",
        },
      ];
    } else
      plan = installmentPlan(
        total,
        v.condition === "Pix parcelado" ? Number(v.count) : 1,
        v.first,
      );
  } catch (e) {
    error = e instanceof Error ? e.message : "Confira os valores.";
  }
  return (
    <Modal
      title={row ? "Editar cobrança avulsa" : "Nova cobrança avulsa"}
      description="Defina o total e como o cliente vai pagar."
      onClose={onClose}
    >
      <SaveForm
        onClose={onClose}
        onSave={async () => {
          if (!membership)
            throw new Error("Conecte o Supabase e entre na sua conta.");
          if (error) throw new Error(error);
          if (v.condition === "Personalizado")
            custom.forEach((p, i) => {
              const paid = existing.find((a) => a.id === p.id)?.paid_cents ?? 0;
              if (p.amount_cents < paid)
                throw new Error(
                  "A parcela " + (i + 1) + " já recebeu " + brl(paid) + ".",
                );
              if (toCents(customValues[i] || "0") !== p.amount_cents)
                throw new Error("Confira o valor de cada parcela.");
            });
          const total = toCents(v.amount);
          if (plan.reduce((s, p) => s + p.amount_cents, 0) !== total)
            throw new Error("A soma das parcelas precisa ser igual ao total.");
          const { error: e } = await db().rpc("save_oneoff_charge", {
            p_org: membership.organization_id,
            p_id: row?.id || null,
            p_request: key,
            p_record: {
              client_id: v.client,
              name: v.name,
              amount_cents: total,
              description: v.description,
              details: { ...row?.details, condition: v.condition },
            },
            p_plan: plan,
          });
          if (e) throw e;
          await refresh();
        }}
      >
        <SelectField
          label={withoutClient ? "Cliente (opcional)" : "Cliente"}
          value={v.client}
          onChange={set("client")}
          disabled={hasPayments}
          options={[
            {
              value: "",
              label: withoutClient ? "Sem vínculo" : "Selecione um cliente",
            },
            ...(data.clients || [])
              .filter((c) => !c.deleted_at || c.id === row?.client_id)
              .map((c) => ({ value: c.id, label: c.name })),
          ]}
          required={!withoutClient}
        />
        <TextField
          label={withoutClient ? "Nome do pedido" : "Serviço"}
          value={v.name}
          onChange={set("name")}
          required
        />
        <TextField
          label="Valor total (R$)"
          value={v.amount}
          onChange={set("amount")}
          required
        />
        <SelectField
          label="Condição de pagamento"
          value={v.condition}
          onChange={set("condition")}
          disabled={hasPayments}
          options={[
            "Integral",
            "40% de entrada / 60% na entrega",
            "Pix parcelado",
            "Personalizado",
          ]}
        />
        {v.condition !== "Personalizado" && (
          <TextField
            label="Primeiro vencimento"
            type="date"
            value={v.first}
            onChange={set("first")}
            required
          />
        )}
        {v.condition === "40% de entrada / 60% na entrega" && (
          <TextField
            label="Vencimento na entrega"
            type="date"
            value={v.delivery}
            onChange={set("delivery")}
            required
          />
        )}
        {v.condition === "Pix parcelado" && (
          <TextField
            label="Quantidade de parcelas"
            type="number"
            value={v.count}
            onChange={set("count")}
            min={1}
            max={36}
            required
          />
        )}
        {v.condition === "Personalizado" && (
          <div className="b-installments">
            {hasPayments && (
              <p className="b-hint">
                Mantenha o cliente e as parcelas com pagamentos. Você pode
                ajustar as datas e os valores a partir do que já foi recebido.
              </p>
            )}
            {custom.map((p, i) => (
              <div className="b-installment" key={i}>
                <TextField
                  label={`Parcela ${i + 1} (R$)`}
                  value={customValues[i] || ""}
                  onChange={(s) => {
                    setCustomValues(
                      customValues.map((x, j) => (i === j ? s : x)),
                    );
                    try {
                      setCustom(
                        custom.map((x, j) =>
                          i === j
                            ? { ...x, amount_cents: toCents(s || "0") }
                            : x,
                        ),
                      );
                    } catch {}
                  }}
                  required
                />
                <TextField
                  label="Vencimento"
                  value={p.due_date}
                  onChange={(s) =>
                    setCustom(
                      custom.map((x, j) =>
                        i === j ? { ...x, due_date: s } : x,
                      ),
                    )
                  }
                  type="date"
                  required
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Excluir parcela ${i + 1}`}
                  disabled={
                    custom.length === 1 ||
                    existing.some((a) => a.id === p.id && a.paid_cents > 0)
                  }
                  onClick={() => {
                    setCustom(custom.filter((_, j) => j !== i));
                    setCustomValues(customValues.filter((_, j) => j !== i));
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              disabled={custom.length >= 36}
              onClick={() => {
                setCustom([...custom, { amount_cents: 0, due_date: today() }]);
                setCustomValues([...customValues, ""]);
              }}
            >
              <Plus />
              Adicionar parcela
            </Button>
          </div>
        )}
        <div className="b-paper-note b-span">
          {plan.length ? (
            plan.map((p, i) => (
              <p key={i}>
                {p.label || `Parcela ${i + 1}`} ·{" "}
                {p.due_date.split("-").reverse().join("/")} ·{" "}
                {brl(p.amount_cents)}
              </p>
            ))
          ) : (
            <p>Informe o valor para calcular as parcelas.</p>
          )}
          <strong>
            Total das parcelas:{" "}
            {brl(plan.reduce((s, p) => s + p.amount_cents, 0))}
          </strong>
        </div>
        <NotesField value={v.description} onChange={set("description")} />
      </SaveForm>
    </Modal>
  );
}
