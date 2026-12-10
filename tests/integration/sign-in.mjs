// Exercise the running Next app and Supabase client with an isolated HTTP fixture.
// The fixture is bound to loopback and uses only the two placeholder identities below.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";

import { database, key } from "../database/fixture.ts";
const db = await database();
const users = ["bde", "manager"].map((role) => ({
  id: key(role === "bde" ? 1 : 3),
  role,
  email: "demo." + role + "@estiproglobal.com",
  full_name: "Demo " + role,
  calling_name: "Demo",
  density: "compact",
  theme: role === "bde" ? "night" : "paper",
  is_active: true,
}));
const tokens = new Map(),
  codes = new Map();
let latestCode = null;
let passwordSet = null;
// What updateUser saved as user_metadata, per user (the "password chosen" mark, decision 79).
const metadata = new Map();
let retryDirectory = true;
let retryShift = true;
// Stage 6D: the token carries the email and how the person signed in (a link or a password),
// which the app reads to allow "Choose your password" only right after a link (QA item 46).
function grant(user, method = "password") {
  const now = Math.floor(Date.now() / 1000);
  const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const token =
    encode({ alg: "HS256", typ: "JWT" }) +
    "." +
    encode({
      sub: user.id,
      email: user.email,
      role: "authenticated",
      exp: now + 3600,
      iat: now,
      amr: [{ method, timestamp: now }],
    }) +
    "." +
    Buffer.from(randomUUID()).toString("base64url");
  tokens.set(token, user);
  return {
    access_token: token,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: randomUUID(),
    user: {
      ...user,
      role: "authenticated",
      aud: "authenticated",
      app_metadata: {},
      user_metadata: {},
    },
  };
}
const fixture = createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  let text = "";
  for await (const part of req) text += part;
  const body = text ? JSON.parse(text) : {};
  const actor = tokens.get((req.headers.authorization ?? "").slice(7));
  if (process.env.FIXTURE_LOG) console.log("fixture", req.method, u.pathname + u.search, text.slice(0, 120));
  // The browser now calls the database directly (Stage 6D, QA item 1), so the fixture answers
  // cross-origin requests the way Supabase does.
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Expose-Headers": "Content-Range",
  };
  function json(data, status = 200) {
    res.writeHead(status, {
      ...cors,
      "Content-Type": "application/json",
      "Content-Range": "*/0",
    });
    res.end(req.method === "HEAD" ? "" : JSON.stringify(data));
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    return res.end();
  }
  if (u.pathname === "/rest/v1/rpc/allowed_login_email")
    return json(users.some((user) => user.email === body.address));
  if (u.pathname === "/auth/v1/otp") {
    const user = users.find((v) => v.email === body.email);
    if (!user || body.create_user !== false)
      return json({ msg: "No invitation" }, 400);
    latestCode = randomUUID();
    codes.set(latestCode, user);
    return json({});
  }
  if (u.pathname === "/auth/v1/token") {
    let user;
    let method = "password";
    if (body.auth_code && body.code_verifier) {
      user = codes.get(body.auth_code);
      codes.delete(body.auth_code);
      method = "otp";
    } else if (body.password === "fixture-password")
      user = users.find((v) => v.email === body.email);
    return user ? json(grant(user, method)) : json({ msg: "Invalid credentials" }, 400);
  }
  if (!actor) return json({ msg: "Sign in required" }, 401);
  if (u.pathname === "/auth/v1/user" && req.method === "PUT" && body.password)
    passwordSet = { id: actor.id, password: body.password };
  if (u.pathname === "/auth/v1/user" && req.method === "PUT" && body.data)
    metadata.set(actor.id, { ...(metadata.get(actor.id) ?? {}), ...body.data });
  if (u.pathname === "/auth/v1/user")
    return json({
      ...actor,
      role: "authenticated",
      aud: "authenticated",
      app_metadata: {},
      user_metadata: metadata.get(actor.id) ?? {},
    });
  if (u.pathname === "/auth/v1/logout") {
    tokens.delete((req.headers.authorization ?? "").slice(7));
    return json({});
  }
  if (u.pathname === "/rest/v1/rpc/staff_profiles")
    return json(req.headers.accept?.includes("object") ? actor : [actor]);
  const queries = {
    today_dashboard: ["select today_dashboard() value", []],
    shift_item: ["select shift_item($1) value", [body.task]],
    shift_reminders: ["select shift_reminders() value", []],
    read_shift_notice: ["select read_shift_notice($1) value", [body.notice]],
    set_triage_step: ["select set_triage_step($1) value", [body.p]],
    tag_shift_call: ["select tag_shift_call($1) value", [body.p]],
    company_overview: ["select company_overview() value", []],
    company_directory: ["select company_directory() value", []],
    company_directory_meta: ["select company_directory_meta() value", []],
    company_page: ["select company_page($1) value", [body.company]],
    workspace_search: [
      "select coalesce(json_agg(m),'[]') value from workspace_search($1) m",
      [body.term],
    ],
    personal_settings: [
      "select personal_settings($1,$2,$3) value",
      [body.calling, body.appearance, body.spacing],
    ],
    stage_action: ["select stage_action($1) value", [body.p]],
    prospect_matches: [
      "select coalesce(json_agg(m),'[]') value from prospect_matches($1) m",
      [body.p],
    ],
    company_change: [
      "select company_change($1,$2) value",
      [body.action, body.p],
    ],
    submit_work: ["select submit_work($1,$2) value", [body.mode, body.p]],
    log_templates: ["select log_templates() value", []],
    company_detail: ["select company_detail($1) value", [body.company]],
  };
  const rpc = u.pathname.slice("/rest/v1/rpc/".length);
  if (u.pathname.startsWith("/rest/v1/rpc/") && Object.hasOwn(queries, rpc)) {
    if (rpc === "today_dashboard" && retryShift) {
      await new Promise((r) => setTimeout(r, 400));
      return json({ code: "XX000", message: "Temporary shift failure" }, 503);
    }
    if (rpc === "company_directory" && retryDirectory) {
      retryDirectory = false;
      await new Promise((r) => setTimeout(r, 400));
      return json({ code: "XX000", message: "Temporary test failure" }, 503);
    }
    try {
      const result = await db.transaction(async (t) => {
        await t.exec("set local role authenticated");
        await t.query("select set_config('request.jwt.claim.sub',$1,true)", [
          actor.id,
        ]);
        const [sql, params] = queries[rpc];
        return (await t.query(sql, params)).rows[0].value;
      });
      return json(result);
    } catch (e) {
      return json({ code: e.code, message: e.message }, 400);
    }
  }
  if (u.pathname.startsWith("/rest/v1/")) return json([]);
  return json({}, 404);
});
const listen = (server) =>
  new Promise((r) =>
    server.listen(0, "127.0.0.1", () => r(server.address().port)),
  );
