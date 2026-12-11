import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { RecordData } from "@/lib/types";
import { today } from "@/lib/utils";
export function EmptyState({
  title,
  description,
  action,
  onAction,
  icon: Icon = Inbox,
}: {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
  icon?: LucideIcon;
}) {
  return (
    <Empty className="empty-state">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && (
        <EmptyContent>
          <Button size="sm" onClick={onAction}>
            {action}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
}
export function Status({ row }: { row: RecordData }) {
  const late =
    !!row.due_date &&
    row.due_date < today() &&
    ![
      "Pago",
      "Finalizado",
      "Concluído",
      "Concluída",
      "Cancelado",
      "Cancelada",
      "Confirmado",
      "Encerrada",
    ].includes(row.status) &&
    row.paid_cents < row.amount_cents;
  const good = [
    "Ativo",
    "Ativa",
    "Pago",
    "Finalizado",
    "Concluído",
    "Concluída",
    "Publicado",
    "Aprovado",
    "Confirmado",
  ].includes(row.status);
  return (
    <Badge
      variant="outline"
      className={late ? "status-late" : good ? "status-good" : "status-neutral"}
    >
      <span className="status-dot" />
      {late ? "Atrasado" : row.status}
    </Badge>
  );
}
export function Loading() {
  return (
    <div
      className="loading-grid"
      aria-label="Carregando dados"
      aria-busy="true"
    >
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-32 rounded-xl" />
      ))}
      <Skeleton className="h-72 rounded-xl col-span-full" />
    </div>
  );
}
export function Panel({
  title,
  description,
  action,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
