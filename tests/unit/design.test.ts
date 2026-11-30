import { describe, it, expect } from "vitest";
import { issues } from "../../scripts/design-lint.mjs";
describe("Clean design source checks", () => {
  it.each([
    "font: Inter",
    "rounded-2xl",
    "shadow-lg",
    "background:linear-gradient(red,blue)",
    "backdrop-blur",
    "color:#abcdef",
    "EstiPro",
    "Today — tomorrow",
    "8–5",
    "Sparkle",
  ])("rejects %s", (value) => expect(issues(value)).not.toHaveLength(0));
  it("allows the company name, approved tokens and pills", () => {
    expect(issues("Estipro Global var(--ink)")).toEqual([]);
    expect(issues("border-radius: 999px; rounded-full")).toEqual([]);
  });
  it("checks token definitions against the clean palette", () => {
    expect(issues("--paper: #FFFFFF", true)).toEqual([]);
    expect(issues("--blue: #1F6FD1", true)).toEqual([]);
    expect(issues("--paper: #FBF9F4", true)).not.toHaveLength(0);
  });
});
