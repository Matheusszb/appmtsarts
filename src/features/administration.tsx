import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ShieldCheck,
  Database,
  KeyRound,
  Download,
  Bell,
  UserRound,
  LoaderCircle,
  Save,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Panel, EmptyState } from "@/components/shared";
import { db, configured } from "@/lib/supabase";
import { useWorkspace } from "@/hooks/use-workspace";
import { dateLabel, download, today } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
export function SettingsPage() {
  const { data, save, membership } = useWorkspace(),
    company = data.company_settings?.[0],
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Do seu jeito. No seu controle.</h1>
          <p>Dados da empresa, preferências e integrações.</p>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav">
          <a href="#company">Sua empresa</a>
          <a href="#integrations">Integrações</a>
          <Link to="/usuarios">Usuários e permissões</Link>
          <Link to="/seguranca">Segurança</Link>
        </nav>
        <div className="settings-content">
          <Panel
            title="Sua empresa"
            description="Informações utilizadas em propostas e mensagens."
          >
            <form
              id="company"
              key={company?.updated_at}
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                try {
                  const fd = new FormData(e.currentTarget);
                  await save(
                    "company_settings",
                    {
                      name: String(fd.get("name")),
                      email: String(fd.get("email")),
                      phone: String(fd.get("phone")),
                      status: "Ativo",
                      details: {
                        pix: String(fd.get("pix")),
                        document: String(fd.get("document")),
                        website: String(fd.get("website")),
                        address: String(fd.get("address")),
                        deposit_percent: Number(fd.get("deposit_percent")),
                        message_template: String(fd.get("message_template")),
                      },
                    },
                    company?.id,
                  );
                  toast.success("Configurações salvas.");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <FieldGroup className="form-grid">
                {[
                  ["name", "Nome da empresa", company?.name ?? "MTS ARTS"],
                  ["document", "CPF / CNPJ", company?.details.document ?? ""],
                  ["email", "E-mail", company?.email ?? ""],
                  ["phone", "WhatsApp", company?.phone ?? ""],
                  ["pix", "Chave Pix", company?.details.pix ?? ""],
                  [
                    "website",
                    "Site",
                    company?.details.website ?? "https://mtsarts.com.br",
                  ],
                  ["address", "Endereço", company?.details.address ?? ""],
                  [
                    "deposit_percent",
                    "Entrada padrão (%)",
                    company?.details.deposit_percent ?? 40,
                  ],
                ].map(([key, label, value]) => (
                  <Field key={String(key)}>
                    <FieldLabel htmlFor={String(key)}>{label}</FieldLabel>
                    <Input
                      name={String(key)}
                      id={String(key)}
                      defaultValue={String(value)}
                      type={
                        key === "email"
                          ? "email"
                          : key === "deposit_percent"
                            ? "number"
                            : "text"
                      }
                      min={0}
                      max={100}
                      required={key === "name"}
                    />
                  </Field>
                ))}
                <Field className="field-full">
                  <FieldLabel htmlFor="message_template">
                    Modelo de mensagem de cobrança
                  </FieldLabel>
                  <Textarea
                    id="message_template"
                    name="message_template"
                    defaultValue={String(
                      company?.details.message_template ??
                        "Olá, {cliente}! Seu pagamento de {servico}, no valor de {valor}, vence em {vencimento}. Chave Pix: {pix}. MTS ARTS",
                    )}
                  />
                </Field>
              </FieldGroup>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="dialog-actions">
                <Button disabled={busy}>
                  {busy ? <LoaderCircle className="animate-spin" /> : <Save />}
                  Salvar configurações
                </Button>
              </div>
            </form>
          </Panel>
          <section id="integrations">
            <Panel
              title="Integrações"
              description="Status real de cada conexão. Segredos pertencem ao backend."
            >
              <div className="integration-row">
                <span className="integration-icon">
                  <Database />
                </span>
                <div>
                  <strong>Supabase</strong>
                  <p>PostgreSQL · Auth · Storage</p>
                </div>
                <span
                  className={
                    configured ? "integration-good" : "integration-pending"
                  }
                >
                  {configured ? "Configurado" : "Aguardando configuração"}
                </span>
              </div>
              {!configured && (
                <div className="setup-instructions">
                  <p>
                    Defina a URL e a chave pública do projeto no arquivo
                    .env.local. Aplique a migration e vincule seu usuário à
                    organização antes de entrar.
                  </p>
                  <code>
                    VITE_SUPABASE_URL
                    <br />
                    VITE_SUPABASE_PUBLISHABLE_KEY
                  </code>
                  <p>
                    As instruções completas estão no README do projeto. Nenhuma
                    chave administrativa deve usar o prefixo VITE_.
                  </p>
                </div>
              )}
              {[
                [
                  "Gemini · MTS AI",
                  "Configurar secret GEMINI_API_KEY e publicar Edge Function",
                ],
                [
                  "WhatsApp Business API",
                  "Integração automática opcional. Compartilhamento manual disponível.",
                ],
                ["Web Push", "Depende de VAPID e serviço de envio no backend."],
                [
                  "Google Calendar · Meta · Google Ads",
                  "Integrações futuras. Registros manuais disponíveis.",
                ],
              ].map(([name, desc]) => (
                <div className="integration-row" key={name}>
                  <span className="integration-icon">
                    <KeyRound />
                  </span>
                  <div>
                    <strong>{name}</strong>
                    <p>{desc}</p>
                  </div>
                  <span className="integration-pending">Não verificado</span>
                </div>
              ))}
            </Panel>
          </section>
          <Panel
            title="Exportar dados"
            description="Cópia dos registros que seu perfil pode consultar."
          >
            <p className="panel-copy">
              O arquivo pode conter dados pessoais e financeiros. Armazene-o em
              um local privado. A exportação respeita o limite carregado de
              1.000 registros por área; backups completos devem usar o
              procedimento do README.
            </p>
            <Button
              variant="outline"
              disabled={!membership}
              onClick={() => {
                download(
                  `mts-export-${today()}.json`,
                  JSON.stringify(
                    {
                      exported_at: new Date().toISOString(),
                      organization_id: membership?.organization_id,
                      data,
                    },
                    null,
                    2,
                  ),
                  "application/json",
                );
                toast.success("Dados exportados.");
              }}
            >
              <Download />
              Exportar JSON
            </Button>
          </Panel>
        </div>
      </div>
    </>
  );
}
export function SecurityPage() {
  const { data } = useWorkspace(),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [factor, setFactor] = useState<{
      id: string;
      qr: string;
      secret: string;
    }>(),
    [code, setCode] = useState(""),
    [factors, setFactors] = useState<{ id: string; friendly_name?: string }[]>(
      [],
    );
  useEffect(() => {
    if (configured)
      db()
        .auth.mfa.listFactors()
        .then(({ data }) => setFactors(data?.totp ?? []));
  }, []);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Segurança, em primeiro lugar.</h1>
          <p>Sua conta, seus acessos e o histórico de atividades.</p>
        </div>
      </div>
      <div className="security-grid">
        <Panel
          title="Alterar senha"
          description="Use uma senha exclusiva com pelo menos 12 caracteres."
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const { error } = await db().auth.updateUser({ password });
                if (error) throw error;
                toast.success("Senha atualizada.");
                setPassword("");
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field>
              <FieldLabel htmlFor="new-password">Nova senha</FieldLabel>
              <Input
                type="password"
                id="new-password"
                minLength={12}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </Field>
            <Button className="mt-5" disabled={busy}>
              <Lock />
              Atualizar senha
            </Button>
          </form>
        </Panel>
        <Panel
          title="Autenticação em duas etapas"
          description="Proteja a conta com um aplicativo autenticador."
        >
          {factors.length ? (
            <div>
              <p>
                <ShieldCheck /> Segundo fator cadastrado.
              </p>
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    const { error } = await db().auth.mfa.unenroll({
                      factorId: factors[0].id,
                    });
                    if (error) throw error;
                    setFactors([]);
                    toast.success("Segundo fator removido.");
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
              >
                Remover segundo fator
              </Button>
            </div>
          ) : (
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const { data, error } = await db().auth.mfa.enroll({
                    factorType: "totp",
                    friendlyName: "MTS CONTROL",
                  });
                  if (error) throw error;
                  setFactor({
                    id: data.id,
                    qr: data.totp.qr_code,
                    secret: data.totp.secret,
                  });
                } catch (e) {
                  toast.error((e as Error).message);
                }
              }}
            >
              <ShieldCheck />
              Configurar autenticador
            </Button>
          )}
        </Panel>
      </div>
      <Panel
        title="Registro de atividades"
        description="Histórico imutável das operações no banco."
      >
        <div className="activity-list">
          {(data.audit_logs ?? []).slice(0, 30).map((r) => (
            <div key={r.id}>
              <span className="activity-dot" />
              <strong>
                {String((r as unknown as { entity: string }).entity)}
              </strong>
              <span>{String((r as unknown as { action: string }).action)}</span>
              <small>{dateLabel(r.created_at)}</small>
            </div>
          ))}
        </div>
        {!data.audit_logs?.length && (
          <EmptyState
            title="Seu histórico começa aqui."
            description="As operações autenticadas serão registradas automaticamente."
            icon={ShieldCheck}
          />
        )}
      </Panel>
      {factor && (
        <Dialog open onOpenChange={(v) => !v && setFactor(undefined)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Conectar autenticador</DialogTitle>
              <DialogDescription>
                Escaneie o QR Code e informe o código gerado pelo seu
                aplicativo.
              </DialogDescription>
            </DialogHeader>
            <img
              src={factor.qr}
              width="180"
              height="180"
              alt="QR Code para cadastrar autenticador"
            />
            <code className="mfa-secret">{factor.secret}</code>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const { error } = await db().auth.mfa.challengeAndVerify({
                    factorId: factor.id,
                    code,
                  });
                  if (error) throw error;
                  setFactors([{ id: factor.id }]);
                  setFactor(undefined);
                  toast.success("Segundo fator ativado.");
                } catch (e) {
                  toast.error((e as Error).message);
                }
              }}
            >
              <Input
                aria-label="Código do autenticador"
                pattern="[0-9]{6}"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
              <Button className="mt-4">Verificar e ativar</Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
