import { lazy, Suspense, useEffect, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useLocation,
  Navigate,
} from "react-router-dom";
import { Toaster } from "sonner";
import { WorkspaceProvider } from "@/hooks/workspace-provider";
import { useWorkspace } from "@/hooks/use-workspace";
import { AppShell } from "@/components/app-shell";
import { Loading, EmptyState } from "@/components/shared";
import { modules } from "@/lib/modules";
import { Auth } from "@/features/auth";
import { db, configured } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { MfaChallenge } from "@/features/auth";
const Dashboard = lazy(() =>
  import("@/features/dashboard").then((m) => ({ default: m.Dashboard })),
);
const Records = lazy(() =>
  import("@/features/records").then((m) => ({ default: m.Records })),
);
const Assistant = lazy(() =>
  import("@/features/assistant").then((m) => ({ default: m.AssistantPage })),
);
const Files = lazy(() =>
  import("@/features/files").then((m) => ({ default: m.FilesPage })),
);
const Settings = lazy(() =>
  import("@/features/administration").then((m) => ({
    default: m.SettingsPage,
  })),
);
const Security = lazy(() =>
  import("@/features/administration").then((m) => ({
    default: m.SecurityPage,
  })),
);
const Users = lazy(() =>
  import("@/features/administration").then((m) => ({ default: m.UsersPage })),
);
const Notifications = lazy(() =>
  import("@/features/administration").then((m) => ({
    default: m.NotificationsPage,
  })),
);
const PublicProposal = lazy(() =>
  import("@/features/public-proposal").then((m) => ({
    default: m.PublicProposalPage,
  })),
);
function Application() {
  const { pathname } = useLocation();
  const { session, authLoading, membership, loading, error } = useWorkspace(),
    [assurance, setAssurance] = useState<{
      userId: string;
      level: "ok" | "mfa";
    }>();
  const aal = !session
    ? "ok"
    : assurance?.userId === session.user.id
      ? assurance.level
      : "loading";
  useEffect(() => {
    if (!session) return;
    let active = true;
    db()
      .auth.mfa.getAuthenticatorAssuranceLevel()
      .then(({ data, error }) => {
        if (active)
          setAssurance({
            userId: session.user.id,
            level: error
              ? "mfa"
              : data?.nextLevel === "aal2" && data.currentLevel !== "aal2"
                ? "mfa"
                : "ok",
          });
      });
    return () => {
      active = false;
    };
  }, [session]);
  if (authLoading || aal === "loading")
    return (
      <div className="boot-loading">
        <img src="/mts-arts.png" width="90" height="90" alt="MTS ARTS" />
        <p>Preparando seu workspace…</p>
      </div>
    );
  if (
    !session &&
    (configured ||
      import.meta.env.PROD ||
      ["/login", "/admin"].includes(pathname))
  )
    return <Auth />;
  if (aal === "mfa") return <MfaChallenge />;
  if (session && !membership && !loading)
    return (
      <div className="setup-screen">
        <EmptyState
          title="Seu workspace está quase pronto."
          description={
            error ||
            "Seu usuário ainda não está vinculado a uma organização. O administrador deve criar o vínculo seguro seguindo o README."
          }
        />
        <Button variant="outline" onClick={() => void db().auth.signOut()}>
          Sair da conta
        </Button>
      </div>
    );
  const allowFinance =
      !membership || ["admin", "finance"].includes(membership.role),
    allowAdmin = !membership || membership.role === "admin";
  return (
    <AppShell>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/admin" element={<Navigate to="/" replace />} />
          <Route
            path="/"
            element={
              allowFinance ? (
                <Dashboard />
              ) : (
                <Records module={modules.find((m) => m.key === "projetos")!} />
              )
            }
          />
          {allowFinance && (
            <>
              <Route
                path="/financeiro"
                element={<Dashboard mode="finance" />}
              />
              <Route
                path="/relatorios"
                element={<Dashboard mode="reports" />}
              />
            </>
          )}
          {modules
            .filter(
              (m) =>
                !membership || !m.roles || m.roles.includes(membership.role),
            )
            .map((m) => (
              <Route
                key={m.key}
                path={`/${m.key}`}
                element={<Records key={m.key} module={m} />}
              />
            ))}
          <Route path="/arquivos" element={<Files />} />
          <Route path="/ai" element={<Assistant />} />
          <Route path="/notificacoes" element={<Notifications />} />
          <Route path="/seguranca" element={<Security />} />
          {allowAdmin && (
            <>
              <Route path="/configuracoes" element={<Settings />} />
              <Route path="/usuarios" element={<Users />} />
            </>
          )}
          <Route
            path="*"
            element={
              <div className="not-found">
                <EmptyState
                  title="Este caminho não está disponível."
                  description="A página pode não existir ou seu perfil não tem acesso."
                />
                <Button asChild>
                  <Link to="/">Voltar ao início</Link>
                </Button>
              </div>
            }
          />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <WorkspaceProvider>
        <Routes>
          <Route
            path="/proposta/:token"
            element={
              <Suspense fallback={<Loading />}>
                <PublicProposal />
              </Suspense>
            }
          />
          <Route path="*" element={<Application />} />
        </Routes>
        <Toaster position="bottom-right" richColors closeButton />
      </WorkspaceProvider>
    </BrowserRouter>
  );
}
