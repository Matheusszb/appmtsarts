import { useState } from "react";
import { Link } from "react-router-dom";
import {
  MessageCircle,
  Check,
  History,
  Download,
  Ban,
  Trash2,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { useWorkspace } from "@/hooks/use-workspace";
import { db } from "@/lib/supabase";
import type { RecordData } from "@/lib/types";
import { brl, dateLabel, toCents, today } from "@/lib/utils";
import {
  live,
  remaining,
  chargeStatus,
  billingMessage,
  whatsappUrl,
} from "@/lib/billing";
import {
  Modal,
  Button,
  SaveForm,
  TextField,
  SelectField,
  NotesField,
  FormField,
} from "./ui";
export type ChargeActionKind = "pay" | "whatsapp" | "history" | "edit";
export function BillingStatus({ row }: { row: RecordData }) {
  const status = chargeStatus(row);
  return (
    <span className="b-status" data-status={status}>
      {status}
    </span>
  );
}
export function ChargeTable({
  rows,
  onAction,
}: {
  rows: RecordData[];
  onAction: (kind: ChargeActionKind, row: RecordData) => void;
}) {
  const { data } = useWorkspace();
  const closed = new Set(
    data.one_off_charges
      ?.filter((order) => order.finalized_on)
      .map((order) => order.id),
  );
  return (
    <div className="b-table-wrap">
      <table className="b-table b-table-mobile">
        <thead>
          <tr>
            <th>Cliente / serviço</th>
            <th>Vencimento</th>
            <th>Saldo</th>
            <th>Status</th>
            <th className="text-right">Ações</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <strong>
                  {r.client_id
                    ? data.clients?.find((c) => c.id === r.client_id)?.name ||
                      "Cliente não informado"
                    : r.name}
                </strong>
                {r.client_id && <small>{r.name}</small>}
              </td>
              <td data-label="Vencimento">{dateLabel(r.due_date)}</td>
              <td data-label="Saldo" className="b-money">
                {brl(remaining(r))}
                {r.paid_cents > 0 && (
                  <small>
                    Pago {brl(r.paid_cents)} de {brl(r.amount_cents)}
                  </small>
                )}
              </td>
              <td>
                <BillingStatus row={r} />
              </td>
              <td>
                <div className="b-row-actions">
                  {remaining(r) > 0 && r.status !== "Cancelado" && (
                    <>
                      {r.client_id && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onAction("whatsapp", r)}
                        >
                          <MessageCircle />
                          Cobrar
                        </Button>
                      )}
                      <Button size="sm" onClick={() => onAction("pay", r)}>
                        <Check />
                        Receber
                      </Button>
                    </>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Histórico de ${r.name}`}
                    onClick={() => onAction("history", r)}
                  >
                    <History />
                  </Button>
                  {!closed.has(r.source_id || "") && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Editar cobrança"
                        aria-label={`Editar cobrança ${r.name}`}
                        onClick={() => onAction("edit", r)}
                      >
                        <Pencil />
                      </Button>
                      <DeleteCharge row={r} scope="account" />
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function ChargeAction({
  action,
  onClose,
}: {
  action: { kind: ChargeActionKind; row: RecordData };
  onClose: () => void;
}) {
  const { data } = useWorkspace();
  const row =
    data.accounts_receivable?.find((r) => r.id === action.row.id) || action.row;
  return action.kind === "edit" ? (
    <EditCharge row={row} onClose={onClose} />
  ) : action.kind === "pay" ? (
    <Payment row={row} onClose={onClose} />
  ) : action.kind === "whatsapp" ? (
    <WhatsApp row={row} onClose={onClose} />
  ) : (
    <ChargeHistory row={row} onClose={onClose} />
  );
}
function Payment({ row, onClose }: { row: RecordData; onClose: () => void }) {
  const { membership, refresh } = useWorkspace();
  const [amount, setAmount] = useState(
      (remaining(row) / 100).toFixed(2).replace(".", ","),
    ),
    [date, setDate] = useState(today()),
    [method, setMethod] = useState("Pix"),
    [proof, setProof] = useState<File>(),
    [key] = useState(() => crypto.randomUUID());
  return (
    <Modal
      title="Registrar pagamento"
      description={`${row.name} · saldo ${brl(remaining(row))}`}
      onClose={onClose}
    >
      <SaveForm
        label="Confirmar pagamento"
        onClose={onClose}
        onSave={async () => {
          if (!membership)
            throw new Error("Conecte o Supabase e entre na sua conta.");
          const cents = toCents(amount);
          if (cents <= 0 || cents > remaining(row))
            throw new Error(
              "O pagamento deve ser maior que zero e não ultrapassar o saldo.",
            );
          let path: string | null = null;
          if (proof) {
            if (
              proof.size > 20 * 1024 * 1024 ||
              ![
                "application/pdf",
                "image/png",
                "image/jpeg",
                "image/webp",
              ].includes(proof.type)
            )
              throw new Error("Envie um PDF, PNG, JPEG ou WebP de até 20 MB.");
            path = `${membership.organization_id}/payments/${key}.${proof.type === "application/pdf" ? "pdf" : proof.type.split("/")[1]}`;
            const uploaded = await db()
              .storage.from("mts-private")
              .upload(path, proof, { upsert: false });
            if (
              uploaded.error &&
              String(uploaded.error.statusCode) !== "409" &&
              uploaded.error.message !== "The resource already exists"
            )
              throw uploaded.error;
          }
          const { error } = await db().rpc("record_billing_payment", {
            p_account: row.id,
            p_amount: cents,
            p_method: method,
            p_date: date,
            p_key: key,
            p_proof: path,
          });
          if (error) throw error;
          await refresh();
          toast.success("Pagamento confirmado e recibo gerado.");
        }}
      >
        <TextField
          label="Valor recebido (R$)"
          value={amount}
          onChange={setAmount}
          required
        />
        <TextField
          label="Data do pagamento"
          value={date}
          onChange={setDate}
          type="date"
          max={today()}
          required
        />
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
        <FormField label="Comprovante (opcional)">
          {(id) => (
            <input
              id={id}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => setProof(e.target.files?.[0])}
            />
          )}
        </FormField>
        <p className="b-hint b-span">
          O recibo será gerado com a data e o valor deste pagamento. Pagamentos
          anteriores serão preservados.
        </p>
      </SaveForm>
    </Modal>
  );
}
function WhatsApp({ row, onClose }: { row: RecordData; onClose: () => void }) {
  const { data, membership, refresh } = useWorkspace(),
    client = data.clients?.find((c) => c.id === row.client_id),
    company = live(data.company_settings)[0];
  const [message, setMessage] = useState(() =>
      billingMessage(row, client, company),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function open() {
    setError("");
    if (!membership) {
      setError("Entre na sua conta para registrar a abertura da conversa.");
      return;
    }
    try {
      const url = whatsappUrl(
        client?.phone || String(client?.details.whatsapp || ""),
        message,
      );
      const win = window.open("about:blank", "_blank");
      if (!win)
        throw new Error(
          "Permita a abertura de janelas para acessar o WhatsApp.",
        );
      win.opener = null;
      win.location.replace(url);
      setBusy(true);
      const result = await db().rpc("log_billing_whatsapp", {
        p_account: row.id,
        p_message: message,
      });
      if (result.error)
        throw new Error(
          "WhatsApp aberto, mas o histórico não foi salvo: " +
            result.error.message,
        );
      await refresh();
      toast.success("Conversa aberta. O envio é feito por você no WhatsApp.");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível abrir.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Cobrar pelo WhatsApp"
      description="Revise a mensagem. O envio é concluído no WhatsApp."
      onClose={onClose}
    >
      <div className="b-form b-message">
        <NotesField
          label="Mensagem de cobrança"
          value={message}
          onChange={setMessage}
        />
        <p className="b-secondary-copy">
          {client?.name || "Cliente não informado"} ·{" "}
          {client?.phone || "WhatsApp não cadastrado"}
        </p>
        {error && (
          <p role="alert" className="b-error">
            {error}
          </p>
        )}
        <div className="b-form-footer">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={busy || !message.trim()}
            onClick={() => void open()}
          >
            <MessageCircle />
            {busy ? "Registrando…" : "Abrir WhatsApp"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
function ChargeHistory({
  row,
  onClose,
}: {
  row: RecordData;
  onClose: () => void;
}) {
  const { data, refresh } = useWorkspace();
  const payments = live(data.payments).filter((p) => p.source_id === row.id),
    logs = live(data.lead_activities).filter(
      (p) => p.source_id === row.id && p.details.kind === "whatsapp_open",
    );
  const [editing, setEditing] = useState(false);
  if (editing)
    return <EditCharge row={row} onClose={() => setEditing(false)} />;
  async function proof(path: string) {
    const result = await db()
      .storage.from("mts-private")
      .createSignedUrl(path, 60);
    if (result.error) {
      toast.error(result.error.message);
      return;
    }
    window.open(result.data.signedUrl, "_blank", "noopener,noreferrer");
  }
  return (
    <Modal
      title={row.name}
      description="Pagamentos, comprovantes e aberturas de conversa."
      onClose={onClose}
    >
      <div className="b-summary">
        <p>
          Total<strong>{brl(row.amount_cents)}</strong>
        </p>
        <p>
          Recebido<strong>{brl(row.paid_cents)}</strong>
        </p>
        <p>
          Saldo<strong>{brl(remaining(row))}</strong>
        </p>
      </div>
      <div className="b-inline">
        <BillingStatus row={row} />
        <p>Vencimento: {dateLabel(row.due_date)}</p>
      </div>
      <div className="b-detail-actions">
        <Button asChild variant="outline">
          <Link to={`/documentos?pagamento=${payments[0]?.id || ""}`}>
            Recibos
          </Link>
        </Button>
        <Button variant="outline" onClick={() => setEditing(true)}>
          Editar cobrança
        </Button>
        <DeleteCharge row={row} scope="account" onDeleted={onClose} />
        {!row.paid_cents && row.status !== "Cancelado" && (
          <>
            <Button
              variant="outline"
              onClick={() => {
                if (
                  window.confirm(
                    "Cancelar esta cobrança? O registro será preservado.",
                  )
                )
                  void db()
                    .rpc("cancel_billing_account", { p_id: row.id })
                    .then(async ({ error }) => {
                      if (error) toast.error(error.message);
                      else {
                        await refresh();
                        toast.success("Cobrança cancelada.");
                      }
                    });
              }}
            >
              <Ban />
              Cancelar cobrança
            </Button>
          </>
        )}
      </div>
      <h2>Pagamentos</h2>
      {payments.length ? (
        payments.map((p) => (
          <div className="b-history" key={p.id}>
            <div>
              <strong>{brl(p.amount_cents)}</strong>
              <p>
                {dateLabel(p.due_date)} ·{" "}
                {String(p.details.method || "Não informado")}
              </p>
            </div>
            {p.details.proof_path && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void proof(String(p.details.proof_path))}
              >
                <Download />
                Comprovante
              </Button>
            )}
          </div>
        ))
      ) : (
        <p className="b-secondary-copy">Nenhum pagamento registrado.</p>
      )}
      <h2 className="mt-5">WhatsApp</h2>
      {logs.map((l) => (
        <div className="b-history" key={l.id}>
          <div>
            <strong>Conversa aberta</strong>
            <p>{dateLabel(l.created_at)} · envio não confirmado</p>
            <details>
              <summary className="b-link">Ver mensagem</summary>
              <p className="b-paper-note">
                {String(l.details.message || l.description || "")}
              </p>
            </details>
          </div>
        </div>
      ))}
      {!logs.length && (
        <p className="b-secondary-copy">Nenhuma abertura registrada.</p>
      )}
    </Modal>
  );
}

type Scope = "account" | "monthly" | "oneoff";
export function DeleteCharge({
  row,
  scope,
  onDeleted,
}: {
  row: RecordData;
  scope: Scope;
  onDeleted?: () => void;
}) {
  const { refresh } = useWorkspace();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = {
    account: "Excluir cobrança",
    monthly: "Excluir mensalidade",
    oneoff: "Excluir serviço avulso",
  }[scope];
  const effect = {
    account:
      "Só este lançamento será removido. Os demais vencimentos serão mantidos.",
    monthly:
      "O serviço e todas as cobranças dele serão removidos. Não haverá novos vencimentos.",
    oneoff: "O serviço e todas as suas parcelas serão removidos.",
  }[scope];
  async function remove() {
    setBusy(true);
    setError("");
    try {
      const { error } = await db().rpc("delete_billing_charge", {
        p_org: row.organization_id,
        p_scope: scope,
        p_id: row.id,
      });
      if (error) throw error;
      await refresh();
      setConfirming(false);
      onDeleted?.();
      toast.success("Exclusão concluída.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível excluir.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        title={title}
        aria-label={`${title} ${row.name}`}
        onClick={() => {
          setError("");
          setConfirming(true);
        }}
      >
        <Trash2 />
      </Button>
      {confirming && (
        <Modal
          title={title + "?"}
          description={
            row.name +
            " · " +
            brl(row.amount_cents) +
            (scope === "account" ? " · " + dateLabel(row.due_date) : "")
          }
          onClose={() => {
            if (!busy) setConfirming(false);
          }}
        >
          <p>{effect} Os pagamentos e recibos serão preservados.</p>
          {error && (
            <p role="alert" className="b-error">
              {error}
            </p>
          )}
          <footer className="b-form-footer">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => void remove()}
            >
              {busy ? "Excluindo…" : "Confirmar exclusão"}
            </Button>
          </footer>
        </Modal>
      )}
    </>
  );
}
function EditCharge({
  row,
  onClose,
}: {
  row: RecordData;
  onClose: () => void;
}) {
  const { data, refresh } = useWorkspace();
  const [name, setName] = useState(row.name);
  const [client, setClient] = useState(row.client_id || "");
  const [amount, setAmount] = useState(
    (row.amount_cents / 100).toFixed(2).replace(".", ","),
  );
  const [due, setDue] = useState(row.due_date || "");
  const [notes, setNotes] = useState(row.description || "");
  const grouped =
    live(data.one_off_charges).some((o) => o.id === row.source_id) &&
    live(data.accounts_receivable).some(
      (a) =>
        a.source_id === row.source_id &&
        a.id !== row.id &&
        a.status !== "Cancelado",
    );
  return (
    <Modal
      title="Editar cobrança"
      description="A alteração vale apenas para este lançamento."
      onClose={onClose}
    >
      <SaveForm
        label="Salvar alterações"
        onClose={onClose}
        onSave={async () => {
          const cents = toCents(amount);
          if (!cents || cents < row.paid_cents)
            throw new Error(
              "Informe um valor positivo que cubra o total já recebido.",
            );
          const { error } = await db().rpc("edit_billing_charge", {
            p_org: row.organization_id,
            p_id: row.id,
            p_record: {
              client_id: client || null,
              name,
              amount_cents: cents,
              due_date: due,
              description: notes,
            },
          });
          if (error) throw error;
          await refresh();
        }}
      >
        <SelectField
          label="Cliente"
          value={client}
          onChange={setClient}
          disabled={row.paid_cents > 0 || grouped}
          required={!!row.client_id}
          options={[
            { value: "", label: "Sem cliente" },
            ...(data.clients || [])
              .filter((c) => !c.deleted_at || c.id === client)
              .map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
        <TextField label="Serviço" value={name} onChange={setName} required />
        <TextField
          label="Valor da cobrança (R$)"
          value={amount}
          onChange={setAmount}
          required
        />
        <TextField
          label="Vencimento"
          value={due}
          onChange={setDue}
          type="date"
          required
        />
        {row.paid_cents > 0 ? (
          <p className="b-hint b-span">
            Já recebido: {brl(row.paid_cents)}. O cliente, os pagamentos e os
            recibos serão mantidos.
          </p>
        ) : (
          grouped && (
            <p className="b-hint b-span">
              Para trocar o cliente de todas as parcelas, edite o serviço
              avulso.
            </p>
          )
        )}
        <NotesField value={notes} onChange={setNotes} />
      </SaveForm>
    </Modal>
  );
}
