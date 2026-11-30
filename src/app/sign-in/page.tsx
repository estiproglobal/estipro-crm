import { SignInScreen } from "../../components/SignInScreen";
export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ link?: string }>;
}) {
  return <SignInScreen expired={(await searchParams).link === "expired"} />;
}
