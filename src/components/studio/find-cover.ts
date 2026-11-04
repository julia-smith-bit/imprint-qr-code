import { useState } from "react";
import { COVER_UPLOAD } from "@/lib/creations";
import { findCover } from "@/lib/creations.functions";
import { readImageFile } from "@/lib/qr-client";

export type FoundCoverResult =
  /** A cover, shrunk like an upload, ready to save. */
  | { state: "found"; upload: string }
  /** The address has no preview image. */
  | { state: "none" }
  /** Not signed in: covers are found when the page is saved. */
  | { state: "signed-out" };

/** A data URL into a File, without a network request. */
function dataUrlFile(dataUrl: string): File {
  const [head = "", body = ""] = dataUrl.split(",");
  const type = /^data:([^;]+)/.exec(head)?.[1] ?? "image/png";
  const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
  return new File([bytes], "cover", { type });
}

/**
 * Find again: looks up an address's cover right away (5 times in 5 minutes
 * per account, counted on the server). Returns null when it failed; the
 * message is in `error`.
 */
export function useFindCover() {
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function find(url: string): Promise<FoundCoverResult | null> {
    setFinding(true);
    setError(null);
    try {
      const result = await findCover({ data: { url } });
      if (result.state !== "found") return result;
      const upload = await readImageFile(dataUrlFile(result.dataUrl), COVER_UPLOAD);
      return { state: "found", upload };
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not look for a cover.");
      return null;
    } finally {
      setFinding(false);
    }
  }

  return { finding, error, find };
}
