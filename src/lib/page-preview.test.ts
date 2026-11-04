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

describe("linksPreview with items and profiles", () => {
  it("draws headers, texts and a highlighted link like the page does", () => {
    const preview = linksPreview({
      ...BASE,
      items: [
        { type: "header", id: "h1", text: "Nothing under me" },
        { type: "header", id: "h2", text: "  Shop " },
        { type: "link", id: "l1", label: "Store", url: "shop.example", imageSrc: null, featured: true },
        { type: "link", id: "l2", label: "Sale", url: "shop.example/sale", imageSrc: null, featured: true },
        { type: "text", id: "t1", text: "Ships worldwide" },
        { type: "header", id: "h3", text: "Trailing" },
      ],
    });
    assert.deepEqual(
      preview.blocks.map((block) => [block.kind, block.id]),
      [
        ["header", "h2"],
        ["link", "l1"],
        ["link", "l2"],
        ["text", "t1"],
      ],
    );
    // One highlighted link, as on the page.
    assert.deepEqual(
      preview.links.map((link) => link.featured),
      [true, false],
    );
  });

  it("shows valid profiles and skips ones still being typed", () => {
    const preview = linksPreview({
      ...BASE,
      items: [],
      socials: [
        { id: "s1", platform: "instagram", value: "@imprint.cafe" },
        { id: "s2", platform: "x", value: "https://evil.example" },
      ],
      socialsAt: "bottom",
    });
    assert.equal(preview.empty, false);
    assert.equal(preview.socialsAt, "bottom");
    assert.deepEqual(preview.socials, [
      {
        id: "s1",
        platform: "instagram",
        url: "https://www.instagram.com/imprint.cafe/",
        label: "Instagram: @imprint.cafe",
      },
    ]);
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
    const preview = contactPreview({ ...input, logoSrc: null });
    assert.equal(preview.empty, false);
    assert.equal(preview.logoSrc, null);
    // Every field the page and the preview share reads the same.
    for (const key of ["name", "org", "phone", "email", "website", "phones", "emails"] as const) {
      assert.deepEqual(preview[key], published.data[key], key);
    }
  });

  it("matches the published page for the richer details too", () => {
    const input = {
      name: "Ada Lovelace",
      org: "Analytical Engines",
      website: "",
      pronouns: " she/her ",
      jobTitle: "Head of  design",
      note: "Line one\n\n\n\nLine two",
      address: "12 Queen St W\n\nToronto, ON\nCanada\nExtra line",
      phones: [
        { label: "mobile", value: " +1 416 555 0100 " },
        { label: "work", value: "" },
      ],
      emails: [{ label: "work", value: "ada@example.com" }],
      links: [{ id: "lnk00001", label: "Book a call", url: "example.com/book" }],
      socials: [{ id: "soc00001", platform: "instagram" as const, value: "@ada" }],
    };
    const published = sanitizeContact(input);
    assert.equal(published.state, "ready");
    if (published.state !== "ready") return;
    const preview = contactPreview({ ...input, logoSrc: null });
    for (const key of ["pronouns", "jobTitle", "note", "address", "phones", "emails"] as const) {
      assert.deepEqual(preview[key], published.data[key], key);
    }
    assert.deepEqual(
      preview.links.map(({ id, label, url }) => ({ id, label, url })),
      published.data.links.map(({ id, label, url }) => ({ id, label, url })),
    );
    assert.equal(preview.socials[0]?.url, "https://www.instagram.com/ada/");
  });

  it("carries the bento layout and shows covers only for the address they were found for", () => {
    const cover = { src: "/i/cover", for: "https://example.com/book" };
    const preview = contactPreview({
      ...EMPTY,
      name: "Ada",
      website: "example.com",
      websiteCover: { src: "/i/site", for: "https://example.com/" },
      links: [
        { id: "lnk00001", label: "Book", url: "example.com/book", cover },
        { id: "lnk00002", label: "Other", url: "example.com/other", cover },
      ],
      layout: "bento",
    });
    assert.equal(preview.layout, "bento");
    assert.equal(preview.websiteImageSrc, "/i/site");
    assert.deepEqual(
      preview.links.map((link) => link.imageSrc),
      ["/i/cover", null],
    );
    // A cover's area travels with it while the address is the same.
    const withArea = contactPreview({
      ...EMPTY,
      name: "Ada",
      links: [
        {
          id: "lnk00001",
          label: "Book",
          url: "example.com/book",
          cover: { ...cover, crop: { x: 0, y: 0, w: 0.5, h: 1 }, ratio: 2 },
        },
      ],
      photoSrc: "/i/me",
      photoArea: { crop: { x: 0, y: 0, w: 1, h: 0.5 }, ratio: 1 },
    });
    assert.deepEqual(withArea.links[0]?.crop, { x: 0, y: 0, w: 0.5, h: 1 });
    assert.equal(withArea.links[0]?.ratio, 2);
    assert.equal(withArea.photoRatio, 1);
    // Cover cards aren't a contact layout: anything else is the list.
    assert.equal(contactPreview({ ...EMPTY, name: "Ada", layout: "visual" }).layout, "simple");
  });

  it("shows a website that isn't valid yet as typed", () => {
    assert.equal(contactPreview({ ...EMPTY, name: "Ada", website: " exa " }).website, "exa");
    assert.equal(contactPreview({ ...EMPTY, name: "Ada" }).website, "");
  });
});
