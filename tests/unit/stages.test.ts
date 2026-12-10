import { describe, it, expect } from "vitest";
import {
  activeJob,
  dayLabel,
  nextMove,
  parseDay,
  position,
  weekday,
  type Job,
  type StageInfo,
} from "../../src/lib/stages";

const info = (over: Partial<StageInfo> = {}): StageInfo => ({
  lead_stage: "samples_sent",
  lead_stage_at: "2030-01-01T00:00:00Z",
  lifecycle: "samples_sent",
  awaiting_job: null,
  awaiting_expected_date: null,
  reached: {
    new_lead: "2030-01-01",
    samples_sent: "2030-01-01",
    project_asked: null,
    awaiting_project: null,
  },
  jobs: [],
  ...over,
});
const job = (over: Partial<Job>): Job =>
  ({
    id: "j",
    ref: "D-0001",
    name: "Job",
    stage: "plans_received",
    campaign: "estimating",
    payment_status: "not_due",
    plans_received_at: "2030-01-02T00:00:00Z",
    delivered_at: null,
    payment_terms: null,
    ...over,
  }) as Job;

describe("Stage ladder", () => {
  it("walks a lead from samples to awaiting, then to recording plans", () => {
    expect(nextMove(info({ lead_stage: "new_lead" }), null)).toBe("samples");
    expect(nextMove(info(), null)).toBe("asked");
    expect(nextMove(info({ lead_stage: "project_asked" }), null)).toBe("awaiting");
    expect(nextMove(info({ lead_stage: "awaiting_project" }), null)).toBe("plans");
    expect(position(info({ lead_stage: "awaiting_project" }), null)).toBe(3);
  });
  it("follows the furthest open job and asks for delivery before payment on pay after preview", () => {
    const won = job({ id: "w", stage: "won", payment_status: "awaiting", payment_terms: "pay_after_preview" });
    const plans = job({ id: "p" });
    const lost = job({ id: "l", stage: "lost" });
    expect(activeJob([plans, lost, won])?.id).toBe("w");
    expect(position(info(), won)).toBe(6);
    expect(nextMove(info(), won)).toBe("delivered");
    const delivered = { ...won, delivered_at: "2030-01-05T00:00:00Z" };
    expect(position(info(), delivered)).toBe(7);
    expect(nextMove(info(), delivered)).toBe("payment");
    expect(nextMove(info(), job({ stage: "won", payment_status: "awaiting", payment_terms: "upfront" }))).toBe("payment");
    expect(activeJob([lost])).toBeNull();
  });
  it("offers no move on a closed or nurture company", () =>
    expect(nextMove(info({ lifecycle: "nurture" }), null)).toBeNull());
});

