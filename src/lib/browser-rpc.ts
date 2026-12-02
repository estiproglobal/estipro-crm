"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { failureText, rpcRoute } from "./rpc";
import type { CompanyCall, Payload } from "./companies";
let shared: SupabaseClient | undefined;
/** The signed-in person's own database connection in the browser (one per tab). */
export function browserDb(url: string, anon: string) {
  return (shared ??= createBrowserClient(url, anon));
}
/**
 * Calls the database straight from the browser with the person's own sign-in, so row security
 * applies exactly as it did on the server. Reads run in parallel (QA items 1 and 2).
 */
export function browserCall(url: string, anon: string): CompanyCall {
  const db = browserDb(url, anon);
  return async (action: string, p: Payload, signal?: AbortSignal) => {
    const route = rpcRoute(action, p);
    let query = db.rpc(route.name, route.args);
    if (signal) query = query.abortSignal(signal);
    const { data, error, status } = await query;
    if (error) {
      if (signal?.aborted) return { failure: "" };
      return { failure: failureText({ ...error, status }, route.read) };
    }
    return data;
  };
}
