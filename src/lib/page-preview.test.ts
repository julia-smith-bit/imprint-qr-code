import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LINK_MAX, sanitizeContact, sanitizeLinksPage } from "./creations.ts";
import { contactPreview, linksPreview, type PreviewLink } from "./page-preview.ts";

function row(label: string, url: string, imageSrc: string | null = null): PreviewLink {
  return { label, url, imageSrc };
}

const BASE = { title: "", bio: "", layout: "simple" as const, logoSrc: null };

describe("linksPreview", () => {
  it("is empty until there is something to show", () => {
    assert.equal(linksPreview({ ...BASE, links: [row("", "")] }).empty, true);
    assert.equal(linksPreview({ ...BASE, title: "Menu", links: [] }).empty, false);
    assert.equal(linksPreview({ ...BASE, bio: "Hi", links: [] }).empty, false);
    assert.equal(linksPreview({ ...BASE, logoSrc: "/i/abc", links: [] }).empty, false);
    assert.equal(linksPreview({ ...BASE, links: [row("Docs", "example.com")] }).empty, false);
  });

  it("matches the published page for a finished draft", () => {
    const draft = {
      title: "  Spring   catalogs ",
      bio: "Line one\n\n\n\nLine two",
      links: [
        row(" Summer\ncatalog ", "example.com/a.pdf"),
        row("", ""),
        row("Docs", "https://example.org"),
      ],
    };
    const published = sanitizeLinksPage(draft);
    assert.equal(published.state, "ready");
    if (published.state !== "ready") return;
    const preview = linksPreview({ ...BASE, ...draft });
    assert.equal(preview.title, published.title);
    assert.equal(preview.bio, published.data.bio);
    assert.deepEqual(
      preview.links.map(({ label, url }) => ({ label, url })),
      published.data.links.map(({ label, url }) => ({ label, url })),
    );
  });

  it("keeps a half-typed address instead of rejecting the page", () => {
    const links = [row("Shop", "https://exa"), row("Docs", "example.com/docs")];
    assert.equal(sanitizeLinksPage({ title: "", links }).state, "invalid");
    const preview = linksPreview({ ...BASE, links });
    assert.deepEqual(
      preview.links.map((link) => link.url),
      ["https://exa", "https://example.com/docs"],
    );
  });

  it("leaves unfinished rows off and caps the list", () => {
    const preview = linksPreview({
      ...BASE,
      links: [row("Label only", ""), row("", "example.com"), row("Ok", "example.com")],
    });
    assert.deepEqual(
      preview.links.map((link) => link.label),
      ["Ok"],
    );
    const many = Array.from({ length: LINK_MAX + 3 }, (_, i) => row(`L${i}`, "example.com"));
    assert.equal(linksPreview({ ...BASE, links: many }).links.length, LINK_MAX);
  });

  it("carries layout, logo and covers through", () => {
    const preview = linksPreview({
      ...BASE,
      layout: "visual",
      logoSrc: "data:image/png;base64,AAAA",
      links: [row("Docs", "example.com", "/i/cover")],
    });
    assert.equal(preview.layout, "visual");
    assert.equal(preview.logoSrc, "data:image/png;base64,AAAA");
    assert.equal(preview.links[0]?.imageSrc, "/i/cover");
  });
});

describe("contactPreview", () => {
  const EMPTY = { name: "", org: "", phone: "", email: "", website: "", logoSrc: null };

  it("needs a name", () => {
    assert.equal(contactPreview({ ...EMPTY, org: "Acme", phone: "555" }).empty, true);
    assert.equal(contactPreview({ ...EMPTY, name: "Ada" }).empty, false);
  });

  it("matches the published page for valid details", () => {
    const input = {
      name: "  Ada   Lovelace ",
      org: "Analytical\nEngines",
      phone: " +1 (416) 555-0100 ",
      email: " ada@example.com ",
      website: "example.com",
    };
    const published = sanitizeContact(input);
    assert.equal(published.state, "ready");
    if (published.state !== "ready") return;
    const { empty, logoSrc, ...preview } = contactPreview({ ...input, logoSrc: null });
    assert.equal(empty, false);
    assert.equal(logoSrc, null);
    assert.deepEqual(preview, published.data);
  });

  it("shows a website that isn't valid yet as typed", () => {
    assert.equal(contactPreview({ ...EMPTY, name: "Ada", website: " exa " }).website, "exa");
    assert.equal(contactPreview({ ...EMPTY, name: "Ada" }).website, "");
  });
});
