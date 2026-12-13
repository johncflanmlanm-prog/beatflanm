import { createClient, type SupabaseClientOptions } from "@supabase/supabase-js";

import type { Database } from "./types";

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    if (
      isNewSupabaseApiKey(supabaseKey) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
      headers.delete("Authorization");
    }

    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

export function getSupabaseConfig() {
  const runtimeEnv = typeof process === "undefined" ? {} : process.env;
  const url =
    import.meta.env["VITE_SUPABASE_URL"] ||
    runtimeEnv["SUPABASE_URL"] ||
    runtimeEnv["VITE_SUPABASE_URL"];
  const anonKey =
    import.meta.env["VITE_SUPABASE_ANON_KEY"] ||
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
    runtimeEnv["SUPABASE_ANON_KEY"] ||
    runtimeEnv["SUPABASE_PUBLISHABLE_KEY"] ||
    runtimeEnv["VITE_SUPABASE_ANON_KEY"] ||
    runtimeEnv["VITE_SUPABASE_PUBLISHABLE_KEY"];

  if (!url || !anonKey) {
    const missing = [
      ...(!url ? ["VITE_SUPABASE_URL (or SUPABASE_URL for server rendering)"] : []),
      ...(!anonKey
        ? ["VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY for existing installations)"]
        : []),
    ];
    const message = `Missing Supabase environment variable(s): ${missing.join(", ")}.`;
    console.error(`[Supabase] ${message}`);
    throw new Error(message);
  }

  return { url, anonKey };
}

export function createPublicSupabaseClient(options: SupabaseClientOptions<"public"> = {}) {
  const { url, anonKey } = getSupabaseConfig();

  return createClient<Database>(url, anonKey, {
    ...options,
    global: {
      ...options.global,
      fetch: createSupabaseFetch(anonKey),
    },
  });
}
