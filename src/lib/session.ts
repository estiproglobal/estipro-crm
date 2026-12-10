import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Profile } from "./workspace";
import { mustChoosePassword, passwordChosen, type AuthClaims } from "./fresh-link";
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
  // getClaims checks the sign-in token's signature on the server without a round trip to the
  // auth service when the project signs tokens with its own key (Stage 6D, QA item 1).
  const { data: auth } = await db.auth.getClaims();
  const claims = auth?.claims;
  const email = typeof claims?.email === "string" ? claims.email : "";
  if (!claims?.sub || !email) return null;
  const { data, error } = await db
    .rpc("staff_profiles")
    .select("id,email,full_name,calling_name,role,theme,density,is_active")
    .eq("id", claims.sub)
    .maybeSingle();
  if (
    error ||
    !data?.is_active ||
    data.email.toLowerCase() !== email.toLowerCase()
  )
    return null;
  return { db, profile: data as Profile, claims };
}
/**
 * Must this person choose a password before using the CRM (decision 79)? Only a session from a
 * sign-in link can need it. The sign-in token can be up to an hour old, so a token without the
 * "password chosen" mark is checked against the sign-in service before sending anyone back.
 * If that check cannot be made, the person is let through rather than locked out.
 */
export async function needsPassword(s: {
  db: Awaited<ReturnType<typeof client>>;
  claims: AuthClaims;
}) {
  if (!mustChoosePassword(s.claims)) return false;
  const { data, error } = await s.db.auth.getUser();
  if (error || !data?.user) return false;
  return !passwordChosen(data.user.user_metadata);
}
