"use client";
import { useState } from "react";
import { Brand } from "./Brand";
import type { LoginAPI } from "../lib/workspace";
export function Login({
  authenticate,
  expired = false,
  links = false,
  onSuccess,
}: {
  authenticate: LoginAPI;
  expired?: boolean;
  /** The Email link tab shows only once the CRM mailbox sends links (QA item 24). */
  links?: boolean;
  onSuccess?: () => void;
}) {
  const [method, setMethod] = useState("password"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(
      expired
        ? "This link has expired or was already used. Ask your admin for a new sign-in link."
        : "",
    );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await authenticate(
        email,
        method === "password" ? password : null,
      );
      if (result.ok && method === "password") {
        setPassword("");
        onSuccess?.();
      } else setMessage(result.message ?? "Please try again.");
    } catch {
      setMessage("Could not reach the sign-in service. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="loginPage">
      <header>
        <span>Estipro CRM</span>
      </header>
      <div className="loginArea">
        <Brand large />
        <h1>Sign in</h1>
        <p>Use the company email on your invitation.</p>
        {links && (
        <div className="authTabs" aria-label="Sign-in method">
          {["password", "link"].map((m) => (
            <button
              disabled={busy}
              key={m}
              aria-pressed={method === m}
              onClick={() => {
                setMethod(m);
                setPassword("");
                setMessage("");
              }}
            >
              {m === "password" ? "Password" : "Email link"}
            </button>
          ))}
        </div>
        )}
        <form onSubmit={submit}>
          <label>
            Company email
            <input
              autoComplete="username"
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {method === "password" && (
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          <button className="primaryBtn" disabled={busy}>
            {busy
              ? "Please wait"
              : method === "password"
                ? "Sign in"
                : "Send sign-in link"}
          </button>
          <div role="status">{message}</div>
        </form>
        <p className="loginHelp">
          {links
            ? "First time, or forgot your password? Choose Email link above."
            : "First time, or forgot your password? Ask your admin for a sign-in link."}
        </p>
      </div>
    </main>
  );
}
