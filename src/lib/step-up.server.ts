import { passcodeMatches } from "@/lib/account-security";
import { getSql } from "@/lib/db";
import { enforceLimit } from "@/lib/guard.server";
import { DB_LIMITS } from "@/lib/rate-limit";
import { passcodePepper } from "@/lib/secrets.server";

/**
 * Proof that the person at an unlocked device is the owner, asked for before
 * sensitive actions (replacing the passcode, the recovery key, the email). A
 * session alone isn't enough: it may be a borrowed or forgotten browser.
 * Passkeys join as a second kind of proof in phase B.
 */
export type StepUpProof = { passcode: string };

export const WRONG_PASSCODE = "That isn't your current passcode.";

export async function requireStepUp(libraryId: string, proof: unknown): Promise<void> {
  const slow = "Too many tries. Wait a while and try again.";
  await enforceLimit("step-up", DB_LIMITS.stepUp, slow, libraryId);
  await enforceLimit("unlock", DB_LIMITS.unlock, slow);
  const passcode = (proof as Partial<StepUpProof> | null)?.passcode;
  if (typeof passcode !== "string" || !passcode.trim()) throw new Error(WRONG_PASSCODE);
  if (!(await passcodeMatches(await getSql(), libraryId, passcode, passcodePepper()))) {
    throw new Error(WRONG_PASSCODE);
  }
}
