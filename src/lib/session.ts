import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Profile } from "./workspace";
export function configured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
export async function client() {
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll(items) {
          for (const { name, value, options } of items)
            jar.set(name, value, options);
        },
      },
    },
  );
}
export async function session() {
  if (!configured()) return null;
  const db = await client();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user?.email) return null;
  const { data, error } = await db
    .rpc("staff_profiles")
    .select("id,email,full_name,calling_name,role,theme,density,is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (
    error ||
    !data?.is_active ||
    data.email.toLowerCase() !== user.email.toLowerCase()
  )
    return null;
  return { db, profile: data as Profile };
}
