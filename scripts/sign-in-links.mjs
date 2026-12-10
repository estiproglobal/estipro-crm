// Makes one-time sign-in links for people who already have an account, while the crm@ mailbox is
// not connected (GO-LIVE-STEPS open item 3). Each link opens "Choose your password" and works once,
// for one hour, so make them only when the people are ready to open them.
//   node scripts/sign-in-links.mjs                  the six BDEs
//   node scripts/sign-in-links.mjs a@estiproglobal.com b@estiproglobal.com
//   node scripts/sign-in-links.mjs --out <file> ...  write somewhere other than import/invite-links.txt
// The links go only into the file (never printed, never committed: import/*.txt is ignored).
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";

const team = [
  "donna@estiproglobal.com",
  "john@estiproglobal.com",
  "conway@estiproglobal.com",
  "trevor@estiproglobal.com",
  "jalen@estiproglobal.com",
  "leo@estiproglobal.com",
];
const args = process.argv.slice(2);
let out = "import/invite-links.txt";
const at = args.indexOf("--out");
if (at >= 0) {
  out = args[at + 1];
  args.splice(at, 2);
}
const emails = args.length ? args : team;
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
// The live site, not APP_URL: .env.local points APP_URL at the local copy on Ali's PC.
const site = "https://crm.estiproglobal.com";
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const pkt = (d) =>
  d.toLocaleString("en-US", { timeZone: "Asia/Karachi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const until = pkt(new Date(Date.now() + 60 * 60 * 1000));
const lines = [`Sign-in links made ${pkt(new Date())} PKT. Each works once, until about ${until} PKT.`, ""];
let failed = 0;
for (const email of emails) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) {
    failed++;
    lines.push(`${email}: could not make a link (${error?.message ?? "no token"})`, "");
    console.log(`${email}: failed`);
    continue;
  }
  const link = `${site}/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`;
  lines.push(
    `${email}`,
    `Your Estipro CRM sign-in link. Open it before ${until} PKT, click "Sign in to Estipro CRM", then choose your password. After that, sign in at ${site} with your email and password.`,
    link,
    "",
  );
  console.log(`${email}: link made`);
}
writeFileSync(out, lines.join("\n"));
console.log(`Saved to ${out}. Links work until about ${until} PKT.`);
process.exit(failed ? 1 : 0);
