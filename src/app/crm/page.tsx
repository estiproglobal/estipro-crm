import { LiveShift } from "../../components/LiveShift";
import { companyAction } from "../company-actions";
import {
  getWorkspace,
  searchRecords,
  savePreferences,
  logout,
} from "../actions";
import { redirect } from "next/navigation";
import { Shell } from "../../components/Shell";
export const dynamic = "force-dynamic";
export default async function CRM() {
  const data = await getWorkspace();
  if (!data) redirect("/sign-in");
  return (
    <>
      <LiveShift
        user={data.profile.id}
        url={process.env.NEXT_PUBLIC_SUPABASE_URL!}
        anon={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
      />
      <Shell
        companyAction={companyAction}
        data={data}
        search={searchRecords}
        save={savePreferences}
        logout={logout}
      />
    </>
  );
}
