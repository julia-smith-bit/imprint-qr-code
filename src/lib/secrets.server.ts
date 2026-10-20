import type { EmailKeys } from "@/lib/account-email";
import { isProduction, readEnv } from "@/lib/env.server";

/**
 * Server-only secrets, each at least 32 characters. Production fails closed
 * when one is missing (like IMPRINT_SESSION_SECRET in session.server.ts);
 * dev falls back to a fixed value and says so once.
 *
 * IMPRINT_PASSCODE_PEPPER must never change once set: every stored passcode,
 * recovery key and email check is an HMAC under it.
 */
const DEV_VALUES = {
  IMPRINT_PASSCODE_PEPPER: "imprint-local-dev-only-pepper-do-not-use-in-production",
  IMPRINT_EMAIL_KEY: "imprint-local-dev-only-email-key-do-not-use-in-production",
} as const;

type SecretName = keyof typeof DEV_VALUES;

const warned = new Set<SecretName>();

export function hasSecret(name: SecretName): boolean {
  return (readEnv(name)?.length ?? 0) >= 32;
}

function secret(name: SecretName): string {
  const value = readEnv(name);
  if (value && value.length >= 32) return value;
  if (isProduction()) {
    throw new Error("Creations are unavailable right now. Try again later.");
  }
  if (!warned.has(name)) {
    warned.add(name);
    console.warn(`[secrets] ${name} is not set — using a dev-only value.`);
  }
  return DEV_VALUES[name];
}

export function passcodePepper(): string {
  return secret("IMPRINT_PASSCODE_PEPPER");
}

export function emailKeys(): EmailKeys {
  return { pepper: passcodePepper(), encryptionKey: secret("IMPRINT_EMAIL_KEY") };
}
