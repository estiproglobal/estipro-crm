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
  it("moves weekends to Monday and writes the house date style", () => {
    expect(weekday("2030-01-12")).toBe("2030-01-14");
    expect(dayLabel("2030-01-08")).toBe("Tue 8 Jan");
  });
});
describe("Day counts", () => {
  it("counts days between stops and hides out-of-order dates", async () => {
    const { daysBetween } = await import("../../src/lib/stages");
    expect(daysBetween("2030-01-01", "2030-01-09T10:00:00Z")).toBe(8);
    expect(daysBetween("2030-01-09", "2030-01-01")).toBeNull();
  });
});
