"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Brand } from "./Brand";
import { choosePassword } from "../app/actions";
export function ChoosePassword({
  name,
  email,
  fresh,
  expired = false,
  logout,
}: {
  name: string;
  email: string;
  /** Opened right after a sign-in link; otherwise the current password is needed. */
  fresh: boolean;
  /** Signed in by a link that has run out, with no password saved yet (decision 79). */
  expired?: boolean;
  logout?: () => Promise<void>;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [again, setAgain] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await choosePassword(password, again, fresh ? null : current);
      if (result.ok) {
        setCurrent("");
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
  if (expired)
    return (
      <main className="loginPage">
        <header>
          <span>Estipro CRM</span>
        </header>
        <div className="loginArea">
          <Brand large />
          <h1>Choose your password</h1>
          <p role="status">
            {"Hi " + name + ". You need a password before you can use the CRM, and your sign-in link has run out. Ask your admin for a new sign-in link, then choose your password on this screen."}
          </p>
          {logout && (
            <form className="soloForm" action={logout}>
              <button className="primaryBtn">Sign out</button>
            </form>
          )}
        </div>
      </main>
    );
  return (
    <main className="loginPage">
      <header>
        <span>Estipro CRM</span>
      </header>
      <div className="loginArea">
        <Brand large />
        <h1>{fresh ? "Choose your password" : "Change your password"}</h1>
        <p>
          {fresh
            ? "Welcome, " + name + ". From now on, sign in with " + email + " and this password."
            : "Type your current password, then the new one twice."}
        </p>
        <form className="soloForm" onSubmit={submit}>
          <input
            type="email"
            autoComplete="username"
            value={email}
            readOnly
            hidden
          />
          {!fresh && (
            <label>
              Current password
              <input
                type="password"
                autoComplete="current-password"
                required
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
          )}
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
