import { shiftDay } from "./time";
import { zoneFor } from "./companies";
/** One quick capture from a predictive-dialer call (Dialer mode, decision 52). */
export type DialerLead = {
  id: string;
  owner_id: string;
  owner: string | null;
  contact_name: string | null;
  company_name: string | null;
  phone: string | null;
  phone_digits: string | null;
  email: string | null;
  note: string | null;
  captured_at: string;
  shift: string;
  status: "open" | "converted" | "dropped";
  company_id: string | null;
  company_ref: string | null;
  converted_name: string | null;
  converted_at: string | null;
  dropped_at: string | null;
  drop_reason: string | null;
  /** Shown at once while the database confirms the capture. */
  saving?: boolean;
};
export type DialerList = { days: number; shift: string; rows: DialerLead[] };
export type DialerMatches = {
  crm?: { id: string; name: string; ref: string; owner: string; mine: boolean; reason: string; due: string | null }[];
  captures?: { who: string; mine: boolean; at: string }[];
};
export type DialerTally = {
  open: number;
  old: number;
  oldest: string | null;
  days: number;
  items: { id: string; name: string | null; company: string | null; note: string | null; captured_at: string }[];
};
/** Whole shift days between a capture and now (6 AM to 6 AM PKT, decision 13). */
export function shiftAge(capturedAt: string, now = new Date()) {
  return Math.round(
    (Date.parse(shiftDay(now)) - Date.parse(shiftDay(new Date(capturedAt)))) / 86400000,
  );
}
export const ageLabel = (days: number) =>
  days <= 0 ? "Today" : days === 1 ? "1 day" : days + " days";
/** First and last name from one box, split at the first space (the BDE can fix it). */
export function splitName(name: string | null | undefined) {
  const t = (name ?? "").trim().replace(/\s+/g, " ");
  const at = t.indexOf(" ");
  return at < 0 ? { first: t, last: "" } : { first: t.slice(0, at), last: t.slice(at + 1) };
}
/** Their time zone from the phone's area code (US and Canada), or "" when unknown. */
export const zoneFromPhone = (phone: string | null | undefined) =>
  phone ? zoneFor("", phone) : "";
/** "Tue 1 Dec, 11:05 PM PKT" */
export function capturedLabel(at: string | Date) {
  const d = new Date(at);
  const day = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Karachi",
  })
    .format(d)
    .replace(",", "");
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  }).format(d);
  return day + ", " + time + " PKT";
}
export const dropReasons = ["Not interested", "Wrong number", "Already in the CRM", "Other"] as const;
