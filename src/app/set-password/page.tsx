import { redirect } from "next/navigation";
import { session } from "../../lib/session";
import { ChoosePassword } from "../../components/ChoosePassword";
import { freshLink } from "../../lib/fresh-link";
export const metadata = {
  title: "Choose your password | Estipro CRM",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function SetPassword() {
  const s = await session();
  if (!s) redirect("/sign-in?link=expired");
  const { profile } = s;
  return (
    <ChoosePassword
      name={profile.calling_name || profile.full_name}
      email={profile.email}
      fresh={freshLink(s.claims)}
    />
  );
}
