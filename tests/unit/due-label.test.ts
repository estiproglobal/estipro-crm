import { expect, it } from "vitest";
import { dueLabel } from "../../src/lib/companies";

// R6 (decision 86): a date shown with a clock time is the calendar date in PKT, never the shift day.
it("shows the calendar date for a timed next step after midnight PKT", () => {
  // Thu 3 Dec 2026, 4:22 AM PKT belongs to the Wednesday shift but reads as Thursday.
  expect(dueLabel("2026-12-02", "2026-12-02T23:22:00Z")).toMatch(/^Thu 3 Dec(, 2026)?, 4:22 AM PKT$/);
});
it("keeps the same day before midnight", () => {
  // Wed 2 Dec 2026, 11:30 PM PKT.
  expect(dueLabel("2026-12-02", "2026-12-02T18:30:00Z")).toMatch(/^Wed 2 Dec(, 2026)?, 11:30 PM PKT$/);
});
it("shows the day alone when there is no time", () => {
  expect(dueLabel("2026-12-02")).toMatch(/^Wed 2 Dec(, 2026)?$/);
});