describe("Typed dates", () => {
  const monday = "2030-01-07";
  it.each([
    ["today", "2030-01-07"],
    ["tomorrow", "2030-01-08"],
    ["+3", "2030-01-10"],
    ["thu", "2030-01-10"],
    ["Monday", "2030-01-14"],
    ["9 jan", "2030-01-09"],
    ["Jan 9", "2030-01-09"],
    ["3 dec", "2030-12-03"],
    ["2 jan", "2031-01-02"],
    ["2030-02-01", "2030-02-01"],
  ])("reads %s", (text, day) => expect(parseDay(text, monday)).toBe(day));
  it.each(["", "soon", "31 feb", "+"])("refuses %s", (text) =>
    expect(parseDay(text, monday)).toBeNull(),
  );
  // Stage 6D, QA item 11: years, US dates, "next week", and flags for the date box.
  it("reads years, US dates and next week, and flags past days and far dates", async () => {
    const { readDay } = await import("../../src/lib/stages");
    expect(readDay("2 jan", monday)).toEqual({ day: "2031-01-02", rolled: true, far: false });
    expect(readDay("9 jan", monday)?.rolled).toBe(false);
    expect(readDay("1 nov 2030", monday)).toEqual({ day: "2030-11-01", rolled: false, far: false });
    expect(readDay("nov 1 2030", monday)?.day).toBe("2030-11-01");
    expect(readDay("1/9", monday)).toEqual({ day: "2030-01-09", rolled: false, far: false });
    expect(readDay("1/2", monday)?.rolled).toBe(true);
    expect(readDay("12/9/30", monday)?.day).toBe("2030-12-09");
    expect(readDay("13/9", monday)).toBeNull();
    expect(readDay("next week", monday)?.day).toBe("2030-01-14");
    expect(readDay("next thu", monday)?.day).toBe("2030-01-17");
    expect(readDay("+400", monday)?.far).toBe(true);
    expect(readDay("+365", monday)?.far).toBe(false);
  });
  it("moves weekends to Monday and writes the house date style", () => {
    expect(weekday("2030-01-12")).toBe("2030-01-14");
    expect(dayLabel("2030-01-08")).toBe("Tue 8 Jan");
  });
});
describe("Typed times", () => {
  it.each([
    ["9", "09:00"],
    ["2", "14:00"],
    ["2pm", "14:00"],
    ["9:30 pm", "21:30"],
    ["9.30am", "09:30"],
    ["12am", "00:00"],
    ["12 pm", "12:00"],
    ["noon", "12:00"],
    ["21:30", "21:30"],
    ["2130", "21:30"],
    ["230", "14:30"],
    ["09:05", "09:05"],
  ])("reads %s", async (text, clock) => {
    const { parseClock } = await import("../../src/lib/stages");
    expect(parseClock(text)).toBe(clock);
  });
  it.each(["", "25", "13pm", "9:75", "soon"])("refuses %s", async (text) => {
    const { parseClock } = await import("../../src/lib/stages");
    expect(parseClock(text)).toBeNull();
  });
  it("reads a day with a time, and the shown date reads back", async () => {
    const { parseWhen, clockLabel, dayLabelYear } = await import("../../src/lib/stages");
    const monday = "2030-01-07";
    expect(parseWhen("mon 9pm", monday)).toEqual({ day: "2030-01-14", time: "21:00" });
    expect(parseWhen("+3 at 10am", monday)).toEqual({ day: "2030-01-10", time: "10:00" });
    expect(parseWhen("thu", monday)).toEqual({ day: "2030-01-10", time: "" });
    expect(parseWhen("thu later", monday)).toBeNull();
    expect(parseDay("Tue 8 Jan", monday)).toBe("2030-01-08");
    expect(clockLabel("14:30")).toBe("2:30 PM");
    expect(clockLabel("00:05")).toBe("12:05 AM");
    expect(dayLabelYear("2030-01-08", monday)).toBe("Tue 8 Jan");
    expect(dayLabelYear("2029-12-31", monday)).toBe("Mon 31 Dec 2029");
  });
});
describe("Client email dates", () => {
  it("writes merge dates the US way", async () => {
    const { clientDate } = await import("../../src/lib/logging");
    expect(clientDate("2026-12-05")).toBe("Saturday, December 5");
    expect(clientDate("2026-11-25T23:30:00Z")).toBe("Wednesday, November 25");
    expect(clientDate(null)).toBe("");
  });
});
describe("Day counts", () => {
  it("counts days between stops and hides out-of-order dates", async () => {
    const { daysBetween } = await import("../../src/lib/stages");
    expect(daysBetween("2030-01-01", "2030-01-09T10:00:00Z")).toBe(8);
    expect(daysBetween("2030-01-09", "2030-01-01")).toBeNull();
  });
});

describe("Awaiting project time frames (decision 74)", () => {
  it("offers tomorrow, 3 days, end of this week and next week, on weekdays", async () => {
    const { awaitPicks } = await import("../../src/lib/stages");
    // Monday 7 Jan 2030.
    expect(awaitPicks("2030-01-07")).toEqual([
      ["Tomorrow", "2030-01-08"],
      ["In 3 days", "2030-01-10"],
      ["End of this week", "2030-01-11"],
      ["Next week", "2030-01-14"],
    ]);
    // Thursday: 3 days lands on Sunday and moves to Monday.
    expect(awaitPicks("2030-01-10")[1]).toEqual(["In 3 days", "2030-01-14"]);
    // Friday: the end of this week is today.
    expect(awaitPicks("2030-01-11")[2]).toEqual(["End of this week", "2030-01-11"]);
    // Saturday and Sunday: the coming Friday.
    expect(awaitPicks("2030-01-12")[2]).toEqual(["End of this week", "2030-01-18"]);
    expect(awaitPicks("2030-01-13")[2]).toEqual(["End of this week", "2030-01-18"]);
  });
});
