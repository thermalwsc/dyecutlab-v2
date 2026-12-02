/* Sends the team one email when the live site hits an unexpected error (see lib/errorAlert.ts for the rules).
   Never throws and never waits on anything the visitor is waiting for to succeed: a failed alert is only logged.
   Off when ERROR_ALERTS=false, and always off on the test site (APP_ENV=test). */
import { buildErrorAlert, createAlertGate, fingerprint, shouldAlertError, type ErrorInput } from "./errorAlert";
import { sendStaffErrorEmail } from "./brevo";

const gate = createAlertGate();

export function errorAlertsEnabled(): boolean {
  if (process.env.ERROR_ALERTS === "false") return false;
  if (process.env.APP_ENV === "test") return false;
  /* local development is noisy while building: only alert from a deployed site unless asked */
  if (process.env.NODE_ENV !== "production" && process.env.ERROR_ALERTS !== "true") return false;
  return true;
}

export async function reportError(input: ErrorInput): Promise<void> {
  try {
    if (!errorAlertsEnabled()) return;
    if (!shouldAlertError(input)) return;
    if (!gate.allow(fingerprint(input))) return;
    const at = new Date().toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
    const alert = buildErrorAlert(input, { environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "live", at: `${at} (New York)` });
    const result = await sendStaffErrorEmail(alert);
    if (result.status === "failed") console.error("SITE ERROR ALERT NOT SENT:", result.detail);
  } catch (error) {
    console.error("SITE ERROR ALERT FAILED:", error);
  }
}

/* For code that catches an error itself and answers with a 500. */
export function reportCaught(label: string, error: unknown, path?: string, method?: string): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  return reportError({ message, label, path, method, routeType: "route" });
}
