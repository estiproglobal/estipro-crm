import type { NextConfig } from "next";

// Security headers on every page and API response (CLAUDE.md rule 7). Set here rather than in
// netlify.toml because Netlify applies its [[headers]] to static files only, not to pages the
// Next.js server builds.
const security = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

// The Content-Security-Policy is set per request in src/proxy.ts, so it names the database
// address the running site uses (QA item 41).


const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: security }];
  },
};

export default config;