const apiPort = await listen(fixture);
const free = createServer();
const appPort = await listen(free);
await new Promise((r) => free.close(r));
const origin = "http://127.0.0.1:" + appPort;
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(appPort),
  ],
  {
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      APP_URL: origin,
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + apiPort,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-fixture",
      MAIL_LINKS: "on",
    },
    stdio: "inherit",
    windowsHide: true,
  },
);
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 200));
    try {
      ready = (await fetch(origin + "/sign-in")).ok;
    } catch {}
  }
  assert.ok(ready, "Local app must start");
  browser = await chromium.launch({ executablePath: process.env.CRM_BROWSER });
  const page = await browser.newPage();
  page.on("response", (r) => {
    if (r.request().isNavigationRequest()) {
      const u = new URL(r.url());
      console.log("Navigation", r.status(), u.origin, u.pathname);
    }
  });
  await page.goto(origin + "/crm");
  await expect(page).toHaveURL(/sign-in$/);
  await page.getByLabel("Company email").fill(users[0].email);
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Today", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Loading your shift...")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  retryShift = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: /Your queue/ })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Today", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: /Your queue/ })).toBeVisible();
  await page.getByRole("link", { name: "Companies", exact: true }).click();
  await expect(page.getByText("Loading companies...")).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "could not load",
  );
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("link", { name: "Ridgeline Drywall & Acoustics" }),
  ).toBeVisible();
  await page.keyboard.press("n");
  const form = page.getByRole("dialog", { name: "New prospect" });
  await form.getByLabel("Company name").fill("Northgate Glazing");
  await expect(form.getByText("Existing company found")).toBeVisible();
  await form.getByLabel("Company name").fill("Service Fixture Builders");
  await form.getByLabel("First name").fill("Pat");
  await form.getByLabel("Last name").fill("Jones");
  await form.getByLabel("Phone", { exact: true }).fill("+1 212 555 0188");
  await form.getByLabel("Sample sets").selectOption({ index: 0 });
  await form.getByRole("button", { name: "Create prospect" }).click();
  await expect(
    page.getByRole("heading", { name: "Service Fixture Builders" }),
  ).toBeVisible();
  await expect(page.locator(".personRow").getByText("Pat Jones")).toBeVisible();
  await page.keyboard.press("l");
  await page.keyboard.press("1");
  await page.keyboard.type("Confirmed drawings.");
  await page.keyboard.press("Control+Enter");
  await expect(
    page.locator(".timeline").getByText("Confirmed drawings.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/sign-in$/);
  await page.goto(origin + "/crm");
  await expect(page).toHaveURL(/sign-in$/);
  await page.getByRole("button", { name: "Email link", exact: true }).click();
  await page.getByLabel("Company email").fill(users[1].email);
  await page.getByRole("button", { name: "Send sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText("check your inbox");
  assert.ok(latestCode);
  await page.goto(origin + "/auth/callback?code=" + latestCode);
  await expect(
    page.getByRole("heading", { name: "Choose your password" }),
  ).toBeVisible();
  // Leaving before saving a password does not open the CRM (decision 79).
  await page.goto(origin + "/crm");
  await expect(page).toHaveURL(/set-password$/);
  await expect(
    page.getByRole("heading", { name: "Choose your password" }),
  ).toBeVisible();
  await page.getByLabel("New password").fill("fixture-pass-2");
  await page.getByLabel("Type it again").fill("fixture-pass-3");
  await page.getByRole("button", { name: "Save and open the CRM" }).click();
  await expect(page.getByRole("status")).toContainText("do not match");
  assert.equal(passwordSet, null);
  await page.getByLabel("Type it again").fill("fixture-pass-2");
  await page.getByRole("button", { name: "Save and open the CRM" }).click();
  await expect(
    page.getByRole("heading", { name: "Command center", exact: true }),
  ).toBeVisible();
  assert.deepEqual(passwordSet, { id: users[1].id, password: "fixture-pass-2" });
  assert.equal(metadata.get(users[1].id)?.password_set, true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Command center", exact: true }),
  ).toBeVisible();
  users[1].is_active = false;
  await page.reload();
  await expect(page).toHaveURL(/sign-in$/);
  console.log(
    "Passed sign-in, link then choose password (and no CRM before it), route protection, authenticated company reads and writes, loading, retry, duplicate detection, prospect capture, logout and deactivation.",
  );
} finally {
  await browser?.close();
  app.kill();
  fixture.closeAllConnections();
  fixture.close();
  await db.close();
}
