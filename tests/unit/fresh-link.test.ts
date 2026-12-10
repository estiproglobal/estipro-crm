import { describe, it, expect } from "vitest";
import { freshLink, mustChoosePassword, passwordChosen, signedInByLink } from "../../src/lib/fresh-link";

// Stage 6D, QA item 46: choosing a password without the current one needs a fresh sign-in link.
describe("Choose your password", () => {
  const now = Date.parse("2026-12-02T20:00:00Z");
  const at = (minutes: number) => now / 1000 - minutes * 60;
  it("allows it for 15 minutes after a sign-in link", () => {
    expect(freshLink({ amr: [{ method: "otp", timestamp: at(2) }] }, now)).toBe(true);
    expect(freshLink({ amr: [{ method: "magiclink", timestamp: at(14) }] }, now)).toBe(true);
  });
  it("refuses a password sign-in, an old link, or no claims", () => {
    expect(freshLink({ amr: [{ method: "password", timestamp: at(1) }] }, now)).toBe(false);
    expect(freshLink({ amr: [{ method: "otp", timestamp: at(16) }] }, now)).toBe(false);
    expect(freshLink({ amr: ["otp"] }, now)).toBe(false);
    expect(freshLink(null, now)).toBe(false);
  });
});

// 4 Dec, decision 79: a link sign-in with no saved password goes to "Choose your password" first.
describe("Must choose a password", () => {
  const link = { method: "otp", timestamp: 1 };
  it("sends a link sign-in without a saved password to choose one", () => {
    expect(mustChoosePassword({ amr: [link] })).toBe(true);
    expect(mustChoosePassword({ amr: [link], user_metadata: {} })).toBe(true);
    expect(mustChoosePassword({ amr: ["magiclink"], user_metadata: { password_set: false } })).toBe(true);
  });
  it("lets through a saved password or a password sign-in", () => {
    expect(mustChoosePassword({ amr: [link], user_metadata: { password_set: true } })).toBe(false);
    expect(mustChoosePassword({ amr: [{ method: "password", timestamp: 1 }] })).toBe(false);
    expect(mustChoosePassword({ amr: [link, { method: "password", timestamp: 2 }] })).toBe(false);
    expect(mustChoosePassword({ amr: [] })).toBe(false);
    expect(mustChoosePassword(null)).toBe(false);
  });
  it("reads the parts on their own", () => {
    expect(signedInByLink({ amr: [{ method: "recovery", timestamp: 1 }] })).toBe(true);
    expect(signedInByLink({ amr: ["password"] })).toBe(false);
    expect(passwordChosen({ password_set: "yes" })).toBe(false);
    expect(passwordChosen(undefined)).toBe(false);
  });
});
