import { useState } from "react";
import { useWorkspace } from "@/hooks/use-workspace";
import { live } from "@/lib/billing";
import { depositCents, paymentPercent, type Order } from "@/lib/finance";
import { brl, toCents, today } from "@/lib/utils";
import { db } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { ClientForm } from "./forms";
import { FormField, Modal, SaveForm, SelectField, TextField } from "./ui";

export type FinanceAction =
  { kind: "ad" | "create" } | { kind: "receive" | "finish"; order: Order };

const titles = {
  ad: "Lançar anúncio",
  create: "Novo pedido",
  receive: "Registrar pagamento",
  finish: "Finalizar pedido",
};

function Money({
  label,
  value,
  change,
  optional = false,
}: {
  label: string;
  value: string;
  change: (s: string) => void;
  optional?: boolean;
}) {
  return (
    <FormField label={label}>
      {(id) => (
        <Input
          id={id}
          inputMode="decimal"
          placeholder="0,00"
          required={!optional}
          value={value}
          onChange={(e) => change(e.target.value)}
        />
      )}
    </FormField>
  );
}

export function FinanceForm({
  action,
  onClose,
  onSaved,
}: {
  action: FinanceAction;
  onClose: () => void;
  onSaved: (date: string) => void;
}) {
  const { membership, data, refresh } = useWorkspace();
  const { kind } = action;
  const order = "order" in action ? action.order : undefined;
  const ad = kind === "ad",
    create = kind === "create",
    finish = kind === "finish";
  const [request] = useState(() => crypto.randomUUID());
  const [client, setClient] = useState(""),
    [adding, setAdding] = useState(false);
  const [name, setName] = useState(""),
    [total, setTotal] = useState("");
  const [unit, setUnit] = useState("R$"),
    [value, setValue] = useState(
      order?.balance ? (order.balance / 100).toFixed(2).replace(".", ",") : "",
    );
  const [date, setDate] = useState(today),
    [due, setDue] = useState(today);
  const [method, setMethod] = useState("Pix");
  const clients = live(data.clients);
  const settled = finish && order?.balance === 0;
  function amounts() {
    const price = create ? toCents(total) : (order?.service.amount_cents ?? 0);
    const amount = ad
      ? toCents(value)
      : depositCents(value, order?.balance ?? price, unit);
    return { price, amount, paid: (order?.paid ?? 0) + amount };
  }
  let preview;
  try {
    preview = amounts();
  } catch {
    /* SaveForm displays validation on submit. */
  }
  const description = order
    ? order.service.name + " · " + order.client
    : ad
      ? "Registre cada valor colocado em anúncios na data do gasto."
      : "O pedido também vai para Cobranças avulsas.";
  return (
    <Modal title={titles[kind]} description={description} onClose={onClose}>
      <SaveForm
        className={create ? "finance-create" : ""}
        label={
          finish
            ? "Finalizar pedido"
            : ad
              ? "Salvar anúncio"
              : create
                ? "Salvar pedido"
                : "Confirmar pagamento"
        }
        onClose={onClose}
        onSave={async () => {
          if (!membership)
            throw new Error("Conecte o Supabase e entre na sua conta.");
          if (!order && !name.trim())
            throw new Error(
              ad ? "Informe a plataforma." : "Informe o serviço.",
            );
          const { price, amount } = amounts();
          if (create && price <= 0)
            throw new Error("Informe um valor positivo para o serviço.");
          if (amount === 0 && !settled && !create)
            throw new Error("Informe um valor de pelo menos R$ 0,01.");
          if (finish && amount !== order?.balance)
            throw new Error(
              "Para finalizar, confirme todo o saldo. Para um pagamento parcial, use Receber.",
            );
          const { error } = await db().rpc("finance_entry", {
            p_org: membership.organization_id,
            p_request: request,
            p_action: kind,
            p_record: {
              amount_cents: amount,
              method,
              date,
              ...(order
                ? { order_id: order.service.id, expected_paid: order.paid }
                : { name: name.trim() }),
              ...(create
                ? { total_cents: price, client_id: client, due_date: due }
                : {}),
            },
          });
          if (error)
            throw new Error(
              error.code === "PGRST202"
                ? "Aplique a atualização do Financeiro no Supabase."
                : error.message,
            );
          await refresh();
          onSaved(date);
        }}
      >
        {create && (
          <>
            <SelectField
              label="Cliente"
              required
              value={client}
              onChange={(v) => (v === "add" ? setAdding(true) : setClient(v))}
              options={[
                { value: "", label: "Selecione um cliente" },
                { value: "add", label: "+ Novo cliente" },
                ...clients.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
            <TextField
              label="Serviço"
              value={name}
              onChange={setName}
              required
            />
            <Money label="Valor total (R$)" value={total} change={setTotal} />
            <TextField
              type="date"
              label="Vencimento do saldo"
              value={due}
              onChange={setDue}
              required
            />
            <SelectField
              label="Tipo de entrada"
              value={unit}
              onChange={(v) => {
                setUnit(v);
                setValue("");
              }}
              options={[
                { label: "Reais (R$)", value: "R$" },
                { label: "Percentual (%)", value: "%" },
              ]}
            />
            <Money
              label={"Entrada (" + unit + ") · opcional"}
              value={value}
              change={setValue}
              optional
            />
          </>
        )}
        {ad && (
          <>
            <FormField label="Plataforma ou campanha">
              {(id) => (
                <Input
                  id={id}
                  placeholder="Ex. Meta Ads"
                  value={name}
                  maxLength={250}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              )}
            </FormField>
            <Money
              label="Valor do anúncio (R$)"
              value={value}
              change={setValue}
            />
          </>
        )}
        {order && (
          <div className="b-span b-profit">
            <span>
              Total <strong>{brl(order.service.amount_cents)}</strong>
            </span>
            <span>
              Pago <strong>{brl(order.paid)}</strong>
            </span>
            <span>
              Saldo <strong>{brl(order.balance)}</strong>
            </span>
          </div>
        )}
        {order && !settled && (
          <div className="b-span">
            <Money
              label={finish ? "Restante recebido (R$)" : "Valor recebido (R$)"}
              value={value}
              change={setValue}
            />
          </div>
        )}
        {(!create || !!value.trim()) && (
          <>
            <TextField
              type="date"
              label={
                ad
                  ? "Data do gasto"
                  : finish
                    ? settled
                      ? "Data da finalização"
                      : "Data do pagamento e da finalização"
                    : "Data do pagamento"
              }
              value={date}
              max={today()}
              onChange={setDate}
              required
            />
            {!settled && (
              <SelectField
                label="Forma de pagamento"
                value={method}
                onChange={setMethod}
                options={[
                  "Pix",
                  "Dinheiro",
                  "Transferência",
                  "Cartão",
                  "Boleto",
                  "Outro",
                ]}
              />
            )}
          </>
        )}
        {!ad && !finish && preview && preview.price > 0 && (
          <div role="status" className="b-span b-profit finance-preview">
            <strong>
              {paymentPercent(preview.paid, preview.price)} pago ·{" "}
              {brl(preview.paid)}
            </strong>
            <span>Falta receber {brl(preview.price - preview.paid)}</span>
          </div>
        )}
        {finish && (
          <p className="b-span b-secondary-copy">
            {settled
              ? "Já está tudo pago. Nenhum novo pagamento será lançado."
              : "Confirme apenas se já recebeu o saldo."}{" "}
            O pedido entrará no resultado pelo valor total e ficará bloqueado
            para edição.
          </p>
        )}
      </SaveForm>
      {adding && (
        <ClientForm onClose={() => setAdding(false)} onCreated={setClient} />
      )}
    </Modal>
  );
}
