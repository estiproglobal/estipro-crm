import { describe, it, expect } from "vitest";
import { issues } from "../../scripts/design-lint.mjs";
describe("Drawing Set source checks", () => {
  it.each([
    "font: Inter",
    "rounded-xl",
    "shadow-md",
    "background:linear-gradient(red,blue)",
    "backdrop-blur",
    "color:#abcdef",
    "EstiPro",
    "Today — tomorrow",
    "8–5",
    "Sparkle",
  ])("rejects %s", (value) => expect(issues(value)).not.toHaveLength(0));
  it("allows the company name and approved tokens", () =>
    expect(issues("Estipro Global var(--ink)")).toEqual([]));
  it("checks token definitions", () => {
    expect(issues("--paper: #FBF9F4", true)).toEqual([]);
    expect(issues("--paper: #abcdef", true)).not.toHaveLength(0);
  });
});
