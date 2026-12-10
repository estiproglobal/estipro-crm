import { redirect } from "next/navigation";
import { needsPassword, session } from "../../lib/session";
import { ChoosePassword } from "../../components/ChoosePassword";
import { freshLink } from "../../lib/fresh-link";
import { logout } from "../actions";
export const metadata = {
  title: "Choose your password | Estipro CRM",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function SetPassword() {
  const s = await session();
  if (!s) redirect("/sign-in?link=expired");
  const { profile } = s;
  const fresh = freshLink(s.claims);
  // Signed in by a link that is now too old, and no password saved yet: there is no current
  // password to ask for, so the only way on is a new link (decision 79).
  const expired = !fresh && (await needsPassword(s));
  return (
    <ChoosePassword
      name={profile.calling_name || profile.full_name}
      email={profile.email}
      fresh={fresh}
      expired={expired}
      logout={logout}
    />
  );
}
