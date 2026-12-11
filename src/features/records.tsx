import { CalendarView } from "@/components/calendar-view";
import { ProjectChecklist } from "@/components/project-checklist";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  Search,
  Download,
  LayoutList,
  Columns3,
  Pencil,
  Trash2,
  Copy,
  ArrowRight,
  Check,
  LoaderCircle,
  MessageCircle,
  FileText,
  RotateCcw,
  CalendarDays,
  Clock3,
  Play,
  Square,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { useWorkspace } from "@/hooks/use-workspace";
import { RecordForm } from "@/components/record-form";
import { EmptyState, Loading, Status } from "@/components/shared";
import { columnLabels, moduleByKey } from "@/lib/modules";
import { brl, csv, dateLabel, download, toCents, today } from "@/lib/utils";
import { chargeMessage, printDocument, whatsapp } from "@/lib/documents";
import { db, configured } from "@/lib/supabase";
import type { ModuleDef, RecordData } from "@/lib/types";

export function Records({ module }: { module: ModuleDef }) {
  const { data, save, archive, loading, error, refresh, membership, canWrite } =
      useWorkspace(),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [form, setForm] = useState<RecordData | null | false>(false),
    [selectedDetail, setDetail] = useState<RecordData>(),
    [confirmation, setConfirmation] = useState<RecordData>(),
    [payment, setPayment] = useState<RecordData>(),
    [busy, setBusy] = useState(false),
    [view, setView] = useState("list"),
    [trash, setTrash] = useState(false),
    [split, setSplit] = useState<RecordData>(),
    [count, setCount] = useState(3),
    [searchParams] = useSearchParams();
  const detail = selectedDetail
    ? (data[module.table]?.find((r) => r.id === selectedDetail.id) ??
      selectedDetail)
    : undefined;
  const rows = (data[module.table] ?? []).filter((r) =>
      trash ? !!r.deleted_at : !r.deleted_at,
    ),
    matches = rows.filter(
      (r) =>
        r.name
          .toLocaleLowerCase("pt-BR")
          .includes(
            (query || searchParams.get("q") || "").toLocaleLowerCase("pt-BR"),
          ) &&
        (status === "all" || r.status === status),
    );
  const writable = membership ? canWrite(module.table) : !configured,
    board = ["projects", "leads", "tasks"].includes(module.table);
  const clients = data.clients ?? [],
    company = data.company_settings?.[0];
  async function changeStatus(row: RecordData, value: string) {
    try {
      await save(module.table, { status: value }, row.id);
      toast.success("Etapa atualizada.");
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Não foi possível atualizar.",
      );
    }
  }
  async function convert(row: RecordData) {
    setBusy(true);
    try {
      const { error } = await db().rpc("convert_proposal", { p_id: row.id });
      if (error) throw error;
      await refresh();
      toast.success(
        "Projeto, cobranças e mensalidade aplicável gerados sem duplicidade.",
      );
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Não foi possível converter.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function generate() {
    if (!membership) {
      toast.error("Entre na conta para gerar cobranças.");
      return;
    }
    setBusy(true);
    try {
      const { data: count, error } = await db().rpc("generate_invoices", {
        p_org: membership.organization_id,
        p_month: `${today().slice(0, 7)}-01`,
      });
      if (error) throw error;
      await refresh();
      toast.success(
        `${count} cobrança(s) gerada(s). Competências existentes foram preservadas.`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar.");
    } finally {
      setBusy(false);
    }
  }
  function exportRows() {
    if (!membership) {
      toast.error("Conecte o banco para exportar seus registros.");
      return;
    }
    download(
      `mts-${module.key}-${today()}.csv`,
      csv(
        matches.map((r) => ({
          nome: r.name,
          cliente: clients.find((c) => c.id === r.client_id)?.name ?? "",
          valor: brl(r.amount_cents),
          status: r.status,
          prazo: r.due_date ?? "",
          ...r.details,
        })),
      ),
      "text/csv;charset=utf-8",
    );
    toast.success("CSV exportado.");
  }
  function cell(row: RecordData, key: string) {
    if (key === "status") return <Status row={row} />;
    if (key === "client_id")
      return clients.find((c) => c.id === row.client_id)?.name ?? "—";
    if (key.endsWith("_cents"))
      return brl(Number(row[key as keyof RecordData] ?? row.details[key] ?? 0));
    if (key === "due_date" || key === "created_at") return dateLabel(row[key]);
    return String(row[key as keyof RecordData] ?? row.details[key] ?? "—");
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{module.title}</h1>
          <p>{module.description}</p>
        </div>
        <div className="heading-actions">
          <Button variant="outline" onClick={exportRows}>
            <Download />
            Exportar
          </Button>
          {module.table === "services" && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                if (!membership) {
                  toast.error("Conecte o Supabase para adicionar o catálogo.");
                  return;
                }
                setBusy(true);
                try {
                  const { data: n, error } = await db().rpc("install_catalog", {
                    p_org: membership.organization_id,
                  });
                  if (error) throw error;
                  await refresh();
                  toast.success(
                    `${n} serviços adicionados. Defina os preços no catálogo.`,
                  );
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Adicionar catálogo MTS
            </Button>
          )}
          {module.table === "subscriptions" && (
            <Button variant="outline" disabled={busy} onClick={generate}>
              <RepeatIcon />
              Gerar cobranças do mês
            </Button>
          )}
          {module.table === "payments" ? (
            <Button asChild>
              <a href="/receber">
                <Plus />
                Registrar pagamento
              </a>
            </Button>
          ) : (
            writable && (
              <Button onClick={() => setForm(null)}>
                <Plus />
                Novo {module.singular}
              </Button>
            )
          )}
        </div>
      </div>
      {module.table === "ad_campaigns" && (
        <p className="inline-note">
          O valor da gestão é separado do investimento em mídia. Métricas são
          informadas manualmente.
        </p>
      )}
      <div className="records-toolbar">
        <div className="filter-search">
          <Search />
          <Input
            aria-label={`Buscar ${module.title.toLowerCase()}`}
            placeholder={`Buscar ${module.title.toLowerCase()}...`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="Filtrar por status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="all">Todos os status</option>
          {module.statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="record-count">
          {matches.length} registro{matches.length !== 1 ? "s" : ""}
        </span>
        <div className="view-controls">
          {(board || module.table === "appointments") && (
            <Button
              aria-label="Visualização calendário"
              variant={view === "calendar" ? "secondary" : "ghost"}
              size="icon"
              onClick={() => setView("calendar")}
            >
              <CalendarDays />
            </Button>
          )}
          {(board || module.table === "appointments") && (
            <>
              <Button
                aria-label="Visualização em lista"
                variant={view === "list" ? "secondary" : "ghost"}
                size="icon"
                onClick={() => setView("list")}
              >
                <LayoutList />
              </Button>
              {board && (
                <Button
                  aria-label="Visualização Kanban"
                  variant={view === "board" ? "secondary" : "ghost"}
                  size="icon"
                  onClick={() => setView("board")}
                >
                  <Columns3 />
                </Button>
              )}
            </>
          )}
          <Button
            variant={trash ? "secondary" : "ghost"}
            size="icon"
            aria-label={trash ? "Sair da lixeira" : "Abrir lixeira"}
            onClick={() => setTrash(!trash)}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
          <Button onClick={() => void refresh()}>Tentar novamente</Button>
        </p>
      )}
      {loading ? (
        <Loading />
      ) : view === "calendar" ? (
        <CalendarView rows={matches} onOpen={setDetail} />
      ) : view === "board" && board && !trash ? (
        <div className="kanban">
          {module.statuses.map((s) => (
            <section
              className="kanban-column"
              key={s}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const row = rows.find(
                  (r) => r.id === e.dataTransfer.getData("text/plain"),
                );
                if (row) void changeStatus(row, s);
              }}
            >
              <h2>
                <span className="status-dot" />
                {s}
                <small>{matches.filter((r) => r.status === s).length}</small>
              </h2>
              {matches
                .filter((r) => r.status === s)
                .map((r) => (
                  <article
                    key={r.id}
                    className="kanban-card"
                    draggable={writable}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/plain", r.id)
                    }
                  >
                    <button onClick={() => setDetail(r)}>
                      <strong>{r.name}</strong>
                      <p>
                        {clients.find((c) => c.id === r.client_id)?.name ??
                          "Sem cliente vinculado"}
                      </p>
                      <span>{brl(r.amount_cents)}</span>
                    </button>
                    <div>
                      <CalendarDays />
                      {dateLabel(r.due_date)}
                    </div>
                    <select
                      aria-label={`Etapa de ${r.name}`}
                      disabled={!writable}
                      value={r.status}
                      onChange={(e) => void changeStatus(r, e.target.value)}
                    >
                      {module.statuses.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </article>
                ))}
            </section>
          ))}
        </div>
      ) : (
        <section className="panel records-panel">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {module.columns.map((c) => (
                    <th key={c}>{columnLabels[c] ?? c}</th>
                  ))}
                  <th>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {matches.map((r) => (
                  <tr key={r.id}>
                    {module.columns.map((c, i) => (
                      <td key={c}>
                        {i === 0 ? (
                          <button
                            className="row-title"
                            onClick={() => setDetail(r)}
                          >
                            {cell(r, c)}
                          </button>
                        ) : (
                          cell(r, c)
                        )}
                      </td>
                    ))}
                    <td>
                      <div className="row-actions">
                        {trash ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Restaurar ${r.name}`}
                            onClick={() =>
                              void archive(module.table, r, true).catch((e) =>
                                toast.error(e.message),
                              )
                            }
                          >
                            <RotateCcw />
                          </Button>
                        ) : (
                          <>
                            {module.financial &&
                              [
                                "accounts_receivable",
                                "accounts_payable",
                              ].includes(module.table) &&
                              r.amount_cents > r.paid_cents &&
                              r.status !== "Cancelado" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setPayment(r)}
                                >
                                  Baixar
                                </Button>
                              )}
                            {module.table === "proposals" &&
                              r.status === "Aprovado" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => void convert(r)}
                                >
                                  Gerar projeto
                                </Button>
                              )}
                            {writable && module.table !== "payments" && (
                              <>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Editar ${r.name}`}
                                  onClick={() => setForm(r)}
                                >
                                  <Pencil />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Excluir ${r.name}`}
                                  onClick={() => setConfirmation(r)}
                                >
                                  <Trash2 />
                                </Button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!matches.length && (
            <EmptyState
              title={
                trash
                  ? "Nenhum registro na lixeira"
                  : query || status !== "all"
                    ? "Nenhum resultado encontrado"
                    : `Um novo capítulo para ${module.title.toLowerCase()}.`
              }
              description={
                trash
                  ? "Registros excluídos podem ser restaurados por aqui."
                  : query || status !== "all"
                    ? "Ajuste a busca ou os filtros para encontrar seus registros."
                    : module.empty
              }
              action={
                !trash && writable && module.table !== "payments"
                  ? `Cadastrar ${module.singular}`
                  : undefined
              }
              onAction={() => setForm(null)}
            />
          )}
          <div className="table-footer">
            <span>
              {matches.length} registro(s) · até 1.000 registros por área
            </span>
            <span>
              {configured
                ? "Dados protegidos por organização"
                : "Aguardando Supabase"}
            </span>
          </div>
        </section>
      )}
      {form !== false && (
        <RecordForm
          key={form?.id ?? "new"}
          module={module}
          row={form ?? undefined}
          onClose={() => setForm(false)}
        />
      )}
      {confirmation && (
        <Dialog open onOpenChange={(v) => !v && setConfirmation(undefined)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Mover para a lixeira?</DialogTitle>
              <DialogDescription>
                “{confirmation.name}” sairá dos registros ativos. Você poderá
                restaurar pela lixeira. Contas com pagamentos são preservadas.
              </DialogDescription>
            </DialogHeader>
            <div className="dialog-actions">
              <Button
                variant="outline"
                onClick={() => setConfirmation(undefined)}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await archive(module.table, confirmation);
                    setConfirmation(undefined);
                  } catch (e) {
                    toast.error(
                      e instanceof Error
                        ? e.message
                        : "Não foi possível excluir.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Mover para lixeira
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {split && (
        <Dialog open onOpenChange={(v) => !v && setSplit(undefined)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Parcelar cobrança</DialogTitle>
              <DialogDescription>
                {split.name} · {brl(split.amount_cents)}. A cobrança original
                será cancelada e substituída por parcelas mensais. Nenhum valor
                entra no caixa até a baixa.
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="installments">
                Quantidade de parcelas
              </FieldLabel>
              <Input
                id="installments"
                type="number"
                min={2}
                max={36}
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
              />
            </Field>
            <div className="dialog-actions">
              <Button variant="outline" onClick={() => setSplit(undefined)}>
                Cancelar
              </Button>
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const { error } = await db().rpc("split_account", {
                      p_id: split.id,
                      p_count: count,
                    });
                    if (error) throw error;
                    await refresh();
                    setSplit(undefined);
                    toast.success("Parcelamento criado.");
                  } catch (e) {
                    toast.error((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Confirmar parcelamento
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {payment && (
        <PaymentDialog
          row={payment}
          direction={
            module.table === "accounts_receivable" ? "income" : "expense"
          }
          onClose={() => setPayment(undefined)}
        />
      )}
      {detail && (
        <Dialog open onOpenChange={(v) => !v && setDetail(undefined)}>
          <DialogContent className="detail-dialog">
            <DialogHeader>
              <DialogTitle>{detail.name}</DialogTitle>
              <DialogDescription>
                {module.singular} · {dateLabel(detail.created_at)}
              </DialogDescription>
            </DialogHeader>
            <Status row={detail} />
            <dl className="record-details">
              {module.fields
                .filter((f) => f.key !== "name")
                .map((f) => (
                  <div key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>{cell(detail, f.key)}</dd>
                  </div>
                ))}
            </dl>
            {module.table === "clients" && (
              <div className="client-summary">
                <strong>Histórico do relacionamento</strong>
                {[
                  "projects",
                  "subscriptions",
                  "accounts_receivable",
                  "payments",
                  "contracts",
                  "files",
                ].map((t) => (
                  <p key={t}>
                    {moduleByKey(
                      t === "projects"
                        ? "projetos"
                        : t === "subscriptions"
                          ? "mensalidades"
                          : t === "accounts_receivable"
                            ? "receber"
                            : t === "payments"
                              ? "pagamentos"
                              : t === "contracts"
                                ? "contratos"
                                : "arquivos",
                    )?.title ?? "Arquivos"}
                    :{" "}
                    {
                      (data[t] ?? []).filter(
                        (r) => r.client_id === detail.id && !r.deleted_at,
                      ).length
                    }
                  </p>
                ))}
                <p>
                  Total recebido:{" "}
                  {brl(
                    (data.payments ?? [])
                      .filter(
                        (r) =>
                          r.client_id === detail.id &&
                          r.details.direction === "income",
                      )
                      .reduce((s, r) => s + r.amount_cents, 0),
                  )}
                </p>
              </div>
            )}
            {module.table === "projects" && <ProjectTimer row={detail} />}
            {module.table === "projects" && (
              <ProjectChecklist project={detail} />
            )}
            <div className="detail-actions">
              {module.table === "proposals" && (
                <>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const { data, error } = await db().functions.invoke(
                          "proposal-share",
                          {
                            body: {
                              action: "create",
                              organization_id: membership?.organization_id,
                              proposal_id: detail.id,
                            },
                          },
                        );
                        if (error || data?.error)
                          throw new Error(
                            data?.error ??
                              "Publique a Edge Function proposal-share para gerar links.",
                          );
                        await navigator.clipboard.writeText(
                          `${location.origin}/proposta/${data.token}`,
                        );
                        toast.success("Link copiado. Válido por 7 dias.");
                      } catch (e) {
                        toast.error((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Copy />
                    Gerar link público
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={async () => {
                      try {
                        const { data, error } = await db().functions.invoke(
                          "proposal-share",
                          {
                            body: {
                              action: "revoke",
                              organization_id: membership?.organization_id,
                              proposal_id: detail.id,
                            },
                          },
                        );
                        if (error || data?.error)
                          throw new Error(
                            data?.error ?? "Não foi possível revogar.",
                          );
                        toast.success("Links desta proposta revogados.");
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  >
                    Revogar links
                  </Button>
                </>
              )}
              {module.table === "accounts_receivable" &&
                detail.paid_cents === 0 &&
                detail.status !== "Cancelado" && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSplit(detail);
                      setDetail(undefined);
                    }}
                  >
                    Parcelar cobrança
                  </Button>
                )}
              {writable && module.table !== "payments" && (
                <Button
                  onClick={() => {
                    setForm(detail);
                    setDetail(undefined);
                  }}
                >
                  <Pencil />
                  Editar
                </Button>
              )}
              {["proposals", "contracts", "payments"].includes(
                module.table,
              ) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    try {
                      printDocument(
                        detail,
                        clients.find((c) => c.id === detail.client_id),
                        company,
                        (data.proposal_items ?? []).filter(
                          (i) => i.source_id === detail.id && !i.deleted_at,
                        ),
                      );
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                >
                  <FileText />
                  Imprimir / PDF
                </Button>
              )}
              {["accounts_receivable", "proposals", "clients"].includes(
                module.table,
              ) && (
                <>
                  <Button
                    variant="outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          chargeMessage(
                            detail,
                            clients.find((c) => c.id === detail.client_id),
                            company,
                          ),
                        );
                        toast.success("Mensagem copiada.");
                      } catch {
                        toast.error("O navegador não permitiu copiar.");
                      }
                    }}
                  >
                    <Copy />
                    Copiar mensagem
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      try {
                        const c =
                          module.table === "clients"
                            ? detail
                            : clients.find((c) => c.id === detail.client_id);
                        whatsapp(
                          c?.phone ?? "",
                          module.table === "clients"
                            ? `Olá, ${detail.name}! Aqui é da MTS ARTS.`
                            : chargeMessage(detail, c, company),
                        );
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  >
                    <MessageCircle />
                    WhatsApp
                  </Button>
                </>
              )}
              {module.table === "proposals" && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      const { error } = await db().rpc("duplicate_proposal", {
                        p_id: detail.id,
                      });
                      if (error) throw error;
                      await refresh();
                      toast.success("Orçamento duplicado.");
                      setDetail(undefined);
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                >
                  <Copy />
                  Duplicar
                </Button>
              )}
              {module.table === "leads" && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      if (detail.client_id) {
                        toast.info(
                          "Esta oportunidade já está vinculada a um cliente.",
                        );
                        return;
                      }
                      const { error } = await db().rpc("convert_lead", {
                        p_id: detail.id,
                      });
                      if (error) throw error;
                      await refresh();
                      toast.success("Cliente criado.");
                      setDetail(undefined);
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                >
                  <ArrowRight />
                  Converter em cliente
                </Button>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
function RepeatIcon() {
  return <RotateCcw />;
}
function ProjectTimer({ row }: { row: RecordData }) {
  const { save, data } = useWorkspace(),
    [start, setStart] = useState<number>(),
    [busy, setBusy] = useState(false);
  const total = (data.project_time_entries ?? [])
    .filter((e) => e.project_id === row.id && !e.deleted_at)
    .reduce(
      (sum, e) => sum + Number(e.details.seconds ?? 0),
      Number(row.details.time_seconds ?? 0),
    );
  return (
    <div className="timer">
      <Clock3 />
      <span>
        {Math.floor(total / 3600)}h {Math.floor((total % 3600) / 60)}min
        registrados
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={async () => {
          if (!start) {
            setStart(Date.now());
            toast.success("Cronômetro iniciado nesta tela.");
            return;
          }
          setBusy(true);
          try {
            const seconds = Math.round((Date.now() - start) / 1000);
            await save("project_time_entries", {
              name: row.name,
              status: "Registrado",
              project_id: row.id,
              details: { seconds },
            });
            setStart(undefined);
            toast.success("Tempo registrado.");
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {start ? <Square /> : <Play />}
        {start ? "Parar e salvar" : "Iniciar"}
      </Button>
    </div>
  );
}
export function PaymentDialog({
  row,
  direction,
  onClose,
}: {
  row: RecordData;
  direction: "income" | "expense";
  onClose: () => void;
}) {
  const { refresh } = useWorkspace(),
    [amount, setAmount] = useState(
      ((row.amount_cents - row.paid_cents) / 100).toFixed(2).replace(".", ","),
    ),
    [method, setMethod] = useState("Pix"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [key] = useState(crypto.randomUUID());
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Confirmar {direction === "income" ? "recebimento" : "pagamento"}
          </DialogTitle>
          <DialogDescription>
            {row.name} · Saldo em aberto:{" "}
            {brl(row.amount_cents - row.paid_cents)}. Esta ação registra
            movimentação real de caixa e gera recibo.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              const value = toCents(amount);
              if (!value || value > row.amount_cents - row.paid_cents)
                throw new Error(
                  "O valor deve ser positivo e não pode exceder o saldo.",
                );
              const { error } = await db().rpc("record_payment", {
                p_account: row.id,
                p_direction: direction,
                p_amount: value,
                p_method: method,
                p_key: key,
              });
              if (error) throw error;
              await refresh();
              toast.success("Pagamento confirmado e recibo emitido.");
              onClose();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="payment-amount">
                Valor confirmado (R$)
              </FieldLabel>
              <Input
                id="payment-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                autoFocus
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="payment-method">
                Forma de pagamento
              </FieldLabel>
              <select
                id="payment-method"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                {[
                  "Pix",
                  "Cartão de crédito",
                  "Cartão de débito",
                  "Dinheiro",
                  "Boleto",
                  "Transferência bancária",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
          </FieldGroup>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Check />}
              Confirmar pagamento
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
