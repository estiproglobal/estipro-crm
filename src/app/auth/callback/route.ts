import { NextRequest } from "next/server";
import { client, configured, session } from "../../../lib/session";
export async function GET(request: NextRequest) {
  const fail = () =>
    new Response(null, {
      status: 303,
      headers: {
        Location: "/sign-in?link=expired",
        "Cache-Control": "no-store",
      },
    });
  if (!configured()) return fail();
  const db = await client(),
    p = request.nextUrl.searchParams;
  const code = p.get("code"),
    hash = p.get("token_hash"),
    type = p.get("type");
  const result = code
    ? await db.auth.exchangeCodeForSession(code)
    : hash && (type === "email" || type === "magiclink" || type === "invite")
      ? await db.auth.verifyOtp({ token_hash: hash, type })
      : null;
  if (!result || result.error) return fail();
  if (!(await session())) {
    await db.auth.signOut({ scope: "local" });
    return fail();
  }
  // A link is the way in the first time, or after a forgotten password, so the next step is
  // always choosing the password used from then on.
  return new Response(null, {
    status: 303,
    headers: { Location: "/set-password", "Cache-Control": "no-store" },
  });
}
