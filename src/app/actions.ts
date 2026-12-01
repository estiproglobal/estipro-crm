"use server";
import { client, configured, session } from "../lib/session";
import type { Hit, Preferences, Workspace } from "../lib/workspace";
import { redirect } from "next/navigation";
export async function login(email: string, password: string | null) {
  if (!configured())
    return {
      ok: false,
      message:
        "Sign-in needs a database connection. Ask your admin for access.",
    };
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    (password !== null &&
      (typeof password !== "string" || password.length > 1024))
  )
    return { ok: false, message: "Check your company email and try again." };
  const address = email.trim().toLowerCase(),
    db = await client();
  const allowed = await db.rpc("allowed_login_email", { address });
  if (!allowed.data)
    return { ok: false, message: "Use your invited company email." };
  if (password === null) {
    const origin = process.env.APP_URL;
    if (!origin)
      return {
        ok: false,
        message: "Ask your admin to finish the sign-in link setup.",
      };
    const result = await db.auth.signInWithOtp({
      email: address,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: new URL("/auth/callback", origin).href,
      },
    });
    if (result.error?.status === 429)
      return {
        ok: false,
        message: "Please wait before requesting another link.",
      };
    if (result.error && (!result.error.status || result.error.status >= 500))
      return { ok: false, message: "Email is unavailable. Please try again." };
    return {
      ok: true,
      message:
        "If this address has an invitation, check your inbox for a sign-in link.",
    };
  }
  const result = await db.auth.signInWithPassword({ email: address, password });
  if (result.error)
    return {
      ok: false,
      message: "Check your email and password, or use a sign-in link.",
    };
  if (!(await session())) {
    await db.auth.signOut({ scope: "local" });
    return {
      ok: false,
      message: "Ask your admin to check your CRM invitation.",
    };
  }
  return { ok: true };
}
// After a one-time link signs someone in, they choose the password they use from then on.
export async function choosePassword(password: string, again: string) {
  if (typeof password !== "string" || typeof again !== "string")
    return { ok: false, message: "Type your new password twice." };
  if (password.length < 8 || password.length > 72)
    return { ok: false, message: "Use 8 to 72 characters." };
  if (password !== again)
    return { ok: false, message: "The two passwords do not match." };
  const s = await session();
  if (!s)
    return {
      ok: false,
      message: "Your sign-in has run out. Ask your admin for a new link.",
    };
  const { error } = await s.db.auth.updateUser({ password });
  if (error?.code === "weak_password")
    return { ok: false, message: "Pick a longer or less common password." };
  if (error?.code === "same_password")
    return { ok: false, message: "Pick a password you have not used here." };
  if (error?.code === "reauthentication_needed")
    return {
      ok: false,
      message: "Your sign-in has run out. Ask your admin for a new link.",
    };
  if (error)
    return { ok: false, message: "Could not save. Please try again." };
  return { ok: true };
}
export async function logout() {
  if (configured()) {
    const db = await client();
    const { error } = await db.auth.signOut({ scope: "local" });
    if (error) throw Error("Could not sign out. Try again.");
  }
  redirect("/sign-in");
}
export async function searchRecords(term: string): Promise<Hit[]> {
  const s = await session();
  if (!s) throw Error("Sign in again.");
  if (typeof term !== "string" || !term.trim()) return [];
  const result = await s.db.rpc("workspace_search", {
    term: term.slice(0, 160),
  });
  if (result.error) throw Error("Search could not load.");
  return result.data ?? [];
}
export async function savePreferences(v: Preferences) {
  const s = await session();
  if (!s) throw Error("Sign in again.");
  const { error } = await s.db.rpc("personal_settings", {
    calling: v.calling ?? null,
    appearance: v.theme ?? null,
    spacing: v.density ?? null,
  });
  if (error) throw Error("Settings could not be saved.");
}
export async function getWorkspace(): Promise<Workspace | null> {
  const s = await session();
  if (!s) return null;
  const { db, profile } = s;
  const queue = () =>
    db
      .from("today_queue")
      .select("id,name,purpose,channel,is_overdue", { count: "exact" })
      .eq("owner_id", profile.id);
  const [rows, late, inbox, owned, companies, deals, jobs] = await Promise.all([
    queue()
      .order("is_overdue", { ascending: false })
      .order("due_shift")
      .limit(5),
    queue().eq("is_overdue", true).limit(0),
    db
      .from("notifications")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", profile.id)
      .is("read_at", null),
    db
      .from("companies")
      .select("id", { head: true, count: "exact" })
      .eq("owner_id", profile.id),
    db.from("companies").select("id", { head: true, count: "exact" }),
    db
      .from("deals")
      .select("id", { head: true, count: "exact" })
      .in("stage", ["plans_received", "price_sent"]),
    profile.role === "bde"
      ? Promise.resolve({ data: [], error: null })
      : db
          .from("deals")
          .select("id,name,ref,stage,companies!inner(name)")
          .in("stage", ["plans_received", "price_sent"])
          .order("updated_at", { ascending: false })
          .limit(8),
  ]);
  return {
    profile,
    jobs: (jobs.data ?? []).map((row) => ({
      ...row,
      company:
        (Array.isArray(row.companies) ? row.companies[0] : row.companies)
          ?.name ?? "",
    })),
    rows: rows.data ?? [],
    due: rows.count ?? 0,
    overdue: late.count ?? 0,
    inbox: inbox.count ?? 0,
    owned: owned.count ?? 0,
    companies: companies.count ?? 0,
    deals: deals.count ?? 0,
    dataError: [rows, late, inbox, owned, companies, deals, jobs].some((r) =>
      Boolean(r.error),
    ),
  };
}
