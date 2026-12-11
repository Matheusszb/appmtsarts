import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Contact,
  FileText,
  Layers,
  FolderKanban,
  CheckSquare,
  CalendarDays,
  Files,
  ChartNoAxesCombined,
  Wallet,
  CreditCard,
  Repeat,
  Globe,
  Sparkles,
  Settings,
  Bell,
  Search,
  ChevronRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Moon,
  Sun,
  Building2,
  LogOut,
  ShieldCheck,
  Target,
  Zap,
  Receipt,
  ArrowDownLeft,
  ArrowUpRight,
  Megaphone,
  MapPin,
  UserRound,
  Home,
  LockKeyhole,
  Activity,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { configured, db } from "@/lib/supabase";
import { modules } from "@/lib/modules";
import { toast } from "sonner";

type NavItem = [string, string, LucideIcon];
const currentYear = new Date().getFullYear();
const groups: { label: string; items: NavItem[]; extra?: NavItem[] }[] = [
  { label: "Visão geral", items: [["/", "Dashboard", LayoutDashboard]] },
  {
    label: "Comercial",
    items: [
      ["/crm", "CRM de vendas", Contact],
      ["/clientes", "Clientes", Users],
      ["/orcamentos", "Orçamentos", FileText],
      ["/servicos", "Serviços", Layers],
    ],
  },
  {
    label: "Produção",
    items: [
      ["/projetos", "Projetos", FolderKanban],
      ["/tarefas", "Tarefas", CheckSquare],
      ["/agenda", "Agenda", CalendarDays],
      ["/arquivos", "Arquivos", Files],
    ],
  },
  {
    label: "Financeiro",
    items: [
      ["/financeiro", "Visão financeira", ChartNoAxesCombined],
      ["/mensalidades", "Mensalidades", Repeat],
      ["/pagamentos", "Pagamentos", CreditCard],
    ],
    extra: [
      ["/receber", "Contas a receber", ArrowDownLeft],
      ["/pagar", "Contas a pagar", ArrowUpRight],
      ["/despesas", "Despesas", Wallet],
      ["/contratos", "Contratos e recibos", Receipt],
    ],
  },
  {
    label: "Digital",
    items: [["/sites", "Sites", Globe]],
    extra: [
      ["/dominios", "Domínios", Globe],
      ["/seo", "SEO e GEO", Search],
      ["/trafego", "Tráfego pago", Megaphone],
      ["/google", "Google Meu Negócio", MapPin],
    ],
  },
  {
    label: "Inteligência",
    items: [
      ["/ai", "MTS AI", Sparkles],
      ["/relatorios", "Relatórios", ChartNoAxesCombined],
    ],
    extra: [
      ["/automacoes", "Automações", Zap],
      ["/metas", "Metas", Target],
    ],
  },
];
const adminItems: NavItem[] = [
  ["/configuracoes", "Configurações", Settings],
  ["/usuarios", "Usuários", UserRound],
  ["/seguranca", "Segurança", ShieldCheck],
  ["/notificacoes", "Notificações", Bell],
];
export function AppShell({ children }: { children: React.ReactNode }) {
  const { session, membership, data } = useWorkspace(),
    [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [searchOpen, setSearchOpen] = useState(false),
    [query, setQuery] = useState(""),
    [theme, setTheme] = useState(
      () => localStorage.getItem("mts-theme") ?? "dark",
    ),
    [expanded, setExpanded] = useState<string[]>([]);
  const location = useLocation(),
    navigate = useNavigate();
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("mts-theme", theme);
  }, [theme]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === "Escape") setMobile(false);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  useEffect(() => {
    const title =
      [
        ...groups.flatMap((g) => [...g.items, ...(g.extra ?? [])]),
        ...adminItems,
      ].find((x) => x[0] === location.pathname)?.[1] ?? "Dashboard";
    document.title = `${title} · MTS CONTROL`;
    document.getElementById("main-content")?.focus();
  }, [location.pathname]);
  const title =
    [
      ...groups.flatMap((g) => [...g.items, ...(g.extra ?? [])]),
      ...adminItems,
    ].find((x) => x[0] === location.pathname)?.[1] ?? "Dashboard";
  const canSee = (path: string) => {
    if (!membership) return true;
    const m = modules.find((m) => `/${m.key}` === path);
    if (m?.roles) return m.roles.includes(membership.role);
    if (["/usuarios", "/configuracoes"].includes(path))
      return membership.role === "admin";
    if (["/financeiro", "/relatorios"].includes(path))
      return ["admin", "finance"].includes(membership.role);
    return true;
  };
  const link = ([path, label, Icon]: NavItem) => (
    <NavLink
      key={path}
      to={path}
      onClick={() => setMobile(false)}
      end
      title={collapsed ? label : undefined}
      className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
    >
      <Icon aria-hidden="true" />
      <span>{label}</span>
      {path === "/ai" && <span className="ai-dot" />}
    </NavLink>
  );
  const results = modules
    .filter((m) => canSee(`/${m.key}`))
    .flatMap((m) =>
      (data[m.table] ?? [])
        .filter(
          (r) =>
            !r.deleted_at &&
            r.name
              .toLocaleLowerCase("pt-BR")
              .includes(query.toLocaleLowerCase("pt-BR")),
        )
        .map((r) => ({ name: r.name, path: `/${m.key}`, label: m.title })),
    )
    .slice(0, 8);
  const navResults = groups
    .flatMap((g) => [...g.items, ...(g.extra ?? [])])
    .filter(
      ([p, n]) =>
        canSee(p) && n.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
    );
  return (
    <div className={`app ${collapsed ? "is-collapsed" : ""}`}>
      <a href="#main-content" className="skip-link">
        Pular para o conteúdo
      </a>
      {mobile && (
        <button
          className="sidebar-scrim"
          aria-label="Fechar menu"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        className={`sidebar ${mobile ? "mobile-open" : ""}`}
        aria-label="Menu principal"
      >
        <div className="brand">
          <img src="/mts-arts.png" width="58" height="58" alt="MTS ARTS" />
          <div>
            <strong>
              MTS<span>CONTROL</span>
            </strong>
            <small>Seu negócio, conectado.</small>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="mobile-close"
            aria-label="Fechar menu"
            onClick={() => setMobile(false)}
          >
            <X />
          </Button>
        </div>
        <div className="workspace-label">Workspace</div>
        <div className="workspace-selector">
          <Building2 />
          <span>{membership?.organizations?.name ?? "MTS ARTS"}</span>
          <LockKeyhole />
        </div>
        <nav className="sidebar-nav">
          {groups.map((g) => {
            const items = g.items.filter(([p]) => canSee(p)),
              extra = g.extra?.filter(([p]) => canSee(p));
            if (!items.length) return null;
            const open =
              expanded.includes(g.label) ||
              extra?.some(([p]) => p === location.pathname);
            return (
              <div className="nav-group" key={g.label}>
                <div className="nav-group-label">
                  <span>{g.label}</span>
                  {!!extra?.length && !collapsed && (
                    <button
                      aria-label={`${open ? "Recolher" : "Expandir"} ${g.label}`}
                      aria-expanded={open}
                      onClick={() =>
                        setExpanded(
                          open
                            ? expanded.filter((x) => x !== g.label)
                            : [...expanded, g.label],
                        )
                      }
                    >
                      <ChevronDown className={open ? "rotated" : ""} />
                    </button>
                  )}
                </div>
                {items.map(link)}
                {open && extra?.map(link)}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          {adminItems
            .filter(([p]) => canSee(p))
            .slice(0, 1)
            .map(link)}
          <div className="profile">
            <span className="avatar">MC</span>
            <div>
              <strong>
                {session?.user.user_metadata?.full_name ?? "Matheus Carvalho"}
              </strong>
              <small>
                {membership?.role === "admin"
                  ? "Administrador"
                  : (membership?.role ?? "Área privada")}
              </small>
            </div>
            {session && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Encerrar sessão"
                onClick={async () => {
                  const { error } = await db().auth.signOut();
                  if (error) toast.error(error.message);
                }}
              >
                <LogOut />
              </Button>
            )}
          </div>
        </div>
      </aside>
      <div className="app-content">
        <header className="topbar">
          <div className="breadcrumbs">
            <Button
              variant="ghost"
              size="icon"
              aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
              className="desktop-menu"
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Abrir menu"
              className="mobile-menu"
              onClick={() => setMobile(true)}
            >
              <Menu />
            </Button>
            <Home />
            <ChevronRight />
            <span>MTS ARTS</span>
            <span>/</span>
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <button
              className="global-search"
              aria-label="Abrir busca global"
              onClick={() => setSearchOpen(true)}
            >
              <Search />
              <span>Buscar no MTS Control...</span>
              <kbd>⌘ K</kbd>
            </button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={
                theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"
              }
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun /> : <Moon />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notificações"
              onClick={() => navigate("/notificacoes")}
            >
              <Bell />
            </Button>
            <span className="avatar small">MC</span>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {!configured && (
            <div className="connection-notice">
              <Activity />
              <span>
                Ambiente sem conexão. Configure o Supabase para acessar e salvar
                seus dados.
              </span>
              <NavLink to="/configuracoes">
                Configurar <ChevronRight />
              </NavLink>
            </div>
          )}
          {children}
          <footer>
            <span>
              <i /> Ambiente privado
            </span>
            <span>MTS CONTROL © {currentYear}</span>
          </footer>
        </main>
      </div>
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="search-dialog">
          <DialogHeader>
            <DialogTitle>Busca global</DialogTitle>
            <DialogDescription>
              Encontre clientes, projetos ou acesse uma área.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Buscar no sistema"
            placeholder="O que você está procurando?"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <div className="search-results">
            {query &&
              results.map((r) => (
                <button
                  key={r.path + r.name}
                  onClick={() => {
                    navigate(r.path);
                    setSearchOpen(false);
                  }}
                >
                  <Search />
                  <span>
                    {r.name}
                    <small>{r.label}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            {navResults.map(([path, label, Icon]) => (
              <button
                key={path}
                onClick={() => {
                  navigate(path);
                  setSearchOpen(false);
                }}
              >
                <Icon />
                <span>{label}</span>
                <ChevronRight />
              </button>
            ))}
            {!results.length && !navResults.length && (
              <p>Nenhum resultado para “{query}”.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
