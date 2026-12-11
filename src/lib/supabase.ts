import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
export const supabase = configured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: {
          getItem: (k) => localStorage.getItem(k) ?? sessionStorage.getItem(k),
          setItem: (k, v) => {
            const persistent = localStorage.getItem("mts-remember") !== "false";
            (persistent ? sessionStorage : localStorage).removeItem(k);
            (persistent ? localStorage : sessionStorage).setItem(k, v);
          },
          removeItem: (k) => {
            localStorage.removeItem(k);
            sessionStorage.removeItem(k);
          },
        },
      },
    })
  : null;
export function db() {
  if (!supabase)
    throw new Error("Configure o Supabase para acessar os dados da empresa.");
  return supabase;
}
