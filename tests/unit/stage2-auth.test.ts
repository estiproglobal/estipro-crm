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
it("does not disclose an uninvited address in link mode", async () => {
  fake.otp.mockResolvedValue({ error: { status: 400 } });
  expect((await login("unknown@estiproglobal.com", null)).message).toContain(
    "If this address",
  );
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
it("sets a chosen password only when both match and are long enough", async () => {
  const update = vi.fn().mockResolvedValue({ error: null });
  fake.session.mockResolvedValue({ db: { auth: { updateUser: update } } });
  expect((await choosePassword("short", "short")).ok).toBe(false);
  expect((await choosePassword("long-enough-1", "long-enough-2")).message).toContain(
    "do not match",
  );
  expect(update).not.toHaveBeenCalled();
  expect((await choosePassword("long-enough-1", "long-enough-1")).ok).toBe(true);
  expect(update).toHaveBeenCalledWith({ password: "long-enough-1" });
});
it("needs a live sign-in to choose a password", async () => {
  fake.session.mockResolvedValue(null);
  expect((await choosePassword("long-enough-1", "long-enough-1")).message).toContain(
    "new link",
  );
});
it("explains a weak password", async () => {
  const update = vi.fn().mockResolvedValue({ error: { code: "weak_password" } });
  fake.session.mockResolvedValue({ db: { auth: { updateUser: update } } });
  expect((await choosePassword("password1", "password1")).message).toContain(
    "less common",
  );
});
