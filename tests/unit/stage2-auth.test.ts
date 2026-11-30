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
import { login } from "../../src/app/actions";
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
