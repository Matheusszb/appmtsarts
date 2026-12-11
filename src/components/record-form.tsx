import { useMemo, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Plus, Trash2 } from "lucide-react";
import { db } from "@/lib/supabase";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldDescription,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/hooks/use-workspace";
import { brl, splitPayment, toCents } from "@/lib/utils";
import type { ModuleDef, RecordData } from "@/lib/types";

const topLevel = [
  "name",
  "client_id",
  "amount_cents",
  "due_date",
  "category",
  "email",
  "phone",
  "description",
];
export function RecordForm({
  module,
  row,
  onClose,
}: {
  module: ModuleDef;
  row?: RecordData;
  onClose: () => void;
}) {
  const { save, data, membership, refresh } = useWorkspace(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      module.fields.map((f) => {
        const raw = row
          ? topLevel.includes(f.key)
            ? module.table === "proposals" && f.key === "amount_cents"
              ? (row.details.unit_cents ?? row.amount_cents)
              : row[f.key as keyof RecordData]
            : row.details[f.key]
          : f.key === "deposit_percent"
            ? (data.company_settings?.[0]?.details.deposit_percent ?? 40)
            : f.key === "quantity"
              ? 1
              : f.key === "billing_day"
                ? 10
                : "";
        return [
          f.key,
          f.type === "money" && raw !== "" && raw != null
            ? (Number(raw) / 100).toFixed(2).replace(".", ",")
            : String(raw ?? ""),
        ];
      }),
    ),
  );
  const [status, setStatus] = useState(row?.status ?? module.statuses[0]);
  const [items, setItems] = useState<
    { name: string; quantity: string; price: string }[]
  >(() =>
    row
      ? (data.proposal_items ?? [])
          .filter((i) => i.source_id === row.id && !i.deleted_at)
          .sort(
            (a, b) =>
              Number(a.details.position ?? 0) - Number(b.details.position ?? 0),
          )
          .slice(1)
          .map((i) => ({
            name: i.name,
            quantity: String(i.details.quantity ?? 1),
            price: (Number(i.details.unit_cents ?? i.amount_cents) / 100)
              .toFixed(2)
              .replace(".", ","),
          }))
      : [],
  );
  const estimate = useMemo(() => {
    try {
      return splitPayment(
        module.table === "proposals"
          ? toCents(values.amount_cents || "0") * Number(values.quantity || 1) +
              items.reduce(
                (s, i) => s + toCents(i.price || "0") * Number(i.quantity || 1),
                0,
              ) -
              toCents(values.discount_cents || "0")
          : toCents(values.amount_cents || "0"),
        Number(values.deposit_percent || 40),
      );
    } catch {
      return null;
    }
  }, [values, items, module.table]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!membership)
        throw new Error(
          "O Supabase precisa estar configurado e sua sessão autenticada para salvar registros.",
        );
      const payload: Partial<RecordData> = {
        name: values.name.trim(),
        status,
        details: { ...row?.details },
      };
      for (const f of module.fields) {
        let v: string | number | null = values[f.key]?.trim() || null;
        if (f.type === "money") v = toCents(values[f.key] || "0");
        if (f.type === "number" && v !== null) {
          v = Number(v);
          if (
            !Number.isFinite(v) ||
            (v < 0 && f.key !== "days") ||
            v > 1_000_000_000
          )
            throw new Error(`${f.label}: informe um número válido.`);
        }
        if (f.type === "url" && v) {
          const u = new URL(String(v));
          if (!["https:", "http:"].includes(u.protocol))
            throw new Error(`${f.label}: utilize https:// ou http://`);
        }
        if (topLevel.includes(f.key)) Object.assign(payload, { [f.key]: v });
        else payload.details![f.key] = v;
      }
      for (const key of [
        "deposit_percent",
        "progress",
        "probability",
        "score",
      ]) {
        const v = payload.details?.[key];
        if (v != null && (Number(v) < 0 || Number(v) > 100))
          throw new Error("Percentuais devem estar entre 0 e 100.");
      }
      const day = payload.details?.billing_day;
      if (day != null && (Number(day) < 1 || Number(day) > 28))
        throw new Error("Escolha um dia de vencimento entre 1 e 28.");
      if (module.table === "proposals") {
        const q = Number(payload.details?.quantity || 1),
          discount = Number(payload.details?.discount_cents || 0);
        if (!Number.isInteger(q) || q < 1)
          throw new Error("A quantidade deve ser um inteiro positivo.");
        payload.details!.unit_cents = payload.amount_cents ?? 0;
        payload.amount_cents =
          (payload.amount_cents ?? 0) * q +
          items.reduce(
            (sum, item) =>
              sum + toCents(item.price || "0") * Number(item.quantity || 1),
            0,
          ) -
          discount;
        if (payload.amount_cents < 0)
          throw new Error("O desconto excede o total.");
      }
      if (module.table === "proposals") {
        const allItems = [
          {
            name: values.service.trim(),
            quantity: Number(values.quantity || 1),
            unit_cents: toCents(values.amount_cents || "0"),
          },
          ...items.map((i) => ({
            name: i.name.trim(),
            quantity: Number(i.quantity),
            unit_cents: toCents(i.price || "0"),
          })),
        ];
        const { error } = await db().rpc("save_proposal", {
          p_org: membership.organization_id,
          p_id: row?.id ?? null,
          p_record: payload,
          p_items: allItems,
        });
        if (error) throw error;
        await refresh();
      } else await save(module.table, payload, row?.id);
      toast.success(
        row
          ? "Alterações salvas."
          : `${module.singular.charAt(0).toUpperCase() + module.singular.slice(1)} cadastrado com sucesso.`,
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="record-dialog">
        <DialogHeader>
          <DialogTitle>
            {row ? "Editar" : "Novo"} {module.singular}
          </DialogTitle>
          <DialogDescription>{module.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup className="form-grid">
            {module.fields.map((f) => (
              <Field
                key={f.key}
                className={f.type === "textarea" ? "field-full" : ""}
              >
                <FieldLabel htmlFor={f.key}>
                  {f.label}
                  {f.required ? " *" : ""}
                </FieldLabel>
                {f.type === "client" ? (
                  <select
                    id={f.key}
                    value={values[f.key]}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                    required={f.required}
                  >
                    <option value="">Selecionar cliente</option>
                    {(data.clients ?? [])
                      .filter((c) => !c.deleted_at)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                ) : f.type === "select" ? (
                  <select
                    id={f.key}
                    value={values[f.key]}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                  >
                    <option value="">Selecionar</option>
                    {f.options?.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                ) : f.type === "textarea" ? (
                  <Textarea
                    id={f.key}
                    value={values[f.key]}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                    required={f.required}
                    maxLength={20000}
                  />
                ) : (
                  <Input
                    id={f.key}
                    type={f.type === "money" ? "text" : (f.type ?? "text")}
                    inputMode={f.type === "money" ? "decimal" : undefined}
                    min={
                      f.type === "number" && f.key !== "days" ? 0 : undefined
                    }
                    value={values[f.key]}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                    required={f.required}
                    maxLength={f.type === "number" ? undefined : 1000}
                    autoFocus={f.key === "name"}
                    list={
                      module.table === "proposals" && f.key === "service"
                        ? "catalog-services"
                        : undefined
                    }
                  />
                )}{" "}
                {f.hint && <FieldDescription>{f.hint}</FieldDescription>}
              </Field>
            ))}
            <Field>
              <FieldLabel htmlFor="status">Status</FieldLabel>
              <select
                id="status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {module.statuses
                  .filter(
                    (s) =>
                      !module.financial ||
                      !["Pago", "Parcialmente pago"].includes(s) ||
                      s === row?.status,
                  )
                  .map((s) => (
                    <option key={s}>{s}</option>
                  ))}
              </select>
            </Field>
          </FieldGroup>
          {module.table === "proposals" && (
            <>
              <datalist id="catalog-services">
                {data.services
                  ?.filter((s) => !s.deleted_at)
                  .map((s) => (
                    <option key={s.id} value={s.name}>
                      {brl(s.amount_cents)}
                    </option>
                  ))}
              </datalist>
              <div className="proposal-items">
                <h3>Serviços adicionais</h3>
                {items.map((item, i) => (
                  <div className="proposal-item-row" key={i}>
                    <Input
                      aria-label={`Serviço adicional ${i + 1}`}
                      list="catalog-services"
                      placeholder="Serviço"
                      value={item.name}
                      onChange={(e) =>
                        setItems(
                          items.map((v, index) =>
                            index === i ? { ...v, name: e.target.value } : v,
                          ),
                        )
                      }
                      required
                    />
                    <Input
                      aria-label={`Quantidade do serviço adicional ${i + 1}`}
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) =>
                        setItems(
                          items.map((v, index) =>
                            index === i
                              ? { ...v, quantity: e.target.value }
                              : v,
                          ),
                        )
                      }
                      required
                    />
                    <Input
                      aria-label={`Preço do serviço adicional ${i + 1}`}
                      inputMode="decimal"
                      placeholder="0,00"
                      value={item.price}
                      onChange={(e) =>
                        setItems(
                          items.map((v, index) =>
                            index === i ? { ...v, price: e.target.value } : v,
                          ),
                        )
                      }
                      required
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover serviço adicional ${i + 1}`}
                      onClick={() =>
                        setItems(items.filter((_, index) => index !== i))
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setItems([...items, { name: "", quantity: "1", price: "" }])
                  }
                >
                  <Plus />
                  Adicionar serviço
                </Button>
              </div>
            </>
          )}
          {values.deposit_percent !== undefined && estimate && (
            <div className="payment-preview">
              <span>Entrada · {brl(estimate.deposit)}</span>
              <span>Conclusão · {brl(estimate.remaining)}</span>
            </div>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <LoaderCircle className="animate-spin" />}
              {busy ? "Salvando…" : "Salvar registro"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
