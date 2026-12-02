import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
// Content-Security-Policy (QA item 41): pages load only this site's own files and talk only to
// this site and the CRM database (Supabase, including its live channel). Next.js needs inline
// scripts and styles for its start-up code; development also needs React's reload tools.
function policy(database: string | undefined) {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'" +
      (process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'" +
      (database ? " " + database + " " + database.replace(/^http/, "ws") : ""),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const crm = request.nextUrl.pathname.startsWith("/crm");
  if (crm && url && key) {
    const db = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(items) {
          for (const c of items) request.cookies.set(c.name, c.value);
          response = NextResponse.next({ request });
          for (const c of items)
            response.cookies.set(c.name, c.value, c.options);
        },
      },
    });
    // Refreshes an expiring sign-in and checks it without a second round trip where possible.
    await db.auth.getClaims();
  }
  if (crm) response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Content-Security-Policy", policy(url));
  return response;
}
// Every page, not the build's own static files.
export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|icon.svg|favicon).*)"],
};
