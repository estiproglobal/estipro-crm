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
    // Stage 6B: stage moves, logging that also moves the lead stage, and the Pipeline data.
    case "stage":
      return { name: "stage_action", args: { p } };
    case "work-log-move":
      return { name: "submit_work_and_move", args: { mode: "log", p } };
    case "pipeline":
      return { name: "pipeline_board", args: { rep: p.rep ?? null } };
  }
}
