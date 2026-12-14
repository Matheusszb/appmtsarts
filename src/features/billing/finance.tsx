import { useMemo, useState } from "react";
import {
  ChartColumnIncreasing,
  Check,
  CircleCheck,
  ClipboardCheck,
  CreditCard,
  Download,
  Megaphone,
  Plus,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { financeSummary, paymentPercent, type Order } from "@/lib/finance";
import type { RecordData } from "@/lib/types";
import { brl, dateLabel, today } from "@/lib/utils";
import { FinanceForm, type FinanceAction } from "./finance-form";
import { Button, Empty, PageHeading } from "./ui";
import "./finance.css";

const tabs = ["Pedidos", "Entradas", "Anúncios"] as const;
type Tab = (typeof tabs)[number];
export default function Finance() {
  const { data, membership, loading, error } = useWorkspace();
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [tab, setTab] = useState<Tab>("Pedidos"),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("Todos");
  const [action, setAction] = useState<FinanceAction>();
  const [day, setDay] = useState("");
  const summary = useMemo(() => financeSummary(data, month), [data, month]);
  const { orders, clients, income, ads, received, finalized, spent, result } =
    summary;
  const showingOrders = tab === "Pedidos",
    showingAds = tab === "Anúncios";
  const query = search.trim().toLocaleLowerCase("pt-BR");
  const matches = (...fields: string[]) =>
    fields.join(" ").toLocaleLowerCase("pt-BR").includes(query);
  const visibleOrders = orders.filter(
    (o) =>
      matches(o.service.name, o.client) &&
      (filter === "Todos" ||
        (filter === "Finalizados"
          ? !!o.service.finalized_on
          : !o.service.finalized_on)),
  );
  const dailyTotals = new Map<string, number>();
  const movements = showingOrders
    ? []
    : (showingAds ? ads : income).filter((p) => {
        if (
          !p.due_date ||
          !matches(p.name, clients.get(p.client_id || "") || "")
        )
          return false;
        dailyTotals.set(
          p.due_date,
          (dailyTotals.get(p.due_date) || 0) + Number(p.amount_cents),
        );
        return !day || p.due_date === day;
      });
  const metrics = [
    ["Entradas", received, "Inclui pagamentos parciais", Download],
    ["Pedidos finalizados", finalized, "Serviços quitados", ClipboardCheck],
    ["Anúncios", spent, "Investimento no mês", Megaphone],
    ["Resultado", result, "Finalizados menos anúncios", ChartColumnIncreasing],
  ] as const;
  function selectTab(next: Tab) {
    setTab(next);
    setSearch("");
    setFilter("Todos");
    setDay("");
  }
  const placeholder = showingAds
    ? "Buscar plataforma ou campanha"
    : "Buscar cliente ou serviço";
  const empty = showingOrders ? !visibleOrders.length : !movements.length;
  const filtered = query || day || (showingOrders && filter !== "Todos");
  const incomplete =
    !!error && /payments:|accounts_receivable:|one_off_charges:/.test(error);
  return (
    <div className="finance">
      <PageHeading
        title="Financeiro"
        description="Pedidos, recebimentos e gastos com anúncios."
      >
        <input
          type="month"
          aria-label="Mês do resumo"
          value={month}
          onChange={(e) => {
            setMonth(e.target.value || today().slice(0, 7));
            setDay("");
          }}
        />
        <Button
          className="finance-ad"
          variant="outline"
          onClick={() => setAction({ kind: "ad" })}
        >
          <Megaphone />
          Lançar anúncio
        </Button>
        <Button onClick={() => setAction({ kind: "create" })}>
          <Plus />
          Novo pedido
        </Button>
      </PageHeading>
      <div className="b-metrics">
        {metrics.map(([label, value, hint, Icon]) => (
          <div className="b-metric" key={label}>
            <Icon aria-hidden="true" />
            <div>
              <span>{label}</span>
              <strong>
                {membership && data.payments && !incomplete
                  ? brl(value)
                  : "R$ —"}
              </strong>
              <small>{hint}</small>
            </div>
          </div>
        ))}
      </div>
      <section className="b-panel" aria-label="Lançamentos">
        <div className="b-panel-head">
          <div className="b-toolbar">
            <div className="b-tabs" role="group" aria-label="Área financeira">
              {tabs.map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => selectTab(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <Input
              type="search"
              aria-label={placeholder}
              placeholder={placeholder}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setDay("");
              }}
            />
            {!showingOrders && (
              <select
                className="finance-day"
                aria-label="Dia e total dos lançamentos"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              >
                <option value="">Todos os dias</option>
                {[...dailyTotals].map(([date, amount]) => (
                  <option key={date} value={date}>
                    {dateLabel(date)} · {brl(amount)}
                  </option>
                ))}
              </select>
            )}
            {showingOrders && (
              <select
                value={filter}
                aria-label="Situação do pedido"
                onChange={(e) => setFilter(e.target.value)}
              >
                {["Todos", "Em andamento", "Finalizados"].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            )}
          </div>
        </div>
        {incomplete ? (
          <p role="alert" className="b-loading">
            Não foi possível conferir os valores. Atualize os dados.
          </p>
        ) : loading && !data.payments ? (
          <p role="status" className="b-loading">
            Carregando lançamentos…
          </p>
        ) : empty ? (
          <Empty
            title={
              filtered
                ? "Nenhum resultado."
                : showingOrders
                  ? "Nenhum pedido por aqui."
                  : showingAds
                    ? "Nenhum gasto com anúncios neste mês."
                    : "Nenhuma entrada neste mês."
            }
            description={
              filtered
                ? "Ajuste a busca ou os filtros."
                : showingOrders
                  ? "Aqui ficam os pedidos em andamento e os finalizados no mês selecionado."
                  : showingAds
                    ? "Lance cada investimento com o valor e a data do gasto."
                    : "Os pagamentos de pedidos e mensalidades aparecem aqui pela data de recebimento."
            }
            action={
              filtered ? (
                <Button variant="outline" onClick={() => selectTab(tab)}>
                  Limpar filtros
                </Button>
              ) : undefined
            }
          />
        ) : showingOrders ? (
          <OrderTable orders={visibleOrders} onAction={setAction} />
        ) : (
          <MovementTable rows={movements} clients={clients} ads={showingAds} />
        )}
      </section>
      {action && (
        <FinanceForm
          action={action}
          onClose={() => setAction(undefined)}
          onSaved={(date) => {
            selectTab(action.kind === "ad" ? "Anúncios" : "Pedidos");
            setMonth(date.slice(0, 7));
          }}
        />
      )}
    </div>
  );
}

function OrderTable({
  orders,
  onAction,
}: {
  orders: Order[];
  onAction: (action: FinanceAction) => void;
}) {
  return (
    <table
      className="b-table b-table-mobile finance-orders"
      aria-label="Pedidos em andamento e finalizados no mês"
    >
      <thead>
        <tr>
          <th>Serviço / cliente</th>
          <th>Total</th>
          <th>Pagamento</th>
          <th>Falta receber</th>
          <th>Ações</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => {
          const { service, client, paid, balance } = order;
          return (
            <tr key={service.id}>
              <td>
                <strong>{service.name}</strong>
                <small>{client}</small>
              </td>
              <td className="b-money" data-label="Total">
                <strong>{brl(service.amount_cents)}</strong>
              </td>
              <td className="finance-progress">
                <span>{paymentPercent(paid, service.amount_cents)} pago</span>
                <div>
                  <progress
                    value={paid}
                    max={service.amount_cents}
                    aria-label={"Pagamento de " + service.name}
                  />
                  <small>{brl(paid)}</small>
                </div>
              </td>
              <td className="b-money" data-label="Falta receber">
                {brl(balance)}
              </td>
              <td>
                {service.finalized_on ? (
                  <span className="finance-closed">
                    <CircleCheck />
                    Finalizado {dateLabel(service.finalized_on)}
                  </span>
                ) : (
                  <div className="b-row-actions">
                    {balance > 0 && (
                      <Button
                        variant="outline"
                        onClick={() => onAction({ kind: "receive", order })}
                      >
                        <CreditCard />
                        Receber
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => onAction({ kind: "finish", order })}
                    >
                      <Check />
                      Finalizar
                    </Button>
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function MovementTable({
  rows,
  clients,
  ads,
}: {
  rows: RecordData[];
  clients: Map<string, string>;
  ads: boolean;
}) {
  return (
    <table
      className="b-table b-table-mobile finance-movements"
      aria-label={ads ? "Gastos com anúncios" : "Pagamentos recebidos"}
    >
      <thead>
        <tr>
          <th>{ads ? "Plataforma ou campanha" : "Serviço / cliente"}</th>
          <th>Data</th>
          <th>Forma de pagamento</th>
          <th>Valor</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.id}>
            <td>
              <strong>
                {ads ? String(p.details.platform || p.name) : p.name}
              </strong>
              {!ads && (
                <small>
                  {clients.get(p.client_id || "") || "Cliente não informado"}
                </small>
              )}
            </td>
            <td data-label="Data">{dateLabel(p.due_date)}</td>
            <td data-label="Forma de pagamento">
              {String(p.details.method || "—")}
            </td>
            <td className="b-money" data-label="Valor">
              <strong>{brl(p.amount_cents)}</strong>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
