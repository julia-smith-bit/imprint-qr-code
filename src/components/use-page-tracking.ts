import { useCallback, useEffect, useRef } from "react";
import {
  QR_PARAM,
  QR_VALUE,
  type ContactAction,
  type EventBody,
  type EventEntry,
  type ShareChannel,
  type EventSource,
} from "@/lib/analytics";

/** One view per page load, even when React mounts an effect twice in dev. */
let lastView: { id: string; at: number; source: EventSource } | null = null;

function send(body: EventBody) {
  try {
    // text/plain keeps the beacon a simple request; the server parses JSON.
    const payload = new Blob([JSON.stringify(body)], { type: "text/plain" });
    if (navigator.sendBeacon?.("/api/e", payload)) return;
    void fetch("/api/e", { method: "POST", body: payload, keepalive: true }).catch(() => {});
  } catch {
    // analytics must never get in a visitor's way
  }
}

/**
 * Counts this visit to a public page and returns a tracker for taps on it.
 * A visit opened from an Identicuz QR (`?s=q`) counts as a scan; the marker is
 * then removed from the address bar, so a link copied from here counts as a
 * link. Clicks carry the source of the visit they belong to.
 */
export function usePageTracking(id: string, entry: EventEntry = "page") {
  const source = useRef<EventSource>("link");

  useEffect(() => {
    if (lastView && lastView.id === id && Date.now() - lastView.at < 3000) {
      source.current = lastView.source;
      return;
    }
    const url = new URL(window.location.href);
    const fromQr = url.searchParams.get(QR_PARAM) === QR_VALUE;
    source.current = fromQr ? "qr" : "link";
    if (fromQr) {
      url.searchParams.delete(QR_PARAM);
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    lastView = { id, at: Date.now(), source: source.current };
    send({
      id,
      type: "view",
      source: source.current,
      entry,
      ref: document.referrer || undefined,
      utm: {
        s: url.searchParams.get("utm_source") ?? undefined,
        m: url.searchParams.get("utm_medium") ?? undefined,
        c: url.searchParams.get("utm_campaign") ?? undefined,
      },
    });
  }, [id, entry]);

  /** A tapped link or profile: its item id, and its position for older servers. */
  const trackClick = useCallback(
    (target: string, index?: number) =>
      send({ id, type: "click", source: source.current, entry, target, index }),
    [id, entry],
  );
  const trackAction = useCallback(
    (action: ContactAction) =>
      send({ id, type: "action", source: source.current, entry, action }),
    [id, entry],
  );

  /** The page was shared (counted only once it really was: a cancelled sheet isn't). */
  const trackShare = useCallback(
    (channel: ShareChannel) =>
      send({ id, type: "action", source: source.current, entry, action: "share", channel }),
    [id, entry],
  );

  return { trackClick, trackAction, trackShare };
}
