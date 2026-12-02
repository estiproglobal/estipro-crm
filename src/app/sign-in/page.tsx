import { redirect } from "next/navigation";
import { session } from "../../lib/session";
import { SignInScreen } from "../../components/SignInScreen";
export const dynamic = "force-dynamic";
export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ link?: string }>;
}) {
  // Someone already signed in goes straight to the CRM (QA item 49).
  if (await session()) redirect("/crm");
  return (
    <SignInScreen
      expired={(await searchParams).link === "expired"}
      links={process.env.MAIL_LINKS === "on"}
    />
  );
}
