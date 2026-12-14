import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  Receipt,
  Clock,
  TriangleAlert,
  UserPlus,
  FilePlus,
  Plus,
  Pencil,
  Pause,
  Play,
} from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { db } from "@/lib/supabase";
import type { RecordData } from "@/lib/types";
import { brl, dateLabel, today } from "@/lib/utils";
import { chargeStatus, remaining, live, monthlyProfit } from "@/lib/billing";
import { PageHeading, Button, Empty, Modal } from "./ui";
import {
  ChargeTable,
  ChargeAction,
  DeleteCharge,
  type ChargeActionKind,
} from "./charges";
import { ClientForm, MonthlyForm, OneOffForm } from "./forms";
type Mode = "overview" | "clients" | "monthly" | "oneoff";
const copy = {
  overview: ["Visão geral", "Seu financeiro, sem complicação."],
  clients: ["Clientes", "Um cadastro, todas as cobranças e documentos."],
  monthly: [
    "Cobranças mensais",
    "Consulte os vencimentos e cobre pelo WhatsApp.",
  ],
  oneoff: ["Cobranças avulsas", "Do primeiro vencimento ao saldo quitado."],
};
export default function BillingPages({ mode }: { mode: Mode }) {
  const { data, membership, loading } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const registry =
    mode === "monthly" &&
    (params.get("aba") === "cadastro" || params.get("novo") === "1");
  const [form, setForm] = useState<{
      kind: "clients" | "monthly" | "oneoff";
      row?: RecordData;
    }>(),
    [profile, setProfile] = useState<RecordData>(),
    [action, setAction] = useState<{
      kind: ChargeActionKind;
      row: RecordData;
    }>(),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState(
      mode === "overview" ? "Vencem hoje" : "Todos",
    ),
    [status, setStatus] = useState("Todos"),
    [month, setMonth] = useState(today().slice(0, 7));
  const clients = live(data.clients),
    subs = live(data.subscriptions),
    active = subs.filter((s) => ["Ativa", "Atrasada"].includes(s.status)),
    accounts = live(data.accounts_receivable),
    payments = live(data.payments),
    day = today(),
    oneoffs = live(data.one_off_charges);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (params.get("novo") === "1" && mode !== "overview") {
        setForm({ kind: mode });
        setParams(
          (p) => {
            p.delete("novo");
            if (mode === "monthly") p.set("aba", "cadastro");
            return p;
          },
          { replace: true },
        );
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [params, mode, setParams]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const id = params.get("cobranca"),
        row = live(data.accounts_receivable).find((a) => a.id === id);
      if (row) {
        setAction({ kind: "history", row });
        if (mode === "monthly")
          setMonth(
            String(row.details.competence || row.due_date || today()).slice(
              0,
              7,
            ),
          );
        setParams(
          (p) => {
            p.delete("cobranca");
            return p;
          },
          { replace: true },
        );
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [data, params, setParams, mode]);
  const monthlyIds = new Set(subs.map((s) => s.id));
  const operational = accounts
    .filter((a) => {
      if (mode === "monthly")
        return (
          monthlyIds.has(a.source_id || "") &&
          String(a.details.competence || a.due_date).startsWith(month)
        );
      if (mode === "oneoff") return !monthlyIds.has(a.source_id || "");
      return (
        a.status !== "Cancelado" &&
        remaining(a) > 0 &&
        (!a.source_id ||
          !subs.some(
            (s) =>
              s.id === a.source_id && !["Ativa", "Atrasada"].includes(s.status),
          ))
      );
    })
    .filter((a) => {
      const c = clients.find((c) => c.id === a.client_id);
      return (
        `${a.name} ${c?.name || ""}`
          .toLocaleLowerCase("pt-BR")
          .includes(search.toLocaleLowerCase("pt-BR")) &&
        (status === "Todos" || chargeStatus(a) === status) &&
        (mode !== "overview" ||
          filter === "Todos" ||
          (filter === "Vencem hoje" && a.due_date === day) ||
          (filter === "Próximos" && !!a.due_date && a.due_date > day) ||
          (filter === "Atrasados" && !!a.due_date && a.due_date < day))
      );
    })
    .sort((a, b) => (a.due_date || "9999").localeCompare(b.due_date || "9999"));
  const newButton = (
    <Button
      onClick={() => setForm({ kind: mode === "overview" ? "oneoff" : mode })}
    >
      <Plus />
      {mode === "clients"
        ? "Novo cliente"
        : mode === "monthly"
          ? "Nova mensalidade"
          : "Nova cobrança"}
    </Button>
  );
  const onAction = (kind: ChargeActionKind, row: RecordData) =>
    setAction({ kind, row });
  return (
    <>
      <PageHeading
        title={copy[mode][0]}
        description={
          registry
            ? "Cadastre serviços, custos e vencimentos mensais."
            : copy[mode][1]
        }
      >
        {mode === "overview" && (
          <input
            type="month"
            aria-label="Mês do resumo"
            value={month}
            onChange={(e) => setMonth(e.target.value || today().slice(0, 7))}
          />
        )}
        {mode !== "monthly" && newButton}
      </PageHeading>
      {mode === "monthly" && (
        <div className="b-month-nav">
          <div className="b-tabs" role="group" aria-label="Cobranças mensais">
            <button aria-pressed={!registry} onClick={() => setParams({})}>
              Ver e cobrar
            </button>
            <button
              aria-pressed={registry}
              onClick={() => setParams({ aba: "cadastro" })}
            >
              Cadastrar mensalidades
            </button>
          </div>
          {registry && newButton}
        </div>
      )}
      {mode === "overview" && (
        <>
          <div className="b-metrics">
            {[
              [
                "Receita recorrente",
                active.reduce((s, a) => s + monthlyProfit(a), 0),
                `Lucro de ${active.length} mensalidade${active.length === 1 ? "" : "s"} ativa${active.length === 1 ? "" : "s"}`,
                CalendarDays,
              ],
              [
                "Recebido no mês",
                payments
                  .filter(
                    (p) =>
                      p.details.direction === "income" &&
                      p.due_date?.startsWith(month),
                  )
                  .reduce((s, p) => s + Number(p.amount_cents), 0),
                "Pagamentos confirmados",
                Receipt,
              ],
              [
                "Pendente",
                accounts
                  .filter((a) => a.status !== "Cancelado")
                  .reduce((s, a) => s + remaining(a), 0),
                "Valores a receber",
                Clock,
              ],
              [
                "Em atraso",
                accounts
                  .filter(
                    (a) =>
                      a.status !== "Cancelado" &&
                      a.due_date &&
                      a.due_date < day,
                  )
                  .reduce((s, a) => s + remaining(a), 0),
                "Cobranças vencidas",
                TriangleAlert,
              ],
            ].map(([label, value, hint, Icon]) => {
              const Glyph = Icon as typeof Clock;
              return (
                <div className="b-metric" key={String(label)}>
                  <Glyph />
                  <div>
                    <span>{String(label)}</span>
                    <strong>{membership ? brl(Number(value)) : "R$ —"}</strong>
                    <small>{String(hint)}</small>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="b-quick">
            {[
              ["/cobrancas-mensais?novo=1", "Cobrança mensal", CalendarDays],
              ["/cobrancas-avulsas?novo=1", "Cobrança avulsa", Receipt],
              ["/clientes?novo=1", "Novo cliente", UserPlus],
              ["/documentos?novo=1", "Gerar documento", FilePlus],
            ].map(([url, label, Icon]) => {
              const Glyph = Icon as typeof Clock;
              return (
                <Link to={String(url)} key={String(url)}>
                  <Glyph />
                  {String(label)}
                </Link>
              );
            })}
          </div>
        </>
      )}
      {mode === "clients" ? (
        <section className="b-panel">
          <div className="b-panel-head">
            <h2>Seus clientes</h2>
            <div className="b-toolbar">
              <Input
                aria-label="Buscar cliente"
                placeholder="Buscar nome, WhatsApp ou e-mail…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          {clients.filter((c) =>
            `${c.name} ${c.phone} ${c.email}`
              .toLowerCase()
              .includes(search.toLowerCase()),
          ).length ? (
            <div className="b-table-wrap">
              <table className="b-table b-table-mobile">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>WhatsApp</th>
                    <th>Mensalidades ativas</th>
                    <th>Saldo em aberto</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {clients
                    .filter((c) =>
                      `${c.name} ${c.phone} ${c.email}`
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                    )
                    .map((c) => (
                      <tr key={c.id}>
                        <td>
                          <button
                            className="b-client-button"
                            onClick={() => setProfile(c)}
                          >
                            {c.name}
                          </button>
                          <small>{c.email}</small>
                        </td>
                        <td data-label="WhatsApp" className="b-phone">
                          {c.phone || "—"}
                        </td>
                        <td data-label="Mensalidades">
                          {active.filter((s) => s.client_id === c.id).length}
                        </td>
                        <td data-label="Saldo em aberto" className="b-money">
                          {brl(
                            accounts
                              .filter(
                                (a) =>
                                  a.client_id === c.id &&
                                  a.status !== "Cancelado",
                              )
                              .reduce((s, a) => s + remaining(a), 0),
                          )}
                        </td>
                        <td>
                          <div className="b-row-actions">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setProfile(c)}
                            >
                              Ver perfil
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Editar ${c.name}`}
                              onClick={() =>
                                setForm({ kind: "clients", row: c })
                              }
                            >
                              <Pencil />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title={
                search
                  ? "Nenhum cliente encontrado."
                  : "Seu próximo cliente começa aqui."
              }
              description={
                search
                  ? "Tente outro nome, WhatsApp ou e-mail."
                  : "Cadastre o cliente uma vez e use seus dados nas cobranças e documentos."
              }
              action={
                <Button onClick={() => setForm({ kind: "clients" })}>
                  Cadastrar cliente
                </Button>
              }
            />
          )}
        </section>
      ) : registry ? (
        <MonthlyList
          rows={subs}
          onEdit={(r) => setForm({ kind: "monthly", row: r })}
        />
      ) : (
        <>
          {mode === "oneoff" && oneoffs.length > 0 && (
            <div className="b-panel mb-5">
              <div className="b-panel-head">
                <h2>Serviços avulsos</h2>
              </div>
              <div className="b-table-wrap">
                <table className="b-table b-table-mobile">
                  <thead>
                    <tr>
                      <th>Serviço</th>
                      <th>Condição</th>
                      <th>Total</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {oneoffs
                      .filter((r) =>
                        r.name.toLowerCase().includes(search.toLowerCase()),
                      )
                      .map((r) => (
                        <tr key={r.id}>
                          <td>
                            <strong>{r.name}</strong>
                            <small>
                              {clients.find((c) => c.id === r.client_id)?.name}
                            </small>
                          </td>
                          <td>{String(r.details.condition || "Integral")}</td>
                          <td className="b-money">{brl(r.amount_cents)}</td>
                          <td>
                            <div className="b-row-actions">
                              {r.finalized_on ? (
                                <span className="b-status" data-status="Pago">
                                  Finalizado em {dateLabel(r.finalized_on)}
                                </span>
                              ) : (
                                <>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                      setForm({ kind: "oneoff", row: r })
                                    }
                                  >
                                    Editar parcelas
                                  </Button>
                                  <DeleteCharge row={r} scope="oneoff" />
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <section className="b-panel">
            <div className="b-panel-head">
              <h2>
                {mode === "overview"
                  ? "Recebimentos"
                  : mode === "monthly"
                    ? "Cobranças do mês"
                    : "Parcelas e cobranças"}
              </h2>
              <div
                className={
                  mode === "monthly" ? "b-toolbar b-month-filters" : "b-toolbar"
                }
              >
                {mode === "overview" && (
                  <div className="b-tabs" aria-label="Vencimentos">
                    {["Vencem hoje", "Próximos", "Atrasados", "Todos"].map(
                      (s) => (
                        <button
                          key={s}
                          aria-pressed={filter === s}
                          onClick={() => setFilter(s)}
                        >
                          {s}
                        </button>
                      ),
                    )}
                  </div>
                )}
                {mode === "monthly" && (
                  <input
                    type="month"
                    aria-label="Competência"
                    value={month}
                    onChange={(e) =>
                      setMonth(e.target.value || day.slice(0, 7))
                    }
                  />
                )}
                <Input
                  aria-label="Buscar cliente ou serviço"
                  placeholder="Buscar cliente ou serviço…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  aria-label="Filtrar status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {[
                    "Todos",
                    "A vencer",
                    "Vence hoje",
                    "Atrasado",
                    "Pago",
                    "Parcialmente pago",
                    "Cancelado",
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
            {loading && (
              <p className="b-loading" role="status">
                Atualizando cobranças…
              </p>
            )}
            {operational.length ? (
              <ChargeTable rows={operational} onAction={onAction} />
            ) : (
              <>
                <div className="b-empty-columns" aria-hidden="true">
                  <span>Cliente / serviço</span>
                  <span>Vencimento</span>
                  <span>Valor</span>
                  <span>Status</span>
                  <span>Ações</span>
                </div>
                <Empty
                  title={
                    search || status !== "Todos"
                      ? "Nenhum resultado neste filtro."
                      : mode === "overview"
                        ? "Seus recebimentos, organizados."
                        : "Nenhuma cobrança nesta seleção."
                  }
                  description={
                    mode === "overview"
                      ? "Cadastre uma cobrança para acompanhar os próximos vencimentos."
                      : "Use outro período ou cadastre uma nova cobrança."
                  }
                  action={
                    mode === "monthly" ? (
                      <Button
                        variant="outline"
                        onClick={() => setParams({ aba: "cadastro" })}
                      >
                        Ir para cadastros
                      </Button>
                    ) : (
                      <Button onClick={() => setForm({ kind: "oneoff" })}>
                        Cadastrar cobrança
                      </Button>
                    )
                  }
                />
              </>
            )}
          </section>
        </>
      )}
      {form &&
        (form.kind === "clients" ? (
          <ClientForm row={form.row} onClose={() => setForm(undefined)} />
        ) : form.kind === "monthly" ? (
          <MonthlyForm row={form.row} onClose={() => setForm(undefined)} />
        ) : (
          <OneOffForm row={form.row} onClose={() => setForm(undefined)} />
        ))}
      {profile && (
        <ClientProfile
          row={profile}
          onClose={() => setProfile(undefined)}
          onAction={onAction}
        />
      )}{" "}
      {action && (
        <ChargeAction action={action} onClose={() => setAction(undefined)} />
      )}
    </>
  );
}
function MonthlyList({
  rows,
  onEdit,
}: {
  rows: RecordData[];
  onEdit: (r: RecordData) => void;
}) {
  const { data, membership, refresh } = useWorkspace();
  const [status, setStatus] = useState("Todas");
  const [search, setSearch] = useState("");
  const filtered = rows.filter(
    (r) =>
      (status === "Todas" || r.status === status) &&
      `${r.name} ${data.clients?.find((c) => c.id === r.client_id)?.name || ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  async function pause(r: RecordData) {
    if (!membership) return;
    const target = r.status === "Pausada" ? "Ativa" : "Pausada";
    if (
      !window.confirm(
        `${target === "Pausada" ? "Pausar" : "Reativar"} ${r.name}? O histórico será preservado.`,
      )
    )
      return;
    const result = await db().rpc("save_monthly_charge", {
      p_org: membership.organization_id,
      p_id: r.id,
      p_record: { ...r, status: target },
    });
    if (result.error) toast.error(result.error.message);
    else {
      await refresh();
      toast.success(
        target === "Pausada"
          ? "Mensalidade pausada."
          : "Mensalidade reativada.",
      );
    }
  }
  return (
    <section className="b-panel mb-5">
      <div className="b-panel-head">
        <h2>Serviços mensais</h2>
        <div className="b-toolbar">
          <Input
            aria-label="Buscar mensalidade"
            placeholder="Buscar cliente ou serviço…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Status da mensalidade"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {[
              "Todas",
              "Ativa",
              "Pausada",
              "Cancelada",
              "Atrasada",
              "Suspensa",
              "Encerrada",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>
      {filtered.length ? (
        <div className="b-table-wrap">
          <table className="b-table b-table-mobile">
            <thead>
              <tr>
                <th>Cliente / serviço</th>
                <th>Valor mensal</th>
                <th>Dia fixo</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>
                      {data.clients?.find((c) => c.id === r.client_id)?.name ||
                        "Cliente não informado"}
                    </strong>
                    <small>
                      {r.name} · {r.category}
                    </small>
                  </td>
                  <td className="b-money" data-label="Valor mensal">
                    {brl(r.amount_cents)}
                    <small>
                      Custo {brl(Number(r.details.cost_cents || 0))}
                    </small>
                    <small>Lucro {brl(monthlyProfit(r))}</small>
                  </td>
                  <td data-label="Vencimento">
                    Dia{" "}
                    {String(
                      r.details.billing_day || r.due_date?.slice(-2) || "—",
                    )}
                  </td>
                  <td>
                    <span className="b-status">{r.status}</span>
                  </td>
                  <td>
                    <div className="b-row-actions">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onEdit(r)}
                      >
                        <Pencil />
                        Editar
                      </Button>
                      {r.status !== "Cancelada" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void pause(r)}
                        >
                          {r.status === "Pausada" ? <Play /> : <Pause />}
                          {r.status === "Pausada" ? "Reativar" : "Pausar"}
                        </Button>
                      )}
                      <DeleteCharge row={r} scope="monthly" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="b-loading">Nenhuma mensalidade nesta seleção.</p>
      )}
    </section>
  );
}
function ClientProfile({
  row: initialRow,
  onClose,
  onAction,
}: {
  row: RecordData;
  onClose: () => void;
  onAction: (kind: ChargeActionKind, r: RecordData) => void;
}) {
  const { data, archive } = useWorkspace();
  const row = data.clients?.find((c) => c.id === initialRow.id) || initialRow;
  const [tab, setTab] = useState("Mensalidades"),
    [form, setForm] = useState<"monthly" | "oneoff" | "edit">();
  const monthly = live(data.subscriptions).filter(
      (r) => r.client_id === row.id,
    ),
    ids = new Set(live(data.subscriptions).map((r) => r.id));
  const accounts = live(data.accounts_receivable).filter(
    (r) => r.client_id === row.id,
  );
  const docs = live(data.billing_documents).filter(
      (r) => r.client_id === row.id,
    ),
    payments = live(data.payments).filter((r) => r.client_id === row.id);
  return (
    <Modal
      title={row.name}
      description={
        [row.phone, row.email].filter(Boolean).join(" · ") ||
        "Perfil do cliente"
      }
      onClose={onClose}
      wide
    >
      <div className="b-detail-actions">
        <Button variant="outline" onClick={() => setForm("edit")}>
          Editar cliente
        </Button>
        <Button onClick={() => setForm("monthly")}>Nova mensalidade</Button>
        <Button variant="outline" onClick={() => setForm("oneoff")}>
          Cobrança avulsa
        </Button>
      </div>
      {(row.details.address || row.details.document || row.description) && (
        <p className="b-secondary-copy">
          {[row.details.document, row.details.address, row.description]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <div className="b-tabs">
        {["Mensalidades", "Avulsas", "Documentos", "Pagamentos"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Mensalidades" && (
        <>
          {monthly.map((r) => (
            <div className="b-history" key={r.id}>
              <div>
                <strong>{r.name}</strong>
                <p>
                  {brl(r.amount_cents)} / mês · {r.status}
                </p>
              </div>
            </div>
          ))}
          {accounts.some((a) => ids.has(a.source_id || "")) ? (
            <ChargeTable
              rows={accounts.filter((a) => ids.has(a.source_id || ""))}
              onAction={onAction}
            />
          ) : (
            <p className="b-secondary-copy">Nenhuma mensalidade cadastrada.</p>
          )}
        </>
      )}
      {tab === "Avulsas" &&
        (accounts.some((a) => !ids.has(a.source_id || "")) ? (
          <ChargeTable
            rows={accounts.filter((a) => !ids.has(a.source_id || ""))}
            onAction={onAction}
          />
        ) : (
          <p className="b-secondary-copy">Nenhuma cobrança avulsa.</p>
        ))}
      {tab === "Documentos" && (
        <>
          {docs.map((d) => (
            <div className="b-history" key={d.id}>
              <Link className="b-link" to={`/documentos?documento=${d.id}`}>
                {d.name}
              </Link>
              <span>{String(d.details.number || "")}</span>
            </div>
          ))}
          {!docs.length && (
            <p className="b-secondary-copy">Nenhum documento emitido.</p>
          )}
        </>
      )}
      {tab === "Pagamentos" && (
        <>
          {payments.map((p) => (
            <div className="b-history" key={p.id}>
              <div>
                <strong>{p.name}</strong>
                <p>
                  {dateLabel(p.due_date)} · {String(p.details.method || "")}
                </p>
              </div>
              <strong>{brl(p.amount_cents)}</strong>
            </div>
          ))}
          {!payments.length && (
            <p className="b-secondary-copy">Nenhum pagamento registrado.</p>
          )}
        </>
      )}
      <div className="b-form-footer">
        <Button
          variant="outline"
          onClick={() => {
            if (
              window.confirm(
                "Arquivar este cliente? Cobranças e documentos serão preservados.",
              )
            )
              void archive("clients", row)
                .then(onClose)
                .catch((e) => toast.error(e.message));
          }}
        >
          Arquivar cliente
        </Button>
        <Button onClick={onClose}>Fechar</Button>
      </div>
      {form === "edit" && (
        <ClientForm row={row} onClose={() => setForm(undefined)} />
      )}{" "}
      {form === "monthly" && (
        <MonthlyForm clientId={row.id} onClose={() => setForm(undefined)} />
      )}{" "}
      {form === "oneoff" && (
        <OneOffForm clientId={row.id} onClose={() => setForm(undefined)} />
      )}
    </Modal>
  );
}
