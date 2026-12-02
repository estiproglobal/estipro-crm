import { describe, it, expect } from "vitest";
import { freshLink } from "../../src/lib/fresh-link";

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
