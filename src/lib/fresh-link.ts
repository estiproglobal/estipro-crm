/**
 * Was this session started by a sign-in link in the last 15 minutes? Only then may someone
 * choose a new password without typing the current one (QA item 46). The answer comes from the
 * signed sign-in token, so it cannot be faked by editing the browser.
 */
export type AuthClaims = {
  amr?: (string | { method?: string; timestamp?: number })[] | null;
};
const linkMethods = ["otp", "magiclink", "email", "invite", "recovery", "email/signup"];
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
