import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseSocialInput,
  parseSocials,
  sanitizeSocials,
  socialLabel,
  socialUrl,
} from "./socials.ts";

describe("parseSocialInput", () => {
  it("takes a handle, an @handle, or a pasted profile address", () => {
    assert.equal(parseSocialInput("instagram", "imprint.cafe"), "imprint.cafe");
    assert.equal(parseSocialInput("instagram", "@imprint.cafe"), "imprint.cafe");
    assert.equal(
      parseSocialInput("instagram", "https://www.instagram.com/imprint.cafe/"),
      "imprint.cafe",
    );
    assert.equal(parseSocialInput("instagram", "instagram.com/imprint.cafe?hl=en"), "imprint.cafe");
    assert.equal(parseSocialInput("tiktok", "https://www.tiktok.com/@imprint"), "imprint");
    assert.equal(parseSocialInput("x", "https://twitter.com/imprint"), "imprint");
    assert.equal(
      parseSocialInput("linkedin", "https://www.linkedin.com/in/ada-lovelace/"),
      "ada-lovelace",
    );
    assert.equal(parseSocialInput("snapchat", "snapchat.com/add/imprint"), "imprint");
    assert.equal(parseSocialInput("substack", "https://imprint.substack.com/"), "imprint");
    assert.equal(parseSocialInput("whatsapp", "+1 (416) 555-0100"), "14165550100");
  });

  it("refuses addresses from other sites and look-alike hosts", () => {
    assert.equal(parseSocialInput("instagram", "https://evil.example/imprint"), null);
    assert.equal(parseSocialInput("instagram", "https://instagram.com.evil.example/imprint"), null);
    assert.equal(parseSocialInput("substack", "https://imprint.substack.com.evil.example/"), null);
    assert.equal(parseSocialInput("spotify", "https://evil.example/artist/1"), null);
  });

  it("refuses handles a platform wouldn't allow", () => {
    assert.equal(parseSocialInput("x", "far_too_long_for_x_handles"), null);
    assert.equal(parseSocialInput("instagram", "has space"), null);
    assert.equal(parseSocialInput("instagram", "javascript:alert(1)"), null);
    assert.equal(parseSocialInput("email", "not-an-email"), null);
    assert.equal(parseSocialInput("website", "javascript:alert(1)"), null);
  });

  it("keeps address platforms as normal web addresses", () => {
    assert.equal(
      parseSocialInput("spotify", "open.spotify.com/artist/abc"),
      "https://open.spotify.com/artist/abc",
    );
    assert.equal(parseSocialInput("website", "example.com"), "https://example.com/");
    assert.equal(parseSocialInput("email", "mailto:ada@example.com"), "ada@example.com");
  });
});

describe("socialUrl and socialLabel", () => {
  it("builds every address from the platform's own template", () => {
    assert.equal(
      socialUrl({ platform: "instagram", value: "imprint.cafe" }),
      "https://www.instagram.com/imprint.cafe/",
    );
    assert.equal(
      socialUrl({ platform: "youtube", value: "imprint" }),
      "https://www.youtube.com/@imprint",
    );
    assert.equal(
      socialUrl({ platform: "email", value: "ada@example.com" }),
      "mailto:ada@example.com",
    );
    assert.equal(
      socialUrl({ platform: "whatsapp", value: "14165550100" }),
      "https://wa.me/14165550100",
    );
  });

  it("reads as the platform and handle", () => {
    assert.equal(socialLabel({ platform: "tiktok", value: "imprint" }), "TikTok: @imprint");
    assert.equal(socialLabel({ platform: "website", value: "https://example.com/" }), "Website");
  });
});

describe("sanitizeSocials and parseSocials", () => {
  let n = 0;
  const newId = () => `soc${String((n += 1)).padStart(5, "0")}`;

  it("skips empty rows, keeps good ids, and reports a bad profile", () => {
    const ok = sanitizeSocials(
      [
        { id: "abcd1234", platform: "instagram", value: "@imprint" },
        { platform: "github", value: "   " },
        { platform: "nope", value: "x" },
        { id: "abcd1234", platform: "x", value: "imprint" },
      ],
      12,
      newId,
    );
    assert.equal(ok.state, "ok");
    if (ok.state !== "ok") return;
    assert.equal(ok.socials.length, 2);
    assert.equal(ok.socials[0]?.id, "abcd1234");
    assert.notEqual(ok.socials[1]?.id, "abcd1234");

    const bad = sanitizeSocials([{ platform: "instagram", value: "evil.example/x" }], 12, newId);
    assert.equal(bad.state, "invalid");
  });

  it("enforces the limit", () => {
    const rows = Array.from({ length: 3 }, () => ({ platform: "website", value: "example.com" }));
    assert.equal(sanitizeSocials(rows, 2, newId).state, "invalid");
  });

  it("re-checks stored profiles and drops anything odd", () => {
    const stored = [
      { id: "abcd1234", platform: "instagram", value: "imprint" },
      { id: "bad", platform: "instagram", value: "imprint" },
      { id: "efgh5678", platform: "instagram", value: "https://evil.example/x" },
    ];
    assert.deepEqual(parseSocials(stored, 12), [
      { id: "abcd1234", platform: "instagram", value: "imprint" },
    ]);
  });
});
