"use server";
import { shiftRPC } from "../lib/shift-rpc";
import { session } from "../lib/session";
import type { Payload } from "../lib/companies";
export async function companyAction(
  action: string,
  p: Payload,
): Promise<unknown> {
  const s = await session();
  if (!s) throw Error("Sign in again.");
  const route = shiftRPC(action, p);
  if (route) {
    const { data, error } = await s.db.rpc(route.name, route.args);
    return error
      ? {
          failure:
            error.code === "P0001"
              ? error.message
              : "Shift data could not load or save. Try again.",
        }
      : data;
  }
  const read =
    action === "overview" ||
    action === "directory" ||
    action === "detail" ||
    action === "matches";
  const fn =
    action === "overview"
      ? "company_overview"
      : action === "directory"
        ? "company_directory"
        : action === "detail"
          ? "company_detail"
          : action === "matches"
            ? "prospect_matches"
            : "company_change";
  const params =
    action === "directory" || action === "overview"
      ? {}
      : action === "detail"
        ? { company: p.company }
        : action === "matches"
          ? { p }
          : { action, p };
  const isLog = action === "work-log" || action === "work-snooze";
  const { data, error } = await s.db.rpc(
    action === "cadence"
      ? "start_selected_cadence"
      : isLog
        ? "submit_work"
        : action === "templates"
          ? "log_templates"
          : fn,
    action === "cadence"
      ? { p }
      : isLog
        ? { mode: action.slice(5), p }
        : action === "templates"
          ? {}
          : params,
  );
  // Next.js redacts thrown server errors in production. Return actionable validation messages.
  if (error)
    return {
      failure:
        error.code === "P0001"
          ? error.message
          : read
            ? "Company records could not load. Try again."
            : "Check the details and your record permissions.",
    };
  return data;
}
