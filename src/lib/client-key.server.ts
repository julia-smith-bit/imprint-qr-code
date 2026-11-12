import { hashIp } from "@/lib/ip-hash";
import { clientKey } from "@/lib/rate-limit";
import { passcodePepper } from "@/lib/secrets.server";

/** The requester's key for limits stored in the database: never the raw IP. */
export function hashedClientKey(request: Request): string {
  return hashIp(clientKey(request), passcodePepper());
}
