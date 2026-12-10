/**
 * Was this session started by a sign-in link in the last 15 minutes? Only then may someone
 * choose a new password without typing the current one (QA item 46). The answer comes from the
 * signed sign-in token, so it cannot be faked by editing the browser.
 */
export type AuthClaims = {
  amr?: (string | { method?: string; timestamp?: number })[] | null;
  user_metadata?: Record<string, unknown> | null;
};
const linkMethods = ["otp", "magiclink", "email", "invite", "recovery", "email/signup"];
const methods = (claims: AuthClaims | null | undefined) =>
  (claims?.amr ?? []).map((a) => (typeof a === "object" ? a?.method : a));
/** This session came from a sign-in link, not from typing a password. */
export function signedInByLink(claims: AuthClaims | null | undefined) {
  const used = methods(claims);
  return used.some((m) => !!m && linkMethods.includes(m)) && !used.includes("password");
}
/** Set when the person saves a password on "Choose your password" (decision 79). */
export function passwordChosen(metadata: Record<string, unknown> | null | undefined) {
  return metadata?.password_set === true;
}
/**
 * Someone who opened a sign-in link but never saved a password must choose one before using the
 * CRM, or they cannot sign in again (4 Dec, decision 79). A password sign-in always passes.
 */
export function mustChoosePassword(claims: AuthClaims | null | undefined) {
  return signedInByLink(claims) && !passwordChosen(claims?.user_metadata);
}
export function freshLink(claims: AuthClaims | null | undefined, now = Date.now()) {
  return (claims?.amr ?? []).some(
    (a) =>
      typeof a === "object" &&
      !!a.method &&
      linkMethods.includes(a.method) &&
      typeof a.timestamp === "number" &&
      now / 1000 - a.timestamp >= 0 &&
      now / 1000 - a.timestamp <= 15 * 60,
  );
}
