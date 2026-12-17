import { createClient } from "@supabase/supabase-js";

if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
    throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before starting the portal.");
}

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
