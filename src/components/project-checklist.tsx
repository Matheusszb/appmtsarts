import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useWorkspace } from "@/hooks/use-workspace";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { RecordData } from "@/lib/types";
export function ProjectChecklist({ project }: { project: RecordData }) {
  const { data, save } = useWorkspace(),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false);
  const tasks = (data.project_tasks ?? []).filter(
      (t) => t.project_id === project.id && !t.deleted_at,
    ),
    done = tasks.filter((t) => t.status === "Concluída").length;
  return (
    <section className="project-checklist">
      <h3>
        Checklist de produção{" "}
        <small>
          {done}/{tasks.length}
        </small>
      </h3>
      {tasks.map((t) => (
        <label key={t.id}>
          <input
            type="checkbox"
            checked={t.status === "Concluída"}
            onChange={async (e) => {
              try {
                await save(
                  "project_tasks",
                  { status: e.target.checked ? "Concluída" : "A fazer" },
                  t.id,
                );
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          />
          <span>{t.name}</span>
        </label>
      ))}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await save("project_tasks", {
              name: name.trim(),
              status: "A fazer",
              project_id: project.id,
            });
            setName("");
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Input
          aria-label="Nova tarefa do projeto"
          placeholder="Adicionar uma etapa da entrega…"
          value={name}
          maxLength={300}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Adicionar tarefa ao checklist"
          disabled={busy || !name.trim()}
        >
          <Plus />
        </Button>
      </form>
    </section>
  );
}
