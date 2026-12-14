import {
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { db, supabase, configured } from "@/lib/supabase";
import { modules } from "@/lib/modules";
import type { Membership, RecordData } from "@/lib/types";
import { toast } from "sonner";
import { WorkspaceContext as Context } from "./workspace-context";

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const sessionUser = useRef<string | undefined>(undefined);
  const refreshVersion = useRef(0);
  const [session, setSession] = useState<Session | null>(null),
    [authLoading, setAuthLoading] = useState(configured),
    [membership, setMembership] = useState<Membership | null>(null);
  const [data, setData] = useState<Record<string, RecordData[]>>({}),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      if (sessionUser.current !== s?.user.id) {
        refreshVersion.current++;
        setData({});
        setMembership(null);
      }
      sessionUser.current = s?.user.id;
      setSession(s);
      setAuthLoading(false);
      if (!s) {
        setData({});
        setMembership(null);
      }
    });
    supabase.auth.getSession().then(({ data, error }) => {
      sessionUser.current = data.session?.user.id;
      setSession(data.session);
      setAuthLoading(false);
      if (error) setError(error.message);
    });
    return () => subscription.unsubscribe();
  }, []);
  const refresh = useCallback(async () => {
    if (!session) return;
    const version = ++refreshVersion.current;
    setLoading(true);
    setError("");
    try {
      const { data: members, error: e } = await db()
        .from("organization_members")
        .select("organization_id,role,organizations(name)")
        .eq("user_id", session.user.id)
        .limit(1)
        .maybeSingle();
      if (e) throw e;
      if (
        sessionUser.current !== session.user.id ||
        refreshVersion.current !== version
      )
        return;
      if (!members) {
        setMembership(null);
        setData({});
        return;
      }
      const member = members as unknown as Membership;
      if (sessionUser.current !== session.user.id) return;
      setMembership(member);
      const tables = [
        "clients",
        "subscriptions",
        "accounts_receivable",
        "payments",
        "one_off_charges",
        "billing_documents",
        "company_settings",
        "notifications",
        "receipts",
        "proposals",
        "proposal_items",
        "contracts",
        "lead_activities",
        ...(member.role === "admin" ? ["audit_logs"] : []),
      ];
      const issues: string[] = [];
      if (["admin", "finance"].includes(member.role)) {
        const synced = await db().rpc("sync_billing", {
          p_org: member.organization_id,
        });
        if (synced.error)
          issues.push(
            "Atualize as migrations de cobranças no Supabase: " +
              synced.error.message,
          );
      }
      const results = await Promise.all(
        tables.map(async (table) => {
          const all: RecordData[] = [];
          for (let from = 0; ; from += 500) {
            const result = await db()
              .from(table)
              .select("*")
              .eq("organization_id", member.organization_id)
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .range(from, from + 499);
            if (result.error) {
              issues.push(`${table}: ${result.error.message}`);
              break;
            }
            all.push(...(result.data as RecordData[]));
            if (result.data.length < 500) break;
          }
          return [table, all] as const;
        }),
      );
      if (
        sessionUser.current === session.user.id &&
        refreshVersion.current === version
      ) {
        setData(Object.fromEntries(results));
        setError(issues.join(" · "));
      }
    } catch (e) {
      if (
        sessionUser.current !== session.user.id ||
        refreshVersion.current !== version
      )
        return;
      setError(
        e instanceof Error ? e.message : "Não foi possível carregar os dados.",
      );
    } finally {
      if (refreshVersion.current === version) setLoading(false);
    }
  }, [session]);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  const canWrite = (table: string) =>
    Boolean(
      membership &&
      (membership.role === "admin" ||
        [
          "files",
          "notifications",
          "project_tasks",
          "project_time_entries",
        ].includes(table) ||
        modules.some(
          (m) =>
            m.table === table &&
            (!m.roles || m.roles.includes(membership.role)),
        )),
    );
  const save = async (
    table: string,
    value: Partial<RecordData>,
    id?: string,
  ) => {
    if (!membership)
      throw new Error("Conecte o Supabase e entre na sua conta para salvar.");
    if (!canWrite(table))
      throw new Error("Seu perfil não permite esta alteração.");
    const query = id
      ? db()
          .from(table)
          .update(value)
          .eq("id", id)
          .eq("organization_id", membership.organization_id)
      : db()
          .from(table)
          .insert({ ...value, organization_id: membership.organization_id });
    const { data: rows, error } = await query.select("id");
    if (error) throw error;
    if (!rows?.length)
      throw new Error("Registro não encontrado ou acesso negado.");
    await refresh();
    return String(rows[0].id);
  };
  const archive = async (table: string, row: RecordData, restore = false) => {
    await save(
      table,
      { deleted_at: restore ? null : new Date().toISOString() },
      row.id,
    );
    toast.success(
      restore ? "Registro restaurado." : "Registro movido para a lixeira.",
    );
  };
  return (
    <Context.Provider
      value={{
        session,
        authLoading,
        loading,
        error,
        membership,
        data,
        refresh,
        save,
        archive,
        canWrite,
      }}
    >
      {children}
    </Context.Provider>
  );
}
