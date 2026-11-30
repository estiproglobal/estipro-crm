import type { Payload } from "./companies";
export function shiftRPC(
  action: string,
  p: Payload,
): { name: string; args: Payload } | undefined {
  switch (action) {
    case "shift":
      return { name: "today_dashboard", args: {} };
    case "shift-item":
      return { name: "shift_item", args: { task: p.task } };
    case "reminders":
      return { name: "shift_reminders", args: {} };
    case "read-reminder":
      return { name: "read_shift_notice", args: { notice: p.id } };
    case "set-step":
      return { name: "set_triage_step", args: { p } };
    case "tag-call":
      return { name: "tag_shift_call", args: { p } };
  }
}
