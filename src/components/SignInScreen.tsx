"use client";
import { useRouter } from "next/navigation";
import { login } from "../app/actions";
import { Login } from "./Login";
export function SignInScreen({ expired }: { expired: boolean }) {
  const router = useRouter();
  return (
    <Login
      authenticate={login}
      expired={expired}
      onSuccess={() => router.replace("/crm")}
    />
  );
}
