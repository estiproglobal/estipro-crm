"use client";
import { useRouter } from "next/navigation";
import { login } from "../app/actions";
import { Login } from "./Login";
export function SignInScreen({ expired, links }: { expired: boolean; links: boolean }) {
  const router = useRouter();
  return (
    <Login
      authenticate={login}
      expired={expired}
      links={links}
      onSuccess={() => router.replace("/crm")}
    />
  );
}
