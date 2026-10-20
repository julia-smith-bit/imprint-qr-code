import { recordEvent, type SecurityEventKind, type SqlTag } from "@/lib/account-security";
import { verifiedEmail } from "@/lib/account-email";
import { emailFeaturesEnabled, sendMail, siteOrigin } from "@/lib/mail.server";
import { emailKeys } from "@/lib/secrets.server";

/** What the owner is told by email. Kinds missing here are only listed in My creations. */
const ALERTS: Partial<Record<SecurityEventKind, { subject: string; body: string }>> = {
  passcode_replaced: {
    subject: "Your Imprint passcode was replaced",
    body: "Your old passcode no longer works, and every other device was signed out.",
  },
  all_devices_locked: {
    subject: "Your Imprint account was locked on every device",
    body: "Every device was signed out of My creations. Unlocking needs your passcode again.",
  },
  recovery_key_created: {
    subject: "You have a new Imprint recovery key",
    body: "A new recovery key was made for your account. Any older one no longer works.",
  },
  recovery_key_used: {
    subject: "Your Imprint recovery key was used",
    body:
      "Your recovery key was used to set a new passcode. Every device was signed out, " +
      "and changes to your email are paused for 72 hours.",
  },
  email_added: {
    subject: "Imprint security alerts will come to this address",
    body: "This address was confirmed for your Imprint account's security alerts and recovery.",
  },
  email_removed: {
    subject: "This address was removed from your Imprint account",
    body: "This address will no longer get security alerts or recovery links for your account.",
  },
  email_recovery_cancelled: {
    subject: "An Imprint recovery was cancelled",
    body: "A recovery by email was cancelled. Your passcode keeps working.",
  },
  email_recovery_used: {
    subject: "Your Imprint account was recovered by email",
    body:
      "A recovery by email set a new passcode. Every device was signed out, " +
      "and changes to your email are paused for 72 hours.",
  },
};

const NOT_YOU =
  "If this wasn't you, unlock My creations with your passcode or recovery key " +
  "right away and replace your passcode.";

/** Email the owner about something that already happened. Never throws. */
export async function alertOwner(
  sql: SqlTag,
  libraryId: string,
  kind: SecurityEventKind,
): Promise<void> {
  const alert = ALERTS[kind];
  if (!alert || !emailFeaturesEnabled()) return;
  try {
    const to = await verifiedEmail(sql, libraryId, emailKeys());
    if (!to) return;
    await sendMail({
      to,
      subject: alert.subject,
      text: `${alert.body}\n\n${NOT_YOU}\n\n${siteOrigin()}/library\n`,
    });
  } catch {
    console.error("[security] Could not send an alert.");
  }
}

/** Record the event for My creations, then email the owner if they added an address. */
export async function logSecurityEvent(
  sql: SqlTag,
  libraryId: string,
  kind: SecurityEventKind,
): Promise<void> {
  await recordEvent(sql, libraryId, kind);
  await alertOwner(sql, libraryId, kind);
}
