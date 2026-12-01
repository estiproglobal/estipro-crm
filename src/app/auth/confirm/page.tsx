import { redirect } from "next/navigation";
import { Brand } from "../../../components/Brand";

// One-time sign-in links open this page first. Signing in needs the button click, so the robots
// that WhatsApp, Outlook and other apps send to build link previews cannot use up the link.
export const metadata = { title: "Sign in | Estipro CRM", robots: { index: false, follow: false } };

export default async function Confirm({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string }>;
}) {
  const { token_hash, type } = await searchParams;
  if (!token_hash || !type || !["magiclink", "invite", "email"].includes(type)) redirect("/sign-in?link=expired");
  return (
    <main className="loginPage">
      <header>
        <span>Estipro CRM</span>
      </header>
      <div className="loginArea">
        <Brand large />
        <h1>Sign in</h1>
        <p>Your sign-in link works once. Click the button, then choose your password.</p>
        <form className="soloForm" method="get" action="/auth/callback">
          <input type="hidden" name="token_hash" value={token_hash} />
          <input type="hidden" name="type" value={type} />
          <button className="primaryBtn">Sign in to Estipro CRM</button>
        </form>
      </div>
    </main>
  );
}
