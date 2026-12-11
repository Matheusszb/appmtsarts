import { createClient } from "npm:@supabase/supabase-js@2.120.0";
export const origin =
  Deno.env.get("ALLOWED_ORIGIN") ?? "https://control.mtsarts.com.br";
export const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  Vary: "Origin",
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });
export function preflight(req: Request) {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST")
    return json({ error: "Método não permitido" }, 405);
  if (req.headers.get("origin") && req.headers.get("origin") !== origin)
    return json({ error: "Origem não permitida" }, 403);
  return null;
}
export function client(req: Request) {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    {
      global: {
        headers: { Authorization: req.headers.get("Authorization") ?? "" },
      },
      auth: { persistSession: false },
    },
  );
}
export function admin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );
}
export async function requireMember(
  req: Request,
  org: string,
  roles?: string[],
) {
  const db = client(req);
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user) throw new Error("Não autenticado");
  const { data: member, error: e } = await db
    .from("organization_members")
    .select("role")
    .eq("organization_id", org)
    .eq("user_id", user.id)
    .single();
  if (e || !member || (roles && !roles.includes(member.role)))
    throw new Error("Acesso negado");
  return { db, user, role: member.role };
}
