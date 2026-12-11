import type { Payload } from "./companies";
/**
 * Every database call the CRM screen makes, by action name: the database function, its
 * arguments in order, whether it only reads, and whether it returns a list of rows.
 * The browser calls these directly (Stage 6D, QA item 1), so reads run side by side instead of
 * waiting in line behind each other on the web server. The offline demo uses the same table.
 */
export type Route = {
  name: string;
  args: Payload;
  read: boolean;
  rows?: boolean;
};
const read = (name: string, args: Payload = {}, rows = false): Route => ({
  name,
  args,
  read: true,
  rows,
});
const write = (name: string, args: Payload = {}): Route => ({
  name,
  args,
  read: false,
});
export function rpcRoute(action: string, p: Payload): Route {
  switch (action) {
    case "shift":
      return read("today_dashboard");
    case "shift-item":
      return read("shift_item", { task: p.task });
    case "reminders":
      // Also creates the reminder notices that have come due, so it is not a pure read.
      return write("shift_reminders");
    case "read-reminder":
      return write("read_shift_notice", { notice: p.id });
    case "set-step":
      return write("set_triage_step", { p });
    case "tag-call":
      return write("tag_shift_call", { p });
    case "stage":
      return write("stage_action", { p });
    case "work-log-move":
      return write("submit_work_and_move", { mode: "log", p });
    case "work-log":
      return write("submit_work", { mode: "log", p });
    case "work-snooze":
      return write("submit_work", { mode: "snooze", p });
    case "work-note":
      return write("submit_work", { mode: "note", p });
    case "pipeline":
      return read("pipeline_board", { rep: p.rep ?? null });
    case "overview":
      return read("company_overview");
    case "directory":
      return read("company_directory");
    case "directory-meta":
      return read("company_directory_meta");
    case "company-page":
      return read("company_page", { company: p.company });
    case "detail":
      return read("company_detail", { company: p.company });
    case "matches":
      return read("prospect_matches", { p }, true);
    case "search":
      return read("workspace_search", { term: String(p.term ?? "").slice(0, 160) }, true);
    case "cadence":
      return write("start_selected_cadence", { p });
    case "templates":
      return read("log_templates");
    // Dialer mode (decision 52).
    case "dialer-list":
      return read("dialer_list", { everyone: !!p.everyone });
    case "dialer-matches":
      return read("dialer_matches", { p });
    case "dialer-capture":
      return write("dialer_capture", { p });
    case "dialer-update":
      return write("dialer_update", { p });
    case "dialer-undo":
      return write("dialer_undo", { lead: p.id });
    case "dialer-convert":
      return write("dialer_convert", { lead: p.lead, p: p.p });
    case "view-rename":
      return write("saved_view_change", { action: "rename", view_id: p.id, view_name: p.name ?? null });
    case "view-delete":
      return write("saved_view_change", { action: "delete", view_id: p.id, view_name: null });
    // Admin only (Stage 7B): check or remove a payment, move a job back, reopen a job or company.
    case "admin":
      return write("admin_action", { p });
    // Redlines (Stage 7B): an admin posts one, the owner or an admin resolves it.
    case "redline":
      return write("redline_action", { p });
    // Settings for admins (Stage 7C).
    case "settings-page":
      return read("settings_page");
    // Reports for admins (Stage 7D).
    case "admin-reports":
      return read("admin_reports", { p });
    case "report-export":
      return write("report_export_log", { what: p.what, row_count: p.rows });
    // Money targets for this month or next month (QA 11 Dec, item 7).
    case "month-targets":
      return read("month_targets", { m: p.month ?? null });
    case "rep-target":
      return write("set_rep_target", { p });
    case "settings-more":
      return read("settings_more");
    case "settings-more-admin":
      return write("settings_more_action", { p });
    case "export":
      return write("export_rows", { what: p.what });
    case "settings-admin":
      return write("settings_action", { p });
    case "admin-list":
      return read("admin_list", { p });
    case "admin-home":
      return read("admin_home", { p });
    case "payments-waiting":
      return read("payments_waiting");
    case "settings":
      return write("personal_settings", {
        calling: p.calling ?? null,
        appearance: p.theme ?? null,
        spacing: p.density ?? null,
      });
    default:
      return write("company_change", { action, p });
  }
}
/** What the person sees when a call fails. Rule messages from the database are written for them. */
export function failureText(
  error: { code?: string; message?: string; status?: number } | null,
  isRead: boolean,
) {
  if (!error) return "";
  if (error.code === "P0001" && error.message) return error.message;
  if (
    error.status === 401 ||
    error.code === "PGRST301" ||
    error.code === "PGRST303" ||
    /jwt/i.test(error.message ?? "")
  )
    return "Your sign-in has run out. Reload the page and sign in again.";
  if (/fetch|network|load failed/i.test(error.message ?? ""))
    return "Could not reach the CRM. Check the internet and try again.";
  return isRead
    ? "This could not load. Try again."
    : "This could not be saved. Try again.";
}
