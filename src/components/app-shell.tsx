import { useEffect, useState, useRef, type ReactNode } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import {
  Home,
  Wallet,
  Users,
  CalendarDays,
  Receipt,
  Files,
  Bell,
  Settings,
  Menu,
  X,
  LogOut,
  Moon,
  Sun,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/hooks/use-workspace";
import { configured, db } from "@/lib/supabase";
import { toast } from "sonner";
import "@/billing.css";
const nav = [
  ["/", "Visão geral", Home],
  ["/financeiro", "Financeiro", Wallet],
  ["/clientes", "Clientes", Users],
  ["/cobrancas-mensais", "Cobranças mensais", CalendarDays],
  ["/cobrancas-avulsas", "Cobranças avulsas", Receipt],
  ["/documentos", "Central de documentos", Files],
  ["/notificacoes", "Notificações", Bell],
  ["/configuracoes", "Configurações", Settings],
] as const;
export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation(),
    { error, loading, refresh, session, membership, data } = useWorkspace();
  const [open, setOpen] = useState(false),
    [theme, setTheme] = useState(
      () => localStorage.getItem("mts-theme") || "dark",
    );
  const menu = useRef<HTMLElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const returnFocus = trigger.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const first = menu.current?.querySelector<HTMLElement>("a");
    first?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusable = Array.from(
        menu.current?.querySelectorAll<HTMLElement>(
          "a,button:not(:disabled)",
        ) || [],
      ).filter((el) => el.getClientRects().length > 0);
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && index <= 0) {
        e.preventDefault();
        focusable.at(-1)?.focus();
      } else if (!e.shiftKey && index === focusable.length - 1) {
        e.preventDefault();
        focusable[0]?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", trap);
      returnFocus?.focus();
    };
  }, [open]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("mts-theme", theme);
  }, [theme]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", fn);
    return () => document.removeEventListener("keydown", fn);
  }, []);
  const unread = (data.notifications || []).filter(
    (n) => !n.deleted_at && n.status === "Não lida",
  ).length;
  const current = nav.find((n) => n[0] === pathname)?.[1] || "MTS Control";
  return (
    <div className="billing-app">
      <a className="skip-link" href="#main-content">
        Ir para o conteúdo
      </a>
      {open && (
        <button
          className="b-backdrop"
          aria-label="Fechar menu"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        ref={menu}
        className={`b-sidebar ${open ? "is-open" : ""}`}
        aria-label="Menu principal"
      >
        <Link to="/" className="b-brand" onClick={() => setOpen(false)}>
          <img src="/mts-arts.png" width="100" height="70" alt="MTS ARTS" />
          <span>
            MTS
            <br />
            CONTROL
          </span>
        </Link>
        <Button
          className="b-mobile-close"
          variant="ghost"
          size="icon"
          aria-label="Fechar menu"
          onClick={() => setOpen(false)}
        >
          <X />
        </Button>
        <nav aria-label="Navegação principal">
          {nav
            .filter(
              ([path]) =>
                path !== "/financeiro" ||
                !membership ||
                ["admin", "finance"].includes(membership.role),
            )
            .map(([path, label, Icon]) => (
              <NavLink
                key={path}
                to={path}
                end={path === "/"}
                onClick={() => setOpen(false)}
              >
                <Icon />
                <span>{label}</span>
                {path === "/notificacoes" && unread > 0 && (
                  <span className="b-unread">{unread}</span>
                )}
              </NavLink>
            ))}
        </nav>
        <div className="b-profile">
          <ShieldCheck />
          <div>
            <strong>{session ? "Minha conta" : "MTS ARTS"}</strong>
            <small>
              {membership?.role === "admin"
                ? "Administrador"
                : "Painel privado"}
            </small>
          </div>
          {session && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sair da conta"
              onClick={() =>
                void db()
                  .auth.signOut()
                  .catch((e) => toast.error(e.message))
              }
            >
              <LogOut />
            </Button>
          )}
        </div>
      </aside>
      <div className="b-main-wrap" inert={open}>
        <header className="b-topbar">
          <Button
            variant="ghost"
            size="icon"
            className="b-menu"
            ref={trigger}
            aria-label="Abrir menu"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Menu />
          </Button>
          <span className="b-breadcrumb">
            MTS ARTS <span>/</span> <strong>{current}</strong>
          </span>
          <div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Atualizar dados"
              disabled={loading || !session}
              onClick={() => void refresh()}
            >
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={
                theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"
              }
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Moon /> : <Sun />}
            </Button>
            <Button asChild variant="ghost" size="icon">
              <Link
                to="/notificacoes"
                aria-label={`Notificações${unread ? `, ${unread} não lidas` : ""}`}
              >
                <Bell />
                {unread > 0 && <i className="b-dot" />}
              </Link>
            </Button>
          </div>
        </header>
        <main id="main-content" className="b-main" tabIndex={-1}>
          {!configured && (
            <div className="b-notice">
              <ShieldCheck />
              <p>Conecte o Supabase para acessar seus dados.</p>
              <Link to="/configuracoes">Como conectar</Link>
            </div>
          )}
          {error && (
            <div role="alert" className="b-error">
              {error}
            </div>
          )}
          {children}
          <footer className="b-footer">
            Ambiente privado <span>•</span> America/Sao_Paulo
          </footer>
        </main>
      </div>
    </div>
  );
}