export function UsersPage() {
  const { membership, session, refresh } = useWorkspace(),
    [members, setMembers] = useState<{ user_id: string; role: string }[]>([]);
  useEffect(() => {
    if (membership)
      db()
        .from("organization_members")
        .select("user_id,role")
        .eq("organization_id", membership.organization_id)
        .then(({ data, error }) => {
          if (error) toast.error(error.message);
          setMembers(data ?? []);
        });
  }, [membership]);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Pessoas e permissões.</h1>
          <p>Acesso privado, de acordo com cada responsabilidade.</p>
        </div>
      </div>
      <Panel
        title="Membros da organização"
        description="Convites privados por e-mail. Não há cadastro público."
      >
        {members.length ? (
          <div className="member-list">
            {members.map((m) => (
              <div key={m.user_id}>
                <UserRound />
                <span>
                  {m.user_id === session?.user.id ? "Você" : m.user_id}
                </span>
                <select
                  aria-label={`Perfil do membro ${m.user_id}`}
                  value={m.role}
                  onChange={async (e) => {
                    try {
                      const { error } = await db().rpc("set_member_role", {
                        p_org: membership?.organization_id,
                        p_user: m.user_id,
                        p_role: e.target.value,
                      });
                      if (error) throw error;
                      await refresh();
                      toast.success("Permissão atualizada.");
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                >
                  {[
                    "admin",
                    "finance",
                    "sales",
                    "designer",
                    "developer",
                    "member",
                  ].map((role) => (
                    <option key={role}>{role}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Sua equipe, com o acesso certo."
            description="Configure o Supabase e vincule o proprietário para começar."
            icon={UserRound}
          />
        )}
        <div className="permission-grid">
          {[
            ["admin", "Administração completa"],
            ["finance", "Financeiro, cobranças e recebimentos"],
            ["sales", "CRM, clientes, propostas e contratos"],
            ["designer", "Produção, projetos, tarefas e arquivos"],
            ["developer", "Produção e gestão digital"],
            ["member", "Operação e colaboração"],
          ].map(([role, label]) => (
            <div key={role}>
              <strong>{role}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <p className="panel-copy">
          As permissões são verificadas no banco. A organização precisa manter
          pelo menos um administrador.
        </p>
        <InviteMember />
      </Panel>
    </>
  );
}
function InviteMember() {
  const { membership, refresh } = useWorkspace(),
    [email, setEmail] = useState(""),
    [role, setRole] = useState("member"),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="invite-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          if (!membership)
            throw new Error("Conecte o Supabase e entre para convidar.");
          const { data, error } = await db().functions.invoke("manage-users", {
            body: { email, role, organization_id: membership.organization_id },
          });
          if (error || data?.error)
            throw new Error(
              data?.error ??
                "Publique a Edge Function manage-users e configure o envio de e-mail.",
            );
          setEmail("");
          await refresh();
          toast.success("Convite enviado por e-mail.");
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <FieldGroup className="form-grid">
        <Field>
          <FieldLabel htmlFor="invite-email">E-mail do novo membro</FieldLabel>
          <Input
            id="invite-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="invite-role">Perfil de acesso</FieldLabel>
          <select
            id="invite-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            {[
              "admin",
              "finance",
              "sales",
              "designer",
              "developer",
              "member",
            ].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
      </FieldGroup>
      <Button className="mt-4" disabled={busy}>
        {busy ? <LoaderCircle className="animate-spin" /> : <UserRound />}Enviar
        convite
      </Button>
    </form>
  );
}
export function NotificationsPage() {
  const { data, save } = useWorkspace(),
    [permission, setPermission] = useState(
      typeof Notification === "undefined"
        ? "unsupported"
        : Notification.permission,
    );
  const due = [
    ...(data.notifications ?? []).filter((r) => r.status !== "Lida"),
    ...(data.accounts_receivable ?? []),
    ...(data.accounts_payable ?? []),
    ...(data.domains ?? []),
    ...(data.projects ?? []),
  ].filter(
    (r) =>
      !r.deleted_at &&
      r.due_date &&
      r.due_date <= today() &&
      !["Pago", "Cancelado", "Finalizado"].includes(r.status),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>O que merece sua atenção.</h1>
          <p>
            Vencimentos e entregas acompanhados a partir dos seus registros.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={permission !== "default"}
          onClick={async () => {
            const result = await Notification.requestPermission();
            setPermission(result);
            toast.info(
              result === "granted"
                ? "Permissão concedida. O envio em segundo plano depende da configuração Web Push."
                : "Permissão não concedida.",
            );
          }}
        >
          <Bell />
          {permission === "granted"
            ? "Permissão concedida"
            : permission === "unsupported"
              ? "Navegador sem suporte"
              : "Permitir notificações"}
        </Button>
      </div>
      <Panel title="Pendências e lembretes">
        {due.length ? (
          due.map((r) => (
            <div className="notification-item" key={r.id}>
              <Bell />
              <div>
                <strong>{r.name}</strong>
                <p>Vencimento / entrega: {dateLabel(r.due_date)}</p>
              </div>
              {data.notifications?.some((n) => n.id === r.id) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void save("notifications", { status: "Lida" }, r.id).catch(
                      (e) => toast.error(e.message),
                    )
                  }
                >
                  Marcar como lida
                </Button>
              )}
            </div>
          ))
        ) : (
          <EmptyState
            title="Uma operação mais tranquila."
            description="Alertas de vencimentos e entregas aparecerão aqui, com base nos seus dados."
            icon={Bell}
          />
        )}
      </Panel>
    </>
  );
}
