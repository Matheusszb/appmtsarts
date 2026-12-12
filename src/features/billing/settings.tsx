import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useWorkspace } from "@/hooks/use-workspace";
import { db, configured } from "@/lib/supabase";
import {
  live,
  defaultPix,
  messageTemplate,
  messageDefaults,
  documentKinds,
} from "@/lib/billing";
import {
  PageHeading,
  Button,
  FieldGroup,
  TextField,
  SelectField,
  NotesField,
  FormField,
} from "./ui";
import { NotificationPreferences } from "./notifications";
const Security = lazy(() =>
  import("@/features/administration").then((m) => ({
    default: m.SecurityPage,
  })),
);
export default function SettingsPage() {
  const { data } = useWorkspace();
  const row = live(data.company_settings)[0];
  return <SettingsEditor key={row?.id || "initial"} />;
}
function SettingsEditor() {
  const { data, save, membership } = useWorkspace();
  const row = live(data.company_settings)[0];
  const [params] = useSearchParams();
  const [tab, setTab] = useState(
      params.get("aba") === "seguranca" ? "Segurança" : "Empresa",
    ),
    [busy, setBusy] = useState(false),
    [file, setFile] = useState<File>(),
    [v, setV] = useState<Record<string, string>>(() => {
      const next: Record<string, string> = {
        name: row?.name || "MTS ARTS",
        phone: row?.phone || "",
        email: row?.email || "",
      };
      for (const [k, value] of Object.entries(row?.details || {}))
        next[k] = String(value ?? "");
      if (!next.pix_key?.trim()) {
        next.pix_key = defaultPix.key;
        next.pix_beneficiary = defaultPix.beneficiary;
      }
      for (const key of ["before", "today", "overdue"] as const) {
        const field = "message_" + key;
        next[field] = messageTemplate(key, next[field]);
      }
      next.default_payment ||= "40% de entrada / 60% na entrega";
      return next;
    }),
    [error, setError] = useState("");
  const set = (k: string) => (s: string) => setV({ ...v, [k]: s });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      let logoPath = v.logo_path || "";
      if (file) {
        if (!membership) throw new Error("Entre na sua conta.");
        if (
          !["image/png", "image/jpeg"].includes(file.type) ||
          file.size > 2 * 1024 * 1024
        )
          throw new Error("Envie uma imagem PNG ou JPEG de até 2 MB.");
        logoPath = `${membership.organization_id}/logos/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : "jpg"}`;
        const upload = await db()
          .storage.from("mts-private")
          .upload(logoPath, file);
        if (upload.error) throw upload.error;
      }
      const { name, phone, email, ...details } = v;
      await save(
        "company_settings",
        {
          name,
          phone,
          email,
          status: row?.status || "Ativo",
          details: { ...row?.details, ...details, logo_path: logoPath },
        },
        row?.id,
      );
      setFile(undefined);
      setV({ ...v, logo_path: logoPath });
      toast.success("Configurações salvas.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Configurações"
        description="Os dados da MTS ARTS, do seu jeito."
      />
      <div className="b-tabs mb-6">
        {[
          "Empresa",
          "Mensagens",
          "Documentos",
          "Notificações",
          "Segurança",
        ].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {!configured && (
        <p className="b-paper-note mb-6">
          Na hospedagem do site, configure VITE_SUPABASE_URL com
          https://vajcmakbtknxyawwynfq.supabase.co e
          VITE_SUPABASE_PUBLISHABLE_KEY com a chave pública do projeto. Aplique
          as migrations do repositório nesse mesmo projeto e faça um novo
          deploy.
        </p>
      )}
      {tab === "Notificações" ? (
        <NotificationPreferences />
      ) : tab === "Segurança" ? (
        <Suspense fallback={<p>Carregando segurança…</p>}>
          <Security />
        </Suspense>
      ) : (
        <form className="b-settings" onSubmit={(e) => void submit(e)}>
          <FieldGroup className="b-fields">
            {tab === "Empresa" && (
              <>
                <TextField
                  label="Nome da empresa"
                  value={v.name || ""}
                  onChange={set("name")}
                  required
                />
                <TextField
                  label="CPF / CNPJ"
                  value={v.document || ""}
                  onChange={set("document")}
                />
                <TextField
                  label="WhatsApp comercial"
                  value={v.phone || ""}
                  onChange={set("phone")}
                  type="tel"
                />
                <TextField
                  label="E-mail"
                  value={v.email || ""}
                  onChange={set("email")}
                  type="email"
                />
                <div className="b-span">
                  <TextField
                    label="Endereço"
                    value={v.address || ""}
                    onChange={set("address")}
                  />
                </div>
                <TextField
                  label="Chave Pix"
                  value={v.pix_key || ""}
                  onChange={set("pix_key")}
                />
                <TextField
                  label="Nome do beneficiário"
                  value={v.pix_beneficiary || ""}
                  onChange={set("pix_beneficiary")}
                />
                <TextField
                  label="Site"
                  value={v.website || ""}
                  onChange={set("website")}
                  type="url"
                />
                <TextField
                  label="Instagram"
                  value={v.instagram || ""}
                  onChange={set("instagram")}
                />
                <SelectField
                  label="Condição padrão para cobranças avulsas"
                  value={v.default_payment || "Integral"}
                  onChange={set("default_payment")}
                  options={[
                    "Integral",
                    "40% de entrada / 60% na entrega",
                    "Pix parcelado",
                    "Personalizado",
                  ]}
                />
                <FormField label="Logomarca (PNG ou JPEG, até 2 MB)">
                  {(id) => (
                    <input
                      id={id}
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) => setFile(e.target.files?.[0])}
                    />
                  )}
                </FormField>
              </>
            )}
            {tab === "Mensagens" && (
              <>
                <div className="b-span">
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => {
                      setV({
                        ...v,
                        pix_key: defaultPix.key,
                        pix_beneficiary: defaultPix.beneficiary,
                        message_before: messageDefaults.before,
                        message_today: messageDefaults.today,
                        message_overdue: messageDefaults.overdue,
                      });
                      toast.success(
                        "Modelos preenchidos. Salve para aplicar as alterações.",
                      );
                    }}
                  >
                    Usar modelos com Pix de celular
                  </Button>
                  <p className="b-hint mt-2">
                    Preenche as três mensagens e os dados Pix de{" "}
                    {defaultPix.beneficiary} ({defaultPix.key}).
                  </p>
                </div>
                <p className="b-template-vars">
                  Variáveis:{" "}
                  {
                    "{cliente}, {servico}, {valor}, {vencimento}, {pix}, {tipo_pix}, {beneficiario}, {assinatura}"
                  }
                  . A mensagem será escolhida conforme a data do vencimento.
                </p>
                <NotesField
                  label="Antes do vencimento"
                  value={v.message_before || ""}
                  onChange={set("message_before")}
                />
                <NotesField
                  label="No dia do vencimento"
                  value={v.message_today || ""}
                  onChange={set("message_today")}
                />
                <NotesField
                  label="Pagamento em atraso"
                  value={v.message_overdue || ""}
                  onChange={set("message_overdue")}
                />
                <TextField
                  label="Assinatura"
                  value={v.signature || "MTS ARTS"}
                  onChange={set("signature")}
                />
              </>
            )}
            {tab === "Documentos" && (
              <>
                {documentKinds
                  .filter((k) => k !== "Recibo" && k !== "Relatório financeiro")
                  .map((k) => (
                    <NotesField
                      key={k}
                      label={`Modelo de ${k.toLowerCase()}`}
                      value={v[`template_${k}`] || ""}
                      onChange={set(`template_${k}`)}
                    />
                  ))}
                <p className="b-hint b-span">
                  Os modelos preenchem os termos dos novos documentos. Os
                  recibos usam os dados dos pagamentos confirmados.
                </p>
              </>
            )}
          </FieldGroup>
          {error && (
            <p role="alert" className="b-error mt-5">
              {error}
            </p>
          )}
          <div className="b-form-footer">
            <Button
              disabled={busy || membership?.role === "finance"}
              type="submit"
            >
              {busy ? "Salvando…" : "Salvar configurações"}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
