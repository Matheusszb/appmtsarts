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
      if (!members) {
        setMembership(null);
        setData({});
        return;
      }
      const member = members as unknown as Membership;
      if (sessionUser.current !== session.user.id) return;
      setMembership(member);
      const tables = [
        ...new Set([
          ...modules
            .filter((m) => !m.roles || m.roles.includes(member.role))
            .map((m) => m.table),
          "files",
          "project_tasks",
          "project_time_entries",
          "company_settings",
          "notifications",
          ...(member.role === "admin" ? ["audit_logs"] : []),
          ...(["admin", "finance"].includes(member.role) ? ["receipts"] : []),
          ...(["admin", "sales"].includes(member.role)
            ? ["proposal_items"]
            : []),
        ]),
      ];
      const results = await Promise.all(
        tables.map(async (table) => {
          const { data: rows, error } = await db()
            .from(table)
            .select("*")
            .eq("organization_id", member.organization_id)
            .order("created_at", { ascending: false })
            .limit(1000);
          if (error) throw new Error(`${table}: ${error.message}`);
          return [table, rows] as const;
        }),
      );
      if (sessionUser.current === session.user.id)
        setData(Object.fromEntries(results));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível carregar os dados.",
      );
    } finally {
      setLoading(false);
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
