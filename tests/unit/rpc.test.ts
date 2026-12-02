import { describe, it, expect } from "vitest";
import { failureText, rpcRoute } from "../../src/lib/rpc";

// Stage 6D, QA item 1: one routing table for the browser, the offline demo and the tests.
describe("Database routing", () => {
  it("routes reads and writes to the right functions with arguments in order", () => {
    expect(rpcRoute("shift", {})).toMatchObject({ name: "today_dashboard", read: true });
    expect(rpcRoute("company-page", { company: "x" })).toMatchObject({
      name: "company_page",
      args: { company: "x" },
      read: true,
    });
    expect(rpcRoute("work-log", { a: 1 })).toMatchObject({
      name: "submit_work",
      args: { mode: "log", p: { a: 1 } },
      read: false,
    });
    expect(rpcRoute("work-note", {}).args.mode).toBe("note");
    expect(rpcRoute("search", { term: "x".repeat(300) }).args.term).toHaveLength(160);
    expect(rpcRoute("search", { term: "a" }).rows).toBe(true);
    expect(rpcRoute("matches", {}).rows).toBe(true);
    expect(rpcRoute("claim", { company: "c" })).toMatchObject({
      name: "company_change",
      args: { action: "claim", p: { company: "c" } },
    });
    expect(Object.keys(rpcRoute("settings", { calling: "A" }).args)).toEqual([
      "calling",
      "appearance",
      "spacing",
    ]);
  });
  it("passes rule messages through and words the rest plainly", () => {
    expect(failureText({ code: "P0001", message: "Pick a call outcome" }, false)).toBe(
      "Pick a call outcome",
    );
    expect(failureText({ code: "PGRST301", message: "JWT expired" }, true)).toMatch(
      /sign-in has run out/,
    );
    expect(failureText({ message: "TypeError: Failed to fetch" }, true)).toMatch(
      /Could not reach/,
    );
    expect(failureText({ code: "23505", message: "duplicate" }, false)).toBe(
      "This could not be saved. Try again.",
    );
  });
});
