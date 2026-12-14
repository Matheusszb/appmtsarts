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

import { Auth } from "@/features/auth";
import { db, configured } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { MfaChallenge } from "@/features/auth";
const Billing = lazy(() => import("@/features/billing/pages"));
const Finance = lazy(() => import("@/features/billing/finance"));
const Documents = lazy(() => import("@/features/billing/documents"));
const Preferences = lazy(() => import("@/features/billing/settings"));
const Notifications = lazy(() => import("@/features/billing/notifications"));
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
    !membership || ["admin", "finance"].includes(membership.role);
  return (
    <AppShell>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/admin" element={<Navigate to="/" replace />} />
          {allowFinance && (
            <>
              <Route
                path="/"
                element={<Billing key="overview" mode="overview" />}
              />
              <Route
                path="/clientes"
                element={<Billing key="clients" mode="clients" />}
              />
              <Route
                path="/cobrancas-mensais"
                element={<Billing key="monthly" mode="monthly" />}
              />
              <Route
                path="/cobrancas-avulsas"
                element={<Billing key="oneoff" mode="oneoff" />}
              />
              <Route path="/documentos" element={<Documents />} />
              <Route path="/notificacoes" element={<Notifications />} />
              <Route path="/configuracoes" element={<Preferences />} />
              <Route
                path="/seguranca"
                element={<Navigate to="/configuracoes?aba=seguranca" replace />}
              />
              <Route
                path="/mensalidades"
                element={<Navigate to="/cobrancas-mensais" replace />}
              />
              <Route
                path="/sites"
                element={<Navigate to="/cobrancas-mensais" replace />}
              />
              <Route
                path="/receber"
                element={<Navigate to="/cobrancas-avulsas" replace />}
              />
              <Route path="/financeiro" element={<Finance />} />
              <Route
                path="/orcamentos"
                element={<Navigate to="/documentos" replace />}
              />
              <Route
                path="/contratos"
                element={<Navigate to="/documentos" replace />}
              />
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
