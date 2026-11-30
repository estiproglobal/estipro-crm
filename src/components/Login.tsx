"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { Brand } from "./Brand";
import type { LoginAPI, Theme } from "../lib/workspace";
export function Login({
  authenticate,
  expired = false,
  onSuccess,
  initialTheme = "paper",
}: {
  authenticate: LoginAPI;
  expired?: boolean;
  onSuccess?: () => void;
  initialTheme?: Theme;
}) {
  const [theme, setTheme] = useState<Theme>(initialTheme),
    [method, setMethod] = useState("password"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(
      expired
        ? "This link has expired or was already used. Request another link."
        : "",
    );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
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
        <button
          className="switcher"
          aria-label="Switch theme"
          onClick={() => setTheme(theme === "paper" ? "night" : "paper")}
        >
          {theme === "paper" ? <Sun weight="light" /> : <Moon weight="light" />}
          {theme === "paper" ? "Paper" : "Night Shift"}
        </button>
      </header>
      <div className="loginArea">
        <Brand large />
        <h1>Sign in</h1>
        <p>Use the company email on your invitation.</p>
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
      </div>
    </main>
  );
}
