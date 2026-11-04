import { getRequest } from "@tanstack/react-start/server";
import { isProduction, readEnv } from "@/lib/env.server";
import { hasSecret } from "@/lib/secrets.server";

/**
 * Outgoing mail through Resend's HTTP API (no SDK).
 *
 * - "resend": RESEND_API_KEY, IMPRINT_MAIL_FROM (e.g. `Identicuz <security@your.domain>`,
 *   on a domain verified in Resend) and IMPRINT_EMAIL_KEY are all set.
 * - "console": local dev without them. Mail is printed to the server log, so
 *   the email features can be tried end to end.
 * - "off": production without them. The email features hide themselves.
 */
export type MailMode = "resend" | "console" | "off";

export function mailMode(): MailMode {
  if (readEnv("RESEND_API_KEY") && readEnv("IMPRINT_MAIL_FROM") && hasSecret("IMPRINT_EMAIL_KEY")) {
    return "resend";
  }
  return isProduction() ? "off" : "console";
}

export function emailFeaturesEnabled(): boolean {
  return mailMode() !== "off";
}

/** Where links in emails point: the configured public site, else this request's origin. */
export function siteOrigin(): string {
  const configured =
    readEnv("VITE_PUBLIC_SITE_URL") ??
    (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined);
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to the request
    }
  }
  try {
    return new URL(getRequest().url).origin;
  } catch {
    return "http://localhost:8080";
  }
}

export type Mail = { to: string; subject: string; text: string };

/** Send, or say why not. Never throws: mail must not break the action it reports. */
export async function sendMail(mail: Mail): Promise<boolean> {
  const mode = mailMode();
  if (mode === "off") return false;
  if (mode === "console") {
    console.info(`[mail] to ${mail.to}: ${mail.subject}\n${mail.text}`);
    return true;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${readEnv("RESEND_API_KEY")}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: readEnv("IMPRINT_MAIL_FROM"),
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) console.error(`[mail] Resend refused a message (${response.status}).`);
    return response.ok;
  } catch {
    console.error("[mail] Could not reach Resend.");
    return false;
  }
}
