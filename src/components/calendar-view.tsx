import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { today } from "@/lib/utils";
import type { RecordData } from "@/lib/types";
const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function CalendarView({
  rows,
  onOpen,
}: {
  rows: RecordData[];
  onOpen: (row: RecordData) => void;
}) {
  const [date, setDate] = useState(() => new Date(`${today()}T12:00:00`)),
    [mode, setMode] = useState("month");
  const year = date.getFullYear(),
    month = date.getMonth(),
    first = new Date(year, month, 1);
  const start =
    mode === "month"
      ? new Date(year, month, 1 - first.getDay())
      : mode === "week"
        ? new Date(year, month, date.getDate() - date.getDay())
        : date;
  const days = Array.from(
    { length: mode === "month" ? 42 : mode === "week" ? 7 : 1 },
    (_, i) =>
      new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  );
  function move(direction: number) {
    setDate(
      mode === "month"
        ? new Date(year, month + direction, 1)
        : new Date(
            year,
            month,
            date.getDate() + direction * (mode === "week" ? 7 : 1),
          ),
    );
  }
  return (
    <section className="panel calendar-panel">
      <div className="calendar-toolbar">
        <div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Período anterior"
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </Button>
          <h2>
            {date.toLocaleDateString("pt-BR", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Próximo período"
            onClick={() => move(1)}
          >
            <ChevronRight />
          </Button>
        </div>
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDate(new Date(`${today()}T12:00:00`))}
          >
            Hoje
          </Button>
          <select
            aria-label="Visualização do calendário"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="month">Mensal</option>
            <option value="week">Semanal</option>
            <option value="day">Diária</option>
          </select>
        </div>
      </div>
      <div className="calendar-scroll">
        <div
          className={`calendar-grid ${mode === "day" ? "calendar-day" : ""}`}
        >
          {mode !== "day" &&
            ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
              <span className="calendar-weekday" key={d}>
                {d}
              </span>
            ))}
          {days.map((d) => (
            <div
              className={`calendar-cell ${d.getMonth() !== month ? "other-month" : ""} ${key(d) === today() ? "is-today" : ""}`}
              key={key(d)}
            >
              <span>
                {d.getDate()}
                {mode === "day"
                  ? ` · ${d.toLocaleDateString("pt-BR", { weekday: "long" })}`
                  : ""}
              </span>
              {rows
                .filter((r) => r.due_date === key(d) && !r.deleted_at)
                .map((r) => (
                  <button key={r.id} onClick={() => onOpen(r)} title={r.name}>
                    {r.details.time ? `${r.details.time} · ` : ""}
                    {r.name}
                  </button>
                ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
