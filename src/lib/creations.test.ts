import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BIO_MAX,
  cleanBio,
  linkHost,
  normalizeLinkUrl,
  parseContactData,
  parseLinksData,
  sanitizeContact,
  sanitizeLinksPage,
} from "./creations.ts";

describe("normalizeLinkUrl", () => {
  it("adds https and keeps a normal address", () => {
    assert.equal(normalizeLinkUrl("example.com/menu"), "https://example.com/menu");
  });

  it("rejects scripts and odd schemes", () => {
    assert.equal(normalizeLinkUrl("javascript:alert(1)"), null);
    assert.equal(normalizeLinkUrl("data:text/html,hi"), null);
    assert.equal(normalizeLinkUrl("https://user:pass@example.com"), null);
  });
});

describe("sanitizeLinksPage", () => {
  it("keeps finished rows, flags an open one, and maps rows to sources", () => {
    const result = sanitizeLinksPage({
      title: "Catalogs",
      links: [
        { label: "", url: "" },
        { label: "Spring", url: "shop.example/spring.pdf" },
        { label: "Map", url: "" },
        { label: "Fall", url: "shop.example/fall" },
      ],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.equal(result.unfinished, true);
    assert.deepEqual(result.sources, [1, 3]);
    assert.equal(result.data.links[0]?.url, "https://shop.example/spring.pdf");
    assert.equal(result.data.links[0]?.imageSource, "auto");
  });

  it("drops image ids that are not real ids, and images on 'none'", () => {
    const result = sanitizeLinksPage({
      title: "",
      links: [
        { label: "A", url: "a.example", imageId: "../etc/passwd", imageSource: "upload" },
        { label: "B", url: "b.example", imageId: "abcdefghij0123456789", imageSource: "none" },
      ],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.equal(result.data.links[0]?.imageId, null);
    assert.equal(result.data.links[1]?.imageId, null);
  });

  it("is empty when nothing is filled in", () => {
    assert.deepEqual(sanitizeLinksPage({ title: "", links: [{ label: "", url: "" }] }), {
      state: "empty",
    });
  });

  it("round-trips through stored JSON", () => {
    const stored = JSON.stringify({
      bio: "Hi",
      links: [{ label: "Menu", url: "https://cafe.example/menu" }],
    });
    assert.equal(parseLinksData(stored).links[0]?.label, "Menu");
    assert.deepEqual(parseLinksData("not json"), { bio: "", links: [] });
  });
});

describe("sanitizeContact", () => {
  it("requires a name once anything is typed", () => {
    assert.equal(sanitizeContact({}).state, "empty");
    assert.equal(sanitizeContact({ email: "a@b.co" }).state, "invalid");
  });

  it("checks phone, email and website", () => {
    assert.equal(sanitizeContact({ name: "Ada", phone: "call me" }).state, "invalid");
    assert.equal(sanitizeContact({ name: "Ada", email: "nope" }).state, "invalid");
    assert.equal(sanitizeContact({ name: "Ada", website: "javascript:x" }).state, "invalid");
    const ok = sanitizeContact({
      name: " Ada  Lovelace ",
      phone: "+1 (555) 010-0100",
      email: "ada@example.com",
      website: "example.com",
    });
    assert.equal(ok.state, "ready");
    if (ok.state !== "ready") return;
    assert.equal(ok.data.name, "Ada Lovelace");
    assert.equal(ok.data.website, "https://example.com/");
    assert.equal(parseContactData(JSON.stringify(ok.data))?.email, "ada@example.com");
  });
});

describe("cleanBio", () => {
  it("keeps line breaks but collapses blank runs and spaces", () => {
    assert.equal(
      cleanBio("  Hi   there\r\n\n\n\nSecond\tline "),
      "Hi there\n\nSecond line",
    );
  });

  it("caps the length", () => {
    assert.equal(cleanBio("a".repeat(BIO_MAX + 50)).length, BIO_MAX);
  });
});

describe("linkHost", () => {
  it("drops a www prefix", () => {
    assert.equal(linkHost("https://www.example.com/a"), "example.com");
  });
});
