import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Wallet,
  ArrowDownLeft,
  Repeat,
  CalendarDays,
  Download,
  Plus,
  ArrowRight,
  Info,
  UserPlus,
  FilePlus2,
  CreditCard,
  FolderPlus,
  Sparkles,
  ChevronRight,
  Folder,
  CheckCircle2,
  TrendingUp,
} from "lucide-react";
import {
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Area,
  AreaChart,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Panel, EmptyState, Status, Loading } from "@/components/shared";
import { useWorkspace } from "@/hooks/use-workspace";
import { brl, csv, dateLabel, download, today } from "@/lib/utils";
import { financialMetrics } from "@/lib/metrics";
import { configured } from "@/lib/supabase";
import { RecordForm } from "@/components/record-form";
import { moduleByKey } from "@/lib/modules";
import type { ModuleDef } from "@/lib/types";
import { toast } from "sonner";

export function Dashboard({
  mode = "overview",
}: {
  mode?: "overview" | "finance" | "reports";
}) {
  const { data, loading, error, refresh, membership } = useWorkspace(),
    navigate = useNavigate(),
    [period, setPeriod] = useState(today().slice(0, 7)),
    [form, setForm] = useState<ModuleDef>(),
    [months, setMonths] = useState(6),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const start = from || `${period}-01`,
    end = to || `${period}-31`,
    metrics = financialMetrics(data, start, end),
    hasConnection = configured && !!membership && !error;
  const stats =
    mode === "overview"
      ? ([
          [
            "Faturamento do mês",
            metrics.revenue,
            "Receitas recebidas no período",
            BarChart3,
          ],
          ["Lucro líquido", metrics.profit, "Receitas menos despesas", Wallet],
          [
            "A receber",
            metrics.receivable,
            "Saldo das cobranças em aberto",
            ArrowDownLeft,
          ],
          [
            "Receita recorrente",
            metrics.mrr,
            `${(data.subscriptions ?? []).filter((s) => !s.deleted_at && s.status === "Ativa").length} assinaturas ativas`,
            Repeat,
          ],
        ] as const)
      : ([
          [
            "Receitas recebidas",
            metrics.revenue,
            "Somente pagamentos confirmados",
            TrendingUp,
          ],
          [
            "Despesas pagas",
            metrics.expenses,
            "Saídas efetivas no período",
            Wallet,
          ],
          [
            "Saldo atual",
            metrics.balance,
            "Todo o histórico do caixa",
            CreditCard,
          ],
          [
            "Lucro do período",
            metrics.profit,
            "Entradas menos saídas",
            BarChart3,
          ],
        ] as const);
  const chart = Array.from({ length: months }, (_, i) => {
    const d = new Date(
        Number(period.slice(0, 4)),
        Number(period.slice(5)) - months + i,
        1,
      ),
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const m = financialMetrics(data, `${key}-01`, `${key}-31`);
    return {
      month: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
      revenue: m.revenue / 100,
      expense: m.expenses / 100,
    };
  });
  const projects = (data.projects ?? [])
    .filter(
      (p) => !p.deleted_at && !["Finalizado", "Cancelado"].includes(p.status),
    )
    .slice(0, 4);
  const dues = [
    ...(data.accounts_receivable ?? []),
    ...(data.accounts_payable ?? []),
  ]
    .filter(
      (r) =>
        !r.deleted_at &&
        r.due_date &&
        r.status !== "Cancelado" &&
        r.amount_cents > r.paid_cents,
    )
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
    .slice(0, 4);
  const open = (key: string) => {
    const m = moduleByKey(key);
    if (m) setForm(m);
  };
  function exportData() {
    if (!hasConnection) {
      toast.error("Conecte o Supabase para exportar dados reais.");
      return;
    }
    download(
      `mts-financeiro-${period}.csv`,
      csv([
        {
          periodo: period,
          receitas_reais: brl(metrics.revenue),
          despesas_pagas: brl(metrics.expenses),
          lucro: brl(metrics.profit),
          saldo: brl(metrics.balance),
          a_receber: brl(metrics.receivable),
          mrr: brl(metrics.mrr),
          arr: brl(metrics.arr),
        },
      ]),
      "text/csv;charset=utf-8",
    );
    toast.success("Relatório exportado.");
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>
            {mode === "overview"
              ? "Sua operação, em perspectiva."
              : mode === "finance"
                ? "Clareza em cada movimento."
                : "Os números contam sua história."}
          </h1>
          <p>
            {mode === "overview"
              ? "Tudo o que importa para a MTS ARTS, em um só lugar."
              : "Recebimentos, despesas e projeções para decidir com confiança."}
          </p>
        </div>
        <div className="heading-actions">
          <label className="period-input">
            <CalendarDays />
            <input
              aria-label="Mês do relatório"
              type="month"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setFrom("");
                setTo("");
              }}
            />
          </label>
          <Button variant="outline" onClick={exportData}>
            <Download data-icon="inline-start" />
            Exportar
          </Button>
          <Button onClick={() => open("receber")}>
            <Plus data-icon="inline-start" />
            Novo registro
          </Button>
        </div>
      </div>
      <nav className="page-tabs" aria-label="Visualização do dashboard">
        <Link className={mode === "overview" ? "selected" : ""} to="/">
          Visão geral
        </Link>
        <Link className={mode === "finance" ? "selected" : ""} to="/financeiro">
          Financeiro
        </Link>
        <Link to="/projetos">Produção</Link>
        {mode === "reports" && <span className="selected">Relatórios</span>}
      </nav>
      {error && (
        <div className="error-banner" role="alert">
          {error}
          <Button variant="outline" size="sm" onClick={() => void refresh()}>
            Tentar novamente
          </Button>
        </div>
      )}
      {mode !== "overview" && (
        <div className="date-range">
          <label>
            De{" "}
            <input
              aria-label="Início do período"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            Até{" "}
            <input
              aria-label="Fim do período"
              type="date"
              min={from}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <Button variant="ghost" onClick={() => window.print()}>
            Imprimir / salvar PDF
          </Button>
        </div>
      )}
      <div className="welcome-strip">
        <Info />
        <span>Seu próximo grande projeto começa com organização.</span>
        <button onClick={() => open("clientes")}>
          Cadastrar primeiro cliente <ArrowRight />
        </button>
      </div>
      {loading ? (
        <Loading />
      ) : (
        <>
          <div className="metrics-grid">
            {stats.map(([label, value, caption, Icon]) => (
              <section className="metric" key={label}>
                <div>
                  <span>{label}</span>
                  <div className="metric-icon">
                    <Icon />
                  </div>
                </div>
                <strong>{hasConnection ? brl(value) : "R$ —"}</strong>
                <p>
                  {hasConnection ? caption : "Aguardando conexão com o banco"}
                </p>
                <div className="metric-baseline">
                  <span />
                </div>
              </section>
            ))}
          </div>
          <div className="dashboard-middle">
            <Panel
              title="Fluxo de caixa"
              description="Acompanhe as entradas e saídas da sua empresa."
              action={
                <div className="chart-tools">
                  <span className="legend income">Receitas</span>
                  <span className="legend expense">Despesas</span>
                  <select
                    aria-label="Período do gráfico"
                    value={months}
                    onChange={(e) => setMonths(Number(e.target.value))}
                  >
                    <option value={6}>Últimos 6 meses</option>
                    <option value={12}>Últimos 12 meses</option>
                  </select>
                </div>
              }
            >
              <div className="cash-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={chart}
                    margin={{ top: 20, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="month"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      dy={8}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      width={75}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      tickFormatter={(v) =>
                        `R$ ${v >= 1000 ? `${v / 1000}k` : v}`
                      }
                      domain={[
                        0,
                        Math.max(1500, ...chart.map((d) => d.revenue)),
                      ]}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        color: "var(--foreground)",
                      }}
                      formatter={(value) => brl(Number(value) * 100)}
                    />
                    <Area
                      name="Receitas"
                      dataKey="revenue"
                      stroke="var(--positive)"
                      strokeWidth={2}
                      fill="var(--positive)"
                      fillOpacity={0.07}
                      isAnimationActive={false}
                    />
                    <Area
                      name="Despesas"
                      dataKey="expense"
                      stroke="var(--primary)"
                      strokeWidth={2}
                      fill="var(--primary)"
                      fillOpacity={0.04}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
                {!chart.some((d) => d.revenue || d.expense) && (
                  <div className="chart-empty">
                    <BarChart3 />
                    <strong>
                      {hasConnection
                        ? "Seus resultados vão aparecer aqui"
                        : "Seu caixa, com a clareza que ele merece."}
                    </strong>
                    <p>
                      {hasConnection
                        ? "Registre receitas e despesas para acompanhar sua evolução."
                        : "Conecte o banco de dados para acompanhar sua evolução."}
                    </p>
                  </div>
                )}
              </div>
            </Panel>
            <Panel title="Ações rápidas" className="quick-actions">
              <div className="quick-list">
                {[
                  ["Novo cliente", "clientes", UserPlus],
                  ["Criar orçamento", "orcamentos", FilePlus2],
                  ["Registrar pagamento", "pagamentos", CreditCard],
                  ["Novo projeto", "projetos", FolderPlus],
                ].map(([label, key, Icon]) => (
                  <button
                    key={String(key)}
                    onClick={() =>
                      key === "pagamentos"
                        ? navigate("/receber")
                        : open(String(key))
                    }
                  >
                    {typeof Icon !== "string" && <Icon />}
                    <span>{String(label)}</span>
                    <ChevronRight />
                  </button>
                ))}
                <button className="ai-action" onClick={() => navigate("/ai")}>
                  <Sparkles />
                  <span>
                    <strong>MTS AI</strong>
                    <small>Mais clareza para suas decisões.</small>
                  </span>
                  <ChevronRight />
                </button>
              </div>
            </Panel>
          </div>
          <div className="dashboard-bottom">
            <Panel
              title="Projetos em andamento"
              action={
                <Link className="text-link" to="/projetos">
                  Ver projetos <ArrowRight />
                </Link>
              }
            >
              <div className="mini-table-header">
                <span>Projeto</span>
                <span>Cliente</span>
                <span>Etapa</span>
                <span>Prazo</span>
              </div>
              {!projects.length ? (
                <EmptyState
                  title="Espaço para suas próximas entregas."
                  description="Crie um projeto e organize as demandas da sua operação."
                  action="Criar projeto"
                  onAction={() => open("projetos")}
                  icon={Folder}
                />
              ) : (
                <div className="mini-projects">
                  {projects.map((p) => (
                    <button key={p.id} onClick={() => navigate("/projetos")}>
                      <strong>{p.name}</strong>
                      <span>
                        {data.clients?.find((c) => c.id === p.client_id)
                          ?.name ?? "—"}
                      </span>
                      <Status row={p} />
                      <span>{dateLabel(p.due_date)}</span>
                    </button>
                  ))}
                </div>
              )}
            </Panel>
            <Panel
              title="Próximos vencimentos"
              action={
                <Link className="text-link" to="/receber">
                  Ver todos <ArrowRight />
                </Link>
              }
            >
              {!dues.length ? (
                <EmptyState
                  title={
                    hasConnection
                      ? "Tudo em dia por aqui"
                      : "Tudo no seu devido tempo."
                  }
                  description="Seus próximos vencimentos aparecerão aqui."
                  icon={CheckCircle2}
                />
              ) : (
                <div className="due-list">
                  {dues.map((d) => (
                    <Link to="/receber" key={d.id}>
                      <span className="due-calendar">
                        {d.due_date?.slice(8)}
                      </span>
                      <span>
                        <strong>{d.name}</strong>
                        <small>{dateLabel(d.due_date)}</small>
                      </span>
                      <b>{brl(d.amount_cents - d.paid_cents)}</b>
                    </Link>
                  ))}
                </div>
              )}
            </Panel>
          </div>
          {mode !== "overview" && (
            <div className="secondary-metrics">
              <Panel title="Receita recorrente anual">
                <strong>{hasConnection ? brl(metrics.arr) : "—"}</strong>
                <p>Projeção anual: MRR × 12.</p>
              </Panel>
              <Panel title="Clientes ativos">
                <strong>{hasConnection ? metrics.activeClients : "—"}</strong>
                <p>Carteira de relacionamentos ativos.</p>
              </Panel>
              <Panel title="Projetos em andamento">
                <strong>{hasConnection ? metrics.projects : "—"}</strong>
                <p>Sem projetos finalizados ou cancelados.</p>
              </Panel>
              <Panel title="Contas a pagar">
                <strong>{hasConnection ? brl(metrics.payable) : "—"}</strong>
                <p>Saídas previstas, ainda fora do caixa.</p>
              </Panel>
            </div>
          )}
        </>
      )}
      {form && <RecordForm module={form} onClose={() => setForm(undefined)} />}
    </>
  );
}
