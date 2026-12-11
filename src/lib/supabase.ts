import { createClient } from "@supabase/supabase-js";
import { createSessionStorage } from "./session-storage";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
export const supabase = configured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: createSessionStorage(localStorage, sessionStorage),
      },
    })
  : null;
export function db() {
  if (!supabase)
    throw new Error("Configure o Supabase para acessar os dados da empresa.");
  return supabase;
}
