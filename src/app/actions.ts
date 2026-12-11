"use server";
import { client, configured, needsPassword, session } from "../lib/session";
import { freshLink } from "../lib/fresh-link";
import type { Workspace } from "../lib/workspace";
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
    // Any error means no email went out (QA item 24).
    if (result.error?.status === 429)
      return {
        ok: false,
        message: "Please wait before requesting another link.",
      };
    if (result.error)
      return {
        ok: false,
        message:
          "Sign-in links are not available. Ask your admin for a new sign-in link.",
      };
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
      message:
        "Check your email and password. Forgot it? Ask your admin for a new sign-in link.",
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
// Without a fresh sign-in link, the current password is needed (QA item 46).
export async function choosePassword(
  password: string,
  again: string,
  current: string | null = null,
) {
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
      message:
        "Your sign-in has run out. Ask your admin for a new sign-in link.",
    };
  if (!freshLink(s.claims)) {
    if (typeof current !== "string" || !current || current.length > 1024)
      return { ok: false, message: "Type your current password first." };
    const check = await s.db.auth.signInWithPassword({
      email: s.profile.email,
      password: current,
    });
    if (check.error)
      return { ok: false, message: "That is not your current password." };
  }
  // The mark lets the CRM tell who still has to choose a password after a link (decision 79).
  const { error } = await s.db.auth.updateUser({
    password,
    data: { password_set: true },
  });
  if (error?.code === "weak_password")
    return { ok: false, message: "Pick a longer or less common password." };
  if (error?.code === "same_password")
    return { ok: false, message: "Pick a password you have not used here." };
  if (error?.code === "reauthentication_needed")
    return {
      ok: false,
      message:
        "Your sign-in has run out. Ask your admin for a new sign-in link.",
    };
  if (error) return { ok: false, message: "Could not save. Please try again." };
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
export async function getWorkspace(): Promise<
  Workspace | "choose-password" | null
> {
  const s = await session();
  if (!s) return null;
  // Signed in by a link but never saved a password: choose one first (decision 79).
  if (await needsPassword(s)) return "choose-password";
  const { db, profile } = s;
  // One overview call (Stage 6D, QA item 1); managers also get the recent open jobs.
  const [overview, jobs] = await Promise.all([
    db.rpc("company_overview"),
    profile.role === "bde"
      ? Promise.resolve({ data: [], error: null })
      : db
          .from("deals")
          .select("id,name,ref,stage,companies!inner(name)")
          .in("stage", ["plans_received", "price_sent"])
          .order("updated_at", { ascending: false })
          .limit(8),
  ]);
  const o = (overview.data ?? {}) as Partial<Workspace>;
  return {
    profile,
    jobs: (jobs.data ?? []).map((row) => ({
      ...row,
      company:
        (Array.isArray(row.companies) ? row.companies[0] : row.companies)
          ?.name ?? "",
    })),
    rows: o.rows ?? [],
    due: o.due ?? 0,
    overdue: o.overdue ?? 0,
    inbox: o.inbox ?? 0,
    notices: o.notices ?? [],
    owned: o.owned ?? 0,
    companies: o.companies ?? 0,
    deals: o.deals ?? 0,
    dialer: o.dialer,
    dataError: Boolean(overview.error || jobs.error),
  };
}
/**
 * An admin invites a person (Stage 7C). The database checks, as the admin who clicked, that they
 * may invite and that the address is a new company address. Only then does the server, with its
 * own key, create the sign-in and the CRM user. The person gets a sign-in link by email.
 */
export async function invitePerson(p: {
  email: string;
  full_name: string;
  calling_name: string;
  role: string;
  campaigns: string[];
}): Promise<{ ok: boolean; message: string }> {
  const s = await session();
  if (!s)
    return {
      ok: false,
      message: "Your sign-in has run out. Reload the page and sign in again.",
    };
  const name = typeof p?.full_name === "string" ? p.full_name.trim() : "";
  const calling =
    typeof p?.calling_name === "string" ? p.calling_name.trim() : "";
  if (!name || name.length > 80 || calling.length > 80)
    return { ok: false, message: "Full name is needed." };
  if (p.role !== "bde" && p.role !== "admin")
    return { ok: false, message: "Pick BDE or Admin." };
  const campaigns = Array.isArray(p.campaigns)
    ? p.campaigns.filter((c) => c === "estimating" || c === "design")
    : [];
  const check = await s.db.rpc("invite_check", {
    address: String(p?.email ?? "").slice(0, 300),
  });
  if (check.error || typeof check.data !== "string")
    return {
      ok: false,
      message:
        check.error?.code === "P0001"
          ? check.error.message
          : "Could not check the address. Try again.",
    };
  const email = check.data;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret)
    return {
      ok: false,
      message:
        "Inviting is not set up on this site yet. Ask Claude to add the person.",
    };
  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(url, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const made = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (made.error || !made.data.user)
    return { ok: false, message: "Could not create the sign-in. Try again." };
  const id = made.data.user.id;
  const row = await admin
    .from("users")
    .insert({
      id,
      email,
      full_name: name,
      calling_name: calling || null,
      role: p.role,
      campaigns,
    });
  if (row.error) {
    // Leave no sign-in behind without a CRM user.
    await admin.auth.admin.deleteUser(id);
    return { ok: false, message: "Could not add the person. Try again." };
  }
  await admin.from("audit_log").insert({
    actor_id: s.profile.id,
    action: "invite",
    entity: "users",
    entity_id: id,
    after: { full_name: name, email, role: p.role },
  });
  const sent = await login(email, null);
  return {
    ok: true,
    message: sent.ok
      ? name + " is added. A sign-in link is on its way to " + email + "."
      : name +
        " is added. The sign-in link could not be sent: they can ask for one on the sign-in page.",
  };
}
/** An admin sends a person a fresh sign-in link (Stage 7C). */
export async function sendSignInLink(
  email: string,
): Promise<{ ok: boolean; message: string }> {
  const s = await session();
  if (!s || s.profile.role === "bde")
    return { ok: false, message: "Only an admin can do this." };
  const sent = await login(email, null);
  return sent.ok
    ? { ok: true, message: "A sign-in link is on its way to " + email + "." }
    : {
        ok: false,
        message: sent.message ?? "The sign-in link could not be sent.",
      };
}
