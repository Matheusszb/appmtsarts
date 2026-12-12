import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, BellRing, Download, Check } from "lucide-react";
import { toast } from "sonner";
import { useWorkspace } from "@/hooks/use-workspace";
import { db } from "@/lib/supabase";
import { live } from "@/lib/billing";
import { dateLabel } from "@/lib/utils";
import { PageHeading, Button, Empty, SaveForm, TextField } from "./ui";
type Settings = {
  enabled: boolean;
  push_enabled: boolean;
  time_local: string;
  offsets: number[];
};
const defaults: Settings = {
  enabled: true,
  push_enabled: false,
  time_local: "09:00",
  offsets: [3, 1, 0, -1, -3, -7],
};
type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
async function invokePush(body: Record<string, unknown>) {
  const { data, error } = await db().functions.invoke("billing-push", { body });
  if (error) {
    const response = error.context;
    if (!(response instanceof Response)) {
      throw new Error(
        "Falha ao conectar ao serviço de notificações. Verifique a internet, a publicação de billing-push e a origem permitida no Supabase.",
      );
    }
    const payload = await response.json().catch(() => null);
    if (response.status === 404 || payload?.code === "NOT_FOUND")
      throw new Error(
        "A função billing-push não foi encontrada. Publique a função no projeto Supabase deste app para ativar as notificações.",
      );
    if (response.status === 401)
      throw new Error(
        "Sessão inválida. Entre novamente para ativar as notificações.",
      );
    if (response.status === 403)
      throw new Error(
        "Acesso negado. Verifique o perfil financeiro, a autenticação em duas etapas e a origem permitida no Supabase.",
      );
    throw new Error(
      typeof payload?.error === "string"
        ? payload.error
        : "Serviço de notificações indisponível (HTTP " +
            response.status +
            ").",
    );
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
export function NotificationPreferences() {
  const { membership } = useWorkspace();
  const [prefs, setPrefs] = useState<Settings>(defaults),
    [offsets, setOffsets] = useState(defaults.offsets.join(", ")),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [permission, setPermission] = useState(
      typeof Notification === "undefined"
        ? "unsupported"
        : Notification.permission,
    ),
    [install, setInstall] = useState<InstallPrompt>(),
    [instructions, setInstructions] = useState(false);
  useEffect(() => {
    if (!membership) return;
    let active = true;
    void db()
      .from("billing_notification_settings")
      .select("enabled,push_enabled,time_local,offsets")
      .eq("organization_id", membership.organization_id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setError(error.message);
        else if (data) {
          setPrefs(data);
          setOffsets(data.offsets.join(", "));
        }
      });
    return () => {
      active = false;
    };
  }, [membership]);
  useEffect(() => {
    const listener = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", listener);
    return () => window.removeEventListener("beforeinstallprompt", listener);
  }, []);
  async function push(action: "enable" | "test" | "disable") {
    setBusy(true);
    setError("");
    try {
      if (!membership)
        throw new Error("Conecte o Supabase e entre na sua conta.");
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        typeof Notification === "undefined"
      )
        throw new Error(
          "Web Push não está disponível neste navegador. No iPhone, instale o app na tela de início e abra por ele.",
        );
      let granted = Notification.permission;
      if (action === "enable") {
        granted = await Notification.requestPermission();
        setPermission(granted);
        if (granted !== "granted")
          throw new Error(
            "Permita notificações nas configurações do navegador para ativar este aparelho.",
          );
      }
      const org = { organization_id: membership.organization_id };
      const config =
        action === "enable"
          ? await invokePush({ ...org, action: "config" })
          : null;
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const current = await registration.pushManager.getSubscription();
      if (action === "enable") {
        if (!config?.publicKey)
          throw new Error("Configure as chaves VAPID no Supabase.");
        const key = String(config.publicKey)
          .replace(/-/g, "+")
          .replace(/_/g, "/");
        const raw = atob(key + "=".repeat((4 - (key.length % 4)) % 4));
        const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
        const previous = current?.options.applicationServerKey;
        if (
          previous &&
          (previous.byteLength !== bytes.length ||
            new Uint8Array(previous).some((b, i) => b !== bytes[i]))
        )
          throw new Error(
            "A chave de notificações mudou. Desative este aparelho e ative novamente.",
          );
        const subscription =
          current ||
          (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: bytes,
          }));
        const result = await invokePush({
          ...org,
          action: "subscribe",
          subscription: subscription.toJSON(),
        });
        if (!result?.registered)
          throw new Error("O serviço não confirmou a inscrição do aparelho.");
        if (membership.role === "admin")
          setPrefs((p) => ({ ...p, push_enabled: true }));
        toast.success(
          membership.role === "admin"
            ? "Aparelho ativado. Salve as preferências e faça um teste."
            : "Aparelho ativado. O administrador define os horários de envio.",
        );
      } else if (action === "disable") {
        if (current) {
          await invokePush({
            ...org,
            action: "unsubscribe",
            endpoint: current.endpoint,
          });
          await current.unsubscribe();
        }
        toast.success("Notificações desativadas neste aparelho.");
      } else {
        if (!current) throw new Error("Ative este aparelho antes de testar.");
        const result = await invokePush({
          ...org,
          action: "test",
          endpoint: current.endpoint,
        });
        if (!result?.accepted)
          throw new Error("O serviço não confirmou o teste.");
        toast.success(
          "O serviço Push aceitou o teste. Confira a notificação neste aparelho.",
        );
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Falha ao configurar Web Push.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="b-settings">
      <h2>Preferências de notificações</h2>
      <p className="b-secondary-copy">
        Horários em America/Sao_Paulo. O servidor verifica a cada 15 minutos,
        mesmo com o app fechado.
      </p>
      {membership?.role !== "finance" && (
        <SaveForm
          hideCancel
          label="Salvar preferências"
          onClose={() => {}}
          onSave={async () => {
            if (!membership)
              throw new Error("Conecte o Supabase e entre na sua conta.");
            const values = offsets.split(",").map((s) => Number(s.trim()));
            if (
              values.some((v) => !Number.isInteger(v) || v < -31 || v > 31) ||
              values.length < 1 ||
              values.length > 12
            )
              throw new Error(
                "Informe até 12 intervalos inteiros entre -31 e 31, separados por vírgula.",
              );
            const { error } = await db()
              .from("billing_notification_settings")
              .upsert({
                ...prefs,
                offsets: [...new Set(values)],
                organization_id: membership.organization_id,
              });
            if (error) throw error;
          }}
        >
          <label className="b-check">
            <input
              type="checkbox"
              checked={prefs.enabled}
              onChange={(e) =>
                setPrefs({ ...prefs, enabled: e.target.checked })
              }
            />
            Lembretes internos ativados
          </label>
          <label className="b-check">
            <input
              type="checkbox"
              checked={prefs.push_enabled}
              onChange={(e) =>
                setPrefs({ ...prefs, push_enabled: e.target.checked })
              }
            />
            Enviar lembretes Web Push
          </label>
          <TextField
            label="Horário dos lembretes"
            type="time"
            value={prefs.time_local.slice(0, 5)}
            onChange={(v) => setPrefs({ ...prefs, time_local: v })}
            required
          />
          <TextField
            label="Intervalos (dias)"
            value={offsets}
            onChange={setOffsets}
            hint="3, 1, 0 = antes e no vencimento. -1, -3, -7 = após o vencimento."
            required
          />
        </SaveForm>
      )}
      <div className="b-detail-actions">
        <Button disabled={busy} onClick={() => void push("enable")}>
          <BellRing />
          Ativar neste aparelho
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void push("test")}
        >
          Testar notificação
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => void push("disable")}
        >
          Desativar aparelho
        </Button>
      </div>
      <p className="b-hint">
        Permissão:{" "}
        {permission === "granted"
          ? "concedida"
          : permission === "denied"
            ? "bloqueada"
            : permission === "unsupported"
              ? "indisponível"
              : "não solicitada"}
        . A entrega depende da permissão do aparelho e da ativação do
        agendamento no Supabase.
      </p>
      {error && (
        <p className="b-error mt-4" role="alert">
          {error}
        </p>
      )}
      <div className="b-subheading">
        <h2>Instalar o MTS Control</h2>
        <Button
          variant="outline"
          onClick={() => {
            if (install)
              void install.prompt().then(() => setInstall(undefined));
            else setInstructions(!instructions);
          }}
        >
          <Download />
          Instalar app
        </Button>
      </div>
      {instructions && (
        <p className="b-paper-note">
          No iPhone: abra no Safari, toque em Compartilhar e em Adicionar à Tela
          de Início. Depois, abra o app instalado e ative as notificações. No
          Android ou computador, use “Instalar aplicativo” no menu do navegador.
          O app precisa de internet para acessar seus registros.
        </p>
      )}
    </div>
  );
}
export default function NotificationsPage() {
  const { data, save } = useWorkspace();
  const [filter, setFilter] = useState("Não lidas");
  const rows = live(data.notifications).filter(
    (r) => filter === "Todas" || r.status === "Não lida",
  );
  return (
    <>
      <PageHeading
        title="Notificações"
        description="Lembretes para acompanhar cada vencimento."
      />
      <section className="b-panel">
        <div className="b-panel-head">
          <div className="b-tabs">
            {["Não lidas", "Todas"].map((t) => (
              <button
                key={t}
                aria-pressed={filter === t}
                onClick={() => setFilter(t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        {rows.length ? (
          <div className="b-notifications">
            {rows.map((r) => {
              const url = String(r.details.url || "/");
              return (
                <article className="b-notification" key={r.id}>
                  <Bell />
                  <div>
                    <strong>{r.name}</strong>
                    <small>
                      {dateLabel(r.created_at)} · {r.status}
                    </small>
                    <Link
                      className="b-link"
                      to={
                        /^\/(cobrancas-mensais|cobrancas-avulsas)(\?|$)/.test(
                          url,
                        )
                          ? url
                          : "/"
                      }
                    >
                      Abrir cobrança
                    </Link>
                  </div>
                  {r.status === "Não lida" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void save(
                          "notifications",
                          { status: "Lida" },
                          r.id,
                        ).catch((e) => toast.error(e.message))
                      }
                    >
                      <Check />
                      Marcar lida
                    </Button>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <Empty
            title="Tudo em dia por aqui."
            description="Os lembretes de vencimento aparecerão nesta central."
          />
        )}
      </section>
      <section className="b-panel p-5 mt-6">
        <NotificationPreferences />
      </section>
    </>
  );
}
