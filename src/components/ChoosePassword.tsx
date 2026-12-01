"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Brand } from "./Brand";
import { choosePassword } from "../app/actions";
export function ChoosePassword({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [password, setPassword] = useState(""),
    [again, setAgain] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await choosePassword(password, again);
      if (result.ok) {
        setPassword("");
        setAgain("");
        router.replace("/crm");
        return;
      }
      setMessage(result.message ?? "Please try again.");
    } catch {
      setMessage("Could not reach the sign-in service. Please try again.");
    }
    setBusy(false);
  }
  return (
    <main className="loginPage">
      <header>
        <span>Estipro CRM</span>
      </header>
      <div className="loginArea">
        <Brand large />
        <h1>Choose your password</h1>
        <p>
          Welcome, {name}. From now on, sign in with {email} and this password.
        </p>
        <form className="soloForm" onSubmit={submit}>
          <input
            type="email"
            autoComplete="username"
            value={email}
            readOnly
            hidden
          />
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={72}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label>
            Type it again
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={72}
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />
          </label>
          <button className="primaryBtn" disabled={busy}>
            {busy ? "Please wait" : "Save and open the CRM"}
          </button>
          <div role="status">{message}</div>
        </form>
      </div>
    </main>
  );
}
