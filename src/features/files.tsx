import { useRef, useState } from "react";
import { Upload, Download, File, Search, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/shared";
import { useWorkspace } from "@/hooks/use-workspace";
import { db } from "@/lib/supabase";
import { dateLabel } from "@/lib/utils";
const allowed = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "text/plain",
];
export function FilesPage() {
  const { data, membership, save } = useWorkspace(),
    [query, setQuery] = useState(""),
    [client, setClient] = useState(""),
    [category, setCategory] = useState("Documentos"),
    [busy, setBusy] = useState(false),
    ref = useRef<HTMLInputElement>(null);
  const files = (data.files ?? []).filter(
    (r) =>
      !r.deleted_at &&
      r.name.toLowerCase().includes(query.toLowerCase()) &&
      (!client || r.client_id === client),
  );
  async function upload(file: File) {
    setBusy(true);
    try {
      if (!membership)
        throw new Error("Configure o Supabase e entre para enviar arquivos.");
      if (file.size > 20 * 1024 * 1024)
        throw new Error("O limite por arquivo é de 20 MB.");
      if (!allowed.includes(file.type))
        throw new Error("Utilize PNG, JPG, WebP, SVG, PDF, ZIP ou TXT.");
      const path = `${membership.organization_id}/${crypto.randomUUID()}/${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error } = await db()
        .storage.from("mts-private")
        .upload(path, file, {
          upsert: false,
          contentType:
            file.type === "application/x-zip-compressed"
              ? "application/zip"
              : file.type,
        });
      if (error) throw error;
      try {
        await save("files", {
          name: file.name,
          client_id: client || null,
          category,
          status: "Disponível",
          details: { path, size: file.size, mime: file.type },
        });
      } catch (e) {
        await db().storage.from("mts-private").remove([path]);
        throw e;
      }
      toast.success("Arquivo enviado ao armazenamento privado.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Cada arquivo, no seu lugar.</h1>
          <p>Materiais, documentos e entregas organizados por cliente.</p>
        </div>
        <Button disabled={busy} onClick={() => ref.current?.click()}>
          {busy ? <LoaderCircle className="animate-spin" /> : <Upload />}Enviar
          arquivo
        </Button>
        <input
          type="file"
          className="sr-only"
          ref={ref}
          accept=".png,.jpg,.jpeg,.webp,.svg,.pdf,.zip,.txt"
          onChange={(e) =>
            e.target.files?.[0] && void upload(e.target.files[0])
          }
        />
      </div>
      <div className="records-toolbar">
        <div className="filter-search">
          <Search />
          <Input
            aria-label="Buscar arquivo"
            placeholder="Buscar arquivos..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="Filtrar ou vincular cliente"
          value={client}
          onChange={(e) => setClient(e.target.value)}
        >
          <option value="">Todos os clientes</option>
          {data.clients
            ?.filter((r) => !r.deleted_at)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
        </select>
        <select
          aria-label="Categoria do próximo envio"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {[
            "Documentos",
            "Briefings",
            "Contratos",
            "Comprovantes",
            "Logotipos",
            "Artes",
            "Entregas",
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <Panel
        title="Biblioteca privada"
        description="Até 20 MB por arquivo. Downloads por URLs assinadas com validade de 60 segundos."
      >
        {files.length ? (
          <div className="file-list">
            {files.map((f) => (
              <div key={f.id}>
                <File />
                <div>
                  <strong>{f.name}</strong>
                  <p>
                    {f.category} · {Math.ceil(Number(f.details.size) / 1024)} KB
                    · {dateLabel(f.created_at)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Baixar ${f.name}`}
                  onClick={async () => {
                    try {
                      const { data, error } = await db()
                        .storage.from("mts-private")
                        .createSignedUrl(String(f.details.path), 60, {
                          download: f.name,
                        });
                      if (error) throw error;
                      window.open(
                        data.signedUrl,
                        "_blank",
                        "noopener,noreferrer",
                      );
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                >
                  <Download />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Boas ideias merecem um lugar seguro."
            description="Envie briefings, contratos e arquivos da sua operação."
            action="Enviar primeiro arquivo"
            onAction={() => ref.current?.click()}
            icon={Upload}
          />
        )}
      </Panel>
    </>
  );
}
