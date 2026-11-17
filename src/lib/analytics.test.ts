import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatCount,
  hasComparablePeriod,
  isBot,
  parseUserAgent,
  percentChange,
  predatesTracking,
  qrUrl,
  referrerHost,
  requestGeo,
  sanitizeEvent,
  SHARE_CHANNELS,
  utcDay,
} from "./analytics.ts";
import { visitorHash } from "./visitor-hash.ts";

const ID = "abcdefgh12345678";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const WINDOWS_EDGE =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0";
const INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0";

describe("qrUrl", () => {
  it("adds the scan marker", () => {
    assert.equal(qrUrl("https://imprint.example/l/" + ID), `https://imprint.example/l/${ID}?s=q`);
  });
  it("leaves unparseable input alone", () => {
    assert.equal(qrUrl("not a url"), "not a url");
  });
});

describe("sanitizeEvent", () => {
  it("accepts a view and reduces the referrer to a host", () => {
    const event = sanitizeEvent(
      {
        id: ID,
        type: "view",
        source: "qr",
        ref: "https://www.instagram.com/p/xyz?igsh=1",
        utm: { s: " newsletter ", c: "spring\u0000" },
      },
      "imprint.example",
    );
    assert.deepEqual(event, {
      creationId: ID,
      type: "view",
      source: "qr",
      referrerHost: "instagram.com",
      utmSource: "newsletter",
      utmMedium: null,
      utmCampaign: "spring",
      targetId: null,
      linkIndex: null,
      action: null,
      channel: null,
      // No entry sent (an older page): null.
      entry: null,
    });
  });
  it("treats any unknown source as a link", () => {
    assert.equal(sanitizeEvent({ id: ID, type: "view", source: "x" }, "h")?.source, "link");
  });
  it("needs a valid link index for clicks", () => {
    assert.equal(sanitizeEvent({ id: ID, type: "click", source: "link", index: 2 }, "h")?.linkIndex, 2);
    assert.equal(sanitizeEvent({ id: ID, type: "click", source: "link" }, "h"), null);
    assert.equal(sanitizeEvent({ id: ID, type: "click", source: "link", index: -1 }, "h"), null);
    assert.equal(sanitizeEvent({ id: ID, type: "click", source: "link", index: 1.5 }, "h"), null);
  });
  it("takes a tapped item's id, with or without a position", () => {
    const byId = sanitizeEvent({ id: ID, type: "click", source: "qr", target: "k3n8x2pq" }, "h");
    assert.equal(byId?.targetId, "k3n8x2pq");
    assert.equal(byId?.linkIndex, null);
    const both = sanitizeEvent(
      { id: ID, type: "click", source: "link", target: "k3n8x2pq", index: 1 },
      "h",
    );
    assert.deepEqual([both?.targetId, both?.linkIndex], ["k3n8x2pq", 1]);
    // A malformed id is ignored; the position still counts.
    const odd = sanitizeEvent({ id: ID, type: "click", source: "link", target: "../x", index: 0 }, "h");
    assert.deepEqual([odd?.targetId, odd?.linkIndex], [null, 0]);
    assert.equal(sanitizeEvent({ id: ID, type: "click", source: "link", target: "<x>" }, "h"), null);
  });
  it("needs a known contact action", () => {
    assert.equal(sanitizeEvent({ id: ID, type: "action", source: "qr", action: "save" }, "h")?.action, "save");
    assert.equal(sanitizeEvent({ id: ID, type: "action", source: "qr", action: "hack" }, "h"), null);
  });
  it("takes a share with a known channel, from any page", () => {
    const share = sanitizeEvent(
      { id: ID, type: "action", source: "link", action: "share", channel: "whatsapp" },
      "h",
    );
    assert.deepEqual([share?.action, share?.channel], ["share", "whatsapp"]);
    for (const channel of SHARE_CHANNELS) {
      assert.equal(
        sanitizeEvent({ id: ID, type: "action", source: "qr", action: "share", channel }, "h")?.channel,
        channel,
      );
    }
    assert.equal(
      sanitizeEvent({ id: ID, type: "action", source: "qr", action: "share", channel: "fax" }, "h"),
      null,
    );
    assert.equal(sanitizeEvent({ id: ID, type: "action", source: "qr", action: "share" }, "h"), null);
    // A contact action carries no channel.
    assert.equal(
      sanitizeEvent({ id: ID, type: "action", source: "qr", action: "save", channel: "copy" }, "h")
        ?.channel,
      null,
    );
  });
  it("rejects bad ids, types and bodies", () => {
    assert.equal(sanitizeEvent({ id: "short", type: "view" }, "h"), null);
    assert.equal(sanitizeEvent({ id: ID, type: "delete" }, "h"), null);
    assert.equal(sanitizeEvent(null, "h"), null);
    assert.equal(sanitizeEvent("view", "h"), null);
  });
});

describe("referrerHost", () => {
  it("counts own pages and junk as direct", () => {
    assert.equal(referrerHost("https://imprint.example/library", "imprint.example"), null);
    assert.equal(referrerHost("", "imprint.example"), null);
    assert.equal(referrerHost("javascript:alert(1)", "imprint.example"), null);
    assert.equal(referrerHost(42, "imprint.example"), null);
  });
  it("keeps Android app packages", () => {
    assert.equal(
      referrerHost("android-app://com.google.android.gm/", "imprint.example"),
      "com.google.android.gm",
    );
  });
});

