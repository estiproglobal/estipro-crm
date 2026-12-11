import { getWorkspace, logout, invitePerson, sendSignInLink } from "../actions";
import { redirect } from "next/navigation";
import { CrmApp } from "../../components/CrmApp";
export const dynamic = "force-dynamic";
export default async function CRM() {
  const data = await getWorkspace();
  if (!data) redirect("/sign-in");
  if (data === "choose-password") redirect("/set-password");
  return (
    <CrmApp
      data={data}
      url={process.env.NEXT_PUBLIC_SUPABASE_URL!}
      anon={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
      logout={logout}
      invite={invitePerson}
      sendLink={sendSignInLink}
    />
  );
}
