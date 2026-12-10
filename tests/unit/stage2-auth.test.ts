import { beforeEach, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({
  otp: vi.fn(),
  password: vi.fn(),
  out: vi.fn(),
  rpc: vi.fn(),
  session: vi.fn(),
}));
vi.mock("../../src/lib/session", () => ({
  configured: () => true,
  client: async () => ({
    auth: {
      signInWithOtp: fake.otp,
      signInWithPassword: fake.password,
      signOut: fake.out,
    },
    rpc: fake.rpc,
  }),
  session: fake.session,
}));
import { choosePassword, login } from "../../src/app/actions";
beforeEach(() => {
  vi.resetAllMocks();
  process.env.APP_URL = "http://localhost:3000";
  fake.rpc.mockResolvedValue({ data: true });
  fake.session.mockResolvedValue({ profile: {} });
});
it("requests links without creating accounts", async () => {
  fake.otp.mockResolvedValue({ error: null });
  expect((await login(" REP@estiproglobal.com ", null)).ok).toBe(true);
  expect(fake.otp).toHaveBeenCalledWith({
    email: "rep@estiproglobal.com",
    options: {
      shouldCreateUser: false,
      emailRedirectTo: "http://localhost:3000/auth/callback",
    },
  });
});
it("rejects a disallowed address before sending", async () => {
  fake.rpc.mockResolvedValue({ data: false });
  expect((await login("rep@example.org", null)).ok).toBe(false);
  expect(fake.otp).not.toHaveBeenCalled();
});
it("does not disclose an uninvited address in link mode, and never reports a failed send as sent", async () => {
  fake.otp.mockResolvedValue({ error: { status: 400 } });
  const uninvited = await login("unknown@estiproglobal.com", null);
  fake.otp.mockResolvedValue({ error: { status: 500 } });
  const outage = await login("rep@estiproglobal.com", null);
  expect(uninvited.ok).toBe(false);
  expect(uninvited.message).toBe(outage.message);
  expect(uninvited.message).toContain("Ask your admin for a new sign-in link.");
});
it("denies valid passwords for inactive CRM profiles", async () => {
  fake.password.mockResolvedValue({ error: null });
  fake.session.mockResolvedValue(null);
  expect((await login("rep@estiproglobal.com", "sample")).ok).toBe(false);
  expect(fake.out).toHaveBeenCalled();
});
it("accepts a password only with an active profile", async () => {
  fake.password.mockResolvedValue({ error: null });
  expect((await login("rep@estiproglobal.com", "sample")).ok).toBe(true);
});
const fresh = { amr: [{ method: "otp", timestamp: Math.floor(Date.now() / 1000) - 60 }] };
it("sets a chosen password only when both match and are long enough", async () => {
  const update = vi.fn().mockResolvedValue({ error: null });
  fake.session.mockResolvedValue({ db: { auth: { updateUser: update } }, claims: fresh });
  expect((await choosePassword("short", "short")).ok).toBe(false);
  expect((await choosePassword("long-enough-1", "long-enough-2")).message).toContain(
    "do not match",
  );
  expect(update).not.toHaveBeenCalled();
  expect((await choosePassword("long-enough-1", "long-enough-1")).ok).toBe(true);
  expect(update).toHaveBeenCalledWith({ password: "long-enough-1", data: { password_set: true } });
});
it("needs a live sign-in to choose a password", async () => {
  fake.session.mockResolvedValue(null);
  expect((await choosePassword("long-enough-1", "long-enough-1")).message).toContain(
    "new sign-in link",
  );
});
it("needs the current password when the sign-in link is not fresh (QA item 46)", async () => {
  const update = vi.fn().mockResolvedValue({ error: null });
  const check = vi.fn().mockResolvedValue({ error: { status: 400 } });
  fake.session.mockResolvedValue({
    db: { auth: { updateUser: update, signInWithPassword: check } },
    profile: { email: "rep@estiproglobal.com" },
    claims: { amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) }] },
  });
  expect((await choosePassword("long-enough-1", "long-enough-1")).message).toContain(
    "current password",
  );
  expect((await choosePassword("long-enough-1", "long-enough-1", "wrong")).message).toContain(
    "not your current password",
  );
  expect(update).not.toHaveBeenCalled();
  check.mockResolvedValue({ error: null });
  expect((await choosePassword("long-enough-1", "long-enough-1", "right")).ok).toBe(true);
  expect(check).toHaveBeenCalledWith({ email: "rep@estiproglobal.com", password: "right" });
  expect(update).toHaveBeenCalledWith({ password: "long-enough-1", data: { password_set: true } });
});
it("explains a weak password", async () => {
  const update = vi.fn().mockResolvedValue({ error: { code: "weak_password" } });
  fake.session.mockResolvedValue({ db: { auth: { updateUser: update } }, claims: fresh });
  expect((await choosePassword("password1", "password1")).message).toContain(
    "less common",
  );
});