describe("parseUserAgent", () => {
  it("reads common phones and desktops", () => {
    assert.deepEqual(parseUserAgent(IPHONE), { device: "mobile", os: "iOS", browser: "Safari" });
    assert.deepEqual(parseUserAgent(ANDROID_CHROME), {
      device: "mobile",
      os: "Android",
      browser: "Chrome",
    });
    assert.deepEqual(parseUserAgent(WINDOWS_EDGE), {
      device: "desktop",
      os: "Windows",
      browser: "Edge",
    });
  });
  it("names in-app browsers before the engine they wrap", () => {
    assert.equal(parseUserAgent(INSTAGRAM).browser, "Instagram");
  });
});

describe("isBot", () => {
  it("lets real browsers through", () => {
    for (const ua of [IPHONE, ANDROID_CHROME, WINDOWS_EDGE, INSTAGRAM]) assert.equal(isBot(ua), false);
  });
  it("stops crawlers, unfurlers, scripts and empty agents", () => {
    for (const ua of [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "WhatsApp/2.23.20.0 A",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/126.0.0.0 Safari/537.36",
      "curl/8.4.0",
      "",
      null,
    ]) {
      assert.equal(isBot(ua), true, String(ua));
    }
  });
});

describe("requestGeo", () => {
  it("reads Cloudflare's request.cf, including non-ASCII places", () => {
    const cf = { country: "pl", region: "Lesser Poland", city: "Kraków" };
    assert.deepEqual(requestGeo({ headers: new Headers(), cf }), {
      country: "PL",
      region: "Lesser Poland",
      city: "Kraków",
    });
  });
  it("falls back to the location headers, then to nothing", () => {
    assert.deepEqual(requestGeo({ headers: new Headers({ "cf-ipcountry": "de" }) }), {
      country: "DE",
      region: null,
      city: null,
    });
    assert.deepEqual(requestGeo({ headers: new Headers() }), { country: null, region: null, city: null });
  });
  it("doesn't treat unknown or Tor as a country", () => {
    for (const code of ["XX", "T1"]) {
      const geo = requestGeo({ headers: new Headers({ "cf-ipcountry": code }) });
      assert.equal(geo.country, null);
    }
  });
});

describe("visitorHash", () => {
  const noon = Date.UTC(2026, 9, 13, 12);
  it("is stable within a UTC day", () => {
    const a = visitorHash("secret", noon, ID, "1.2.3.4", IPHONE);
    assert.equal(a, visitorHash("secret", noon + 3 * 3600_000, ID, "1.2.3.4", IPHONE));
    assert.match(a, /^[0-9a-f]{16}$/);
  });
  it("changes with the day, the page, the person and the secret", () => {
    const a = visitorHash("secret", noon, ID, "1.2.3.4", IPHONE);
    assert.notEqual(a, visitorHash("secret", noon + 24 * 3600_000, ID, "1.2.3.4", IPHONE));
    assert.notEqual(a, visitorHash("secret", noon, "zzzzzzzz12345678", "1.2.3.4", IPHONE));
    assert.notEqual(a, visitorHash("secret", noon, ID, "5.6.7.8", IPHONE));
    assert.notEqual(a, visitorHash("other", noon, ID, "1.2.3.4", IPHONE));
  });
  it("rotates on the UTC date", () => {
    assert.equal(utcDay(Date.UTC(2026, 9, 13, 23, 59)), "2026-10-13");
    assert.equal(utcDay(Date.UTC(2026, 9, 14, 0, 0)), "2026-10-14");
  });
});

describe("formatting", () => {
  it("computes whole-percent change", () => {
    assert.equal(percentChange(150, 100), 50);
    assert.equal(percentChange(50, 100), -50);
    assert.equal(percentChange(5, 0), null);
  });
  it("formats counts", () => {
    assert.equal(formatCount(1240), "1,240");
    assert.equal(formatCount(12_400), "12.4k");
  });
});

describe("tracking window", () => {
  it("flags pages that existed before analytics", () => {
    // Made on Oct 9, counted from the migration on Oct 13.
    assert.equal(predatesTracking("2026-10-09T10:00:00.000Z", "2026-10-13T19:58:22.000Z"), true);
    // Made after the migration: both stamps come from one insert.
    assert.equal(predatesTracking("2026-10-14T08:00:00.000Z", "2026-10-14T08:00:00.000Z"), false);
    // Clock noise under a minute is not "older".
    assert.equal(predatesTracking("2026-10-14T08:00:00.000Z", "2026-10-14T08:00:30.000Z"), false);
  });
  it("compares periods only when tracking covered all of the earlier one", () => {
    // 7-day range Oct 7–13, previous period starts Sep 30.
    assert.equal(hasComparablePeriod("2026-09-30", "2026-09-01"), true);
    assert.equal(hasComparablePeriod("2026-09-30", "2026-09-30"), true);
    assert.equal(hasComparablePeriod("2026-09-30", "2026-10-03"), false);
    assert.equal(hasComparablePeriod("2026-09-30", "2026-10-12"), false);
  });
});
