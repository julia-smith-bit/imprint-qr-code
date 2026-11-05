import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BIO_MAX,
  cleanBio,
  contactTargets,
  layoutFor,
  linkHost,
  linksTargets,
  mapsUrl,
  normalizeLinkUrl,
  parseContactData,
  parseLinksData,
  sanitizeContact,
  sanitizeLinksPage,
  serializeLinksData,
  visibleItems,
  type ItemDraft,
  type LinkDraft,
} from "./creations.ts";
import { FREE_ENTITLEMENTS } from "./entitlements.ts";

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

  it("counts an emoji as one character and never cuts one in half", () => {
    const family = "👨‍👩‍👧‍👦";
    const result = sanitizeLinksPage({
      title: family.repeat(60),
      items: [
        { type: "link", label: `${"a".repeat(39)}${family}x`, url: "a.example" },
        { type: "header", text: `Shop 🛍️ now` },
      ],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.equal(result.title, family.repeat(48));
    assert.equal(result.data.links[0]?.label, `${"a".repeat(39)}${family}`);
    const header = result.data.items.find((item) => item.type === "header");
    assert.equal(header && "text" in header ? header.text : null, "Shop 🛍️ now");
    // Round-trips through stored JSON unchanged.
    const reread = parseLinksData(serializeLinksData(result.data));
    assert.equal(reread.links[0]?.label, `${"a".repeat(39)}${family}`);
  });

  it("drops half an emoji instead of storing a broken character", () => {
    const result = sanitizeLinksPage({ title: "Hi \uD83D", links: [{ label: "A", url: "a.example" }] });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.equal(result.title, "Hi");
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
    assert.deepEqual(parseLinksData("not json"), {
      bio: "",
      items: [],
      links: [],
      socials: [],
      socialsAt: "top",
    });
  });
});

describe("Link Hub items (v2)", () => {
  const link = (label: string, url: string, extra: Partial<LinkDraft> = {}): ItemDraft => ({
    type: "link",
    label,
    url,
    ...extra,
  });

  it("keeps links, headers and texts in order, with stable ids", () => {
    const result = sanitizeLinksPage({
      title: "Cafe",
      items: [
        { type: "header", id: "hdr00001", text: "  Menu  " },
        link("Breakfast", "cafe.example/breakfast", { id: "lnk00001" }),
        { type: "text", id: "txt00001", text: "Open daily\n\n\n8 to 4" },
        link("Order", "cafe.example/order", { id: "lnk00002", featured: true }),
      ],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.deepEqual(
      result.data.items.map((item) => [item.type, item.id]),
      [
        ["header", "hdr00001"],
        ["link", "lnk00001"],
        ["text", "txt00001"],
        ["link", "lnk00002"],
      ],
    );
    assert.equal((result.data.items[0] as { text: string }).text, "Menu");
    assert.equal((result.data.items[2] as { text: string }).text, "Open daily\n\n8 to 4");
    assert.deepEqual(
      result.data.links.map((item) => [item.id, item.featured]),
      [
        ["lnk00001", false],
        ["lnk00002", true],
      ],
    );
    assert.deepEqual(result.sources, [1, 3]);
  });

  it("gives missing, malformed and repeated ids fresh ones", () => {
    let n = 0;
    const result = sanitizeLinksPage(
      {
        title: "",
        items: [
          link("A", "a.example", { id: "same0001" }),
          link("B", "b.example", { id: "same0001" }),
          link("C", "c.example", { id: "../evil" }),
          link("D", "d.example"),
        ],
      },
      { newId: () => `new${String((n += 1)).padStart(5, "0")}` },
    );
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    const ids = result.data.links.map((item) => item.id);
    assert.equal(new Set(ids).size, 4);
    assert.equal(ids[0], "same0001");
    for (const id of ids) assert.match(id, /^[a-z0-9]{8}$/);
  });

  it("keeps only one highlighted link and enforces the plan's limits", () => {
    const featured = sanitizeLinksPage({
      title: "",
      items: [link("A", "a.example", { featured: true }), link("B", "b.example", { featured: true })],
    });
    assert.equal(featured.state, "ready");
    if (featured.state !== "ready") return;
    assert.deepEqual(
      featured.data.links.map((item) => item.featured),
      [true, false],
    );

    const many = Array.from({ length: FREE_ENTITLEMENTS.maxLinks + 1 }, (_, i) =>
      link(`L${i}`, "example.com"),
    );
    const tooMany = sanitizeLinksPage({ title: "", items: many });
    assert.deepEqual(tooMany, {
      state: "invalid",
      error: `Use at most ${FREE_ENTITLEMENTS.maxLinks} links.`,
    });
    const headers = Array.from({ length: FREE_ENTITLEMENTS.maxHeaders + 1 }, (_, i) => ({
      type: "header" as const,
      text: `H${i}`,
    }));
    assert.equal(
      sanitizeLinksPage({ title: "", items: [...headers, link("A", "a.example")] }).state,
      "invalid",
    );
  });

  it("reading trims to the plan instead of losing the page", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      label: `L${i}`,
      url: "https://example.com/",
    }));
    const data = parseLinksData(JSON.stringify({ bio: "", links: many }));
    assert.equal(data.links.length, FREE_ENTITLEMENTS.maxLinks);
  });

  it("names items stored before ids existed the same way on every read", () => {
    const stored = JSON.stringify({
      bio: "",
      links: [
        { label: "A", url: "https://a.example/" },
        { label: "B", url: "https://b.example/" },
      ],
    });
    const first = parseLinksData(stored).links.map((item) => item.id);
    const second = parseLinksData(stored).links.map((item) => item.id);
    assert.deepEqual(first, second);
    assert.deepEqual(first, ["item0001", "item0002"]);
  });

  it("stores v2 with a links list beside it for the previous version", () => {
    const result = sanitizeLinksPage({
      title: "",
      items: [
        { type: "header", id: "hdr00001", text: "Shop" },
        link("A", "a.example", { id: "lnk00001" }),
      ],
      socials: [{ id: "soc00001", platform: "instagram", value: "@imprint.cafe" }],
      socialsAt: "bottom",
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    const stored = JSON.parse(serializeLinksData(result.data));
    assert.equal(stored.v, 2);
    assert.deepEqual(
      stored.links.map((item: { label: string }) => item.label),
      ["A"],
    );
    // The previous version's reader only knows `links`; it still sees the link.
    assert.equal(parseLinksData(JSON.stringify({ bio: "", links: stored.links })).links[0]?.label, "A");
    // And this version reads everything back.
    const back = parseLinksData(serializeLinksData(result.data));
    assert.deepEqual(back, result.data);
  });

  it("allows a page of only social profiles, and rejects a bad profile on save", () => {
    const socialsOnly = sanitizeLinksPage({
      title: "",
      items: [],
      socials: [{ platform: "tiktok", value: "https://www.tiktok.com/@imprint" }],
    });
    assert.equal(socialsOnly.state, "ready");
    const bad = sanitizeLinksPage({
      title: "",
      items: [link("A", "a.example")],
      socials: [{ platform: "instagram", value: "https://evil.example/imprint" }],
    });
    assert.equal(bad.state, "invalid");
  });

  it("hides a section header with nothing under it", () => {
    const items = [
      { type: "header" as const, id: "h1", text: "Empty" },
      { type: "header" as const, id: "h2", text: "Shop" },
      { type: "link" as const, id: "l1", label: "A", url: "https://a/", imageId: null, imageSource: "auto" as const, previewFor: null, featured: false },
      { type: "header" as const, id: "h3", text: "Trailing" },
    ];
    assert.deepEqual(
      visibleItems(items).map((item) => item.id),
      ["h2", "l1"],
    );
  });

  it("lists every tappable item for analytics: links, then profiles", () => {
    const result = sanitizeLinksPage({
      title: "",
      items: [link("Menu", "cafe.example/menu", { id: "lnk00001" })],
      socials: [{ id: "soc00001", platform: "instagram", value: "imprint.cafe" }],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.deepEqual(linksTargets(result.data), [
      { id: "lnk00001", label: "Menu", url: "https://cafe.example/menu" },
      { id: "soc00001", label: "Instagram", url: "https://www.instagram.com/imprint.cafe/" },
    ]);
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
      phone: "+1 (416) 555-0100",
      email: "ada@example.com",
      website: "example.com",
    });
    assert.equal(ok.state, "ready");
    if (ok.state !== "ready") return;
    assert.equal(ok.data.name, "Ada Lovelace");
    assert.equal(ok.data.website, "https://example.com/");
    assert.equal(parseContactData(JSON.stringify(ok.data))?.email, "ada@example.com");
  });

  it("saves numbers the same way whoever writes them, with the number to dial", () => {
    // What the studio or an agent might send, in any of the usual shapes.
    const saved = sanitizeContact({
      name: "Ada",
      phones: [
        { label: "mobile", value: "567.345.6789", country: "US" },
        { label: "work", value: "+1 567 345 6790" },
        { label: "home", value: "020 7946 0018", country: "gb" },
      ],
    });
    assert.equal(saved.state, "ready");
    if (saved.state !== "ready") return;
    assert.deepEqual(saved.data.phones, [
      { label: "mobile", value: "(567) 345-6789", tel: "+15673456789", country: "US" },
      { label: "work", value: "+1 (567) 345-6790", tel: "+15673456790", country: "US" },
      { label: "home", value: "+44 20 7946 0018", tel: "+442079460018", country: "GB" },
    ]);
    assert.equal(saved.data.phone, "(567) 345-6789");
    // A page saved before (no countries) reads its numbers as US ones.
    const older = JSON.stringify({ name: "Ada", phones: [{ label: "mobile", value: "567 345 6789" }] });
    assert.deepEqual(parseContactData(older)?.phones[0], {
      label: "mobile",
      value: "(567) 345-6789",
      tel: "+15673456789",
      country: "US",
    });
  });

  it("reads each number without + in its own country, so Indian numbers stay Indian", () => {
    const mixed = sanitizeContact({
      name: "Asha",
      phones: [
        { label: "mobile", value: "98765 43210", country: "IN" },
        { label: "work", value: "(567) 345-6789", country: "US" },
      ],
    });
    assert.equal(mixed.state, "ready");
    if (mixed.state !== "ready") return;
    assert.deepEqual(mixed.data.phones, [
      { label: "mobile", value: "+91 98765 43210", tel: "+919876543210", country: "IN" },
      { label: "work", value: "(567) 345-6789", tel: "+15673456789", country: "US" },
    ]);
    // With the US picked it can't be a real number: refused with the reason,
    // never published as (987) 654-3210.
    const us = sanitizeContact({ name: "Asha", phones: [{ label: "mobile", value: "98765 43210" }] });
    assert.deepEqual(us, {
      state: "invalid",
      error: "Area code 987 isn't in use. Check the number, or pick another country.",
    });
    // The one page-wide country pages briefly stored still reads.
    const brief = sanitizeContact({ name: "Asha", phoneCountry: "IN", phones: [{ label: "mobile", value: "98765 43210" }] });
    assert.equal(brief.state === "ready" && brief.data.phones[0]?.value, "+91 98765 43210");
  });

  it("works out the number and its country itself, and serves no number from Russia", () => {
    const sent = sanitizeContact({
      name: "Ada",
      phones: [
        // An agent can't point the call button somewhere else…
        { label: "mobile", value: "567 345 6789", tel: "+19005550100", country: "US" } as never,
        // …or file a number under a country it isn't from.
        { label: "work", value: "+44 20 7946 0018", country: "IN" },
        { label: "home", value: "(567) 345-6789", country: "RU" },
      ],
    });
    assert.equal(sent.state, "ready");
    if (sent.state !== "ready") return;
    assert.equal(sent.data.phones[0]?.tel, "+15673456789");
    assert.equal(sent.data.phones[1]?.country, "GB");
    assert.equal(sent.data.phones[2]?.country, "US");
    // A Russian number is refused, never filed as a Kazakh one.
    assert.deepEqual(
      sanitizeContact({ name: "Ada", phones: [{ label: "work", value: "+7 495 123-45-67" }] }),
      { state: "invalid", error: "Numbers from Russia can't be added." },
    );
  });

  it("refuses a number nobody could call, saying why", () => {
    const save = (value: string, country = "US") =>
      sanitizeContact({ name: "Ada", phones: [{ label: "mobile", value, country }] });
    assert.deepEqual(save("(955) 678-3456"), {
      state: "invalid",
      error: "Area code 955 isn't in use. Check the number, or pick another country.",
    });
    assert.deepEqual(save("(567) 345"), {
      state: "invalid",
      error: "Too short for a number in the United States.",
    });
    assert.deepEqual(save("567 345 6789 0123"), {
      state: "invalid",
      error: "Too long for a number in the United States.",
    });
    assert.deepEqual(save("020 7946", "GB"), {
      state: "invalid",
      error: "That isn't a number in use in the United Kingdom. Check the number, or pick another country.",
    });
    assert.deepEqual(save("(567) 345-6789 x12"), {
      state: "invalid",
      error: "Extensions can't be saved yet. Remove “x12” to save this number.",
    });
    // A real number in the same shapes saves.
    assert.equal(save("(567) 345-6789").state, "ready");
  });

  it("reads a saved number back as it was saved, without working it out again", () => {
    // Saved with its dialable form and country: kept byte for byte, even in a
    // shape the formatter wouldn't write today.
    const saved = JSON.stringify({
      name: "Ada",
      phones: [{ label: "mobile", value: "(567)345-6789", tel: "+15673456789", country: "US" }],
    });
    assert.deepEqual(parseContactData(saved)?.phones, [
      { label: "mobile", value: "(567)345-6789", tel: "+15673456789", country: "US" },
    ]);
    // A row whose stored parts don't hold up is worked out again.
    const odd = JSON.stringify({
      name: "Ada",
      phones: [{ label: "mobile", value: "(567) 345-6789", tel: "not a number", country: "US" }],
    });
    assert.equal(parseContactData(odd)?.phones[0]?.tel, "+15673456789");
    // An older page's Russian number gets no country (no flag), not Kazakhstan's.
    const older = JSON.stringify({ name: "Ada", phones: [{ label: "work", value: "+7 495 123-45-67" }] });
    assert.equal(parseContactData(older)?.phones[0]?.country, undefined);
  });
});

describe("contact pages (lists, links, profiles)", () => {
  it("reads a page saved before lists as one phone and one email", () => {
    const stored = JSON.stringify({
      name: "Ada",
      org: "Engines",
      phone: "+1 555 0100",
      email: "ada@example.com",
      website: "https://example.com/",
    });
    const data = parseContactData(stored);
    assert.ok(data);
    // Not a number in use, so no dialable form and no flag; kept as written on read.
    assert.deepEqual(data.phones, [{ label: "mobile", value: "+1 555 0100" }]);
    assert.deepEqual(data.emails, [{ label: "work", value: "ada@example.com" }]);
    assert.equal(data.phone, "+1 555 0100");
    assert.equal(data.pronouns, "");
    assert.deepEqual(data.links, []);
  });

  it("keeps the first phone and email in the original fields, for the previous version", () => {
    const result = sanitizeContact({
      name: "Ada",
      phones: [
        { label: "work", value: "+1 416 555 0101" },
        { label: "mobile", value: "+1 416 555 0100" },
      ],
      emails: [{ label: "home", value: "ada@home.example" }],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.equal(result.data.phone, "+1 (416) 555-0101");
    assert.equal(result.data.email, "ada@home.example");
    // A reader that only knows the single fields still gets the contact.
    const stored = JSON.parse(JSON.stringify(result.data));
    assert.equal(stored.phone, "+1 (416) 555-0101");
  });

  it("checks each phone, email, extra link and profile, within the plan's limits", () => {
    assert.equal(sanitizeContact({ name: "Ada", phones: [{ value: "call me" }] }).state, "invalid");
    assert.equal(sanitizeContact({ name: "Ada", emails: [{ value: "nope" }] }).state, "invalid");
    assert.equal(
      sanitizeContact({ name: "Ada", links: [{ label: "Book", url: "javascript:alert(1)" }] }).state,
      "invalid",
    );
    assert.equal(
      sanitizeContact({ name: "Ada", socials: [{ platform: "x", value: "evil.example/x" }] }).state,
      "invalid",
    );
    const tooMany = Array.from({ length: FREE_ENTITLEMENTS.maxPhones + 1 }, (_, i) => ({
      value: `+1 416 555 010${i}`,
    }));
    assert.deepEqual(sanitizeContact({ name: "Ada", phones: tooMany }), {
      state: "invalid",
      error: `Use at most ${FREE_ENTITLEMENTS.maxPhones} phone numbers.`,
    });
  });

  it("cleans the address to three lines and labels to known words", () => {
    const result = sanitizeContact({
      name: "Ada",
      address: "1 Main St\n\nCity\nRegion\nCountry",
      phones: [{ label: "fax", value: "416 555 0100" }],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.equal(result.data.address, "1 Main St\nCity\nRegion");
    assert.equal(result.data.phones[0]?.label, "mobile");
  });

  it("lists extra links and profiles for analytics, and builds a maps search", () => {
    const result = sanitizeContact({
      name: "Ada",
      links: [{ id: "lnk00001", label: "Book a call", url: "example.com/book" }],
      socials: [{ id: "soc00001", platform: "github", value: "ada" }],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.deepEqual(contactTargets(result.data), [
      { id: "lnk00001", label: "Book a call", url: "https://example.com/book" },
      { id: "soc00001", label: "GitHub", url: "https://github.com/ada" },
    ]);
    assert.equal(
      mapsUrl("12 Queen St W\nToronto"),
      "https://www.google.com/maps/search/?api=1&query=12%20Queen%20St%20W%2C%20Toronto",
    );
  });
});

describe("bento layout and contact covers", () => {
  it("lets Link Hubs use every layout and contact pages a list or bento", () => {
    assert.equal(layoutFor("links", "bento"), "bento");
    assert.equal(layoutFor("links", "visual"), "visual");
    assert.equal(layoutFor("contact", "bento"), "bento");
    assert.equal(layoutFor("contact", "visual"), "simple");
    assert.equal(layoutFor("links", "mosaic"), "simple");
  });

  it("keeps a found cover only while the address it was found for stays", () => {
    const image = "abcdefghij0123456789";
    const result = sanitizeContact({
      name: "Ada",
      website: "example.com",
      websiteImageId: image,
      websitePreviewFor: "https://example.com/",
      links: [
        { id: "lnk00001", label: "Book", url: "example.com/book", imageId: image, previewFor: "https://example.com/book" },
        { id: "lnk00002", label: "Moved", url: "example.com/new", imageId: image, previewFor: "https://example.com/old" },
        { id: "lnk00003", label: "Odd", url: "example.com/odd", imageId: "nope", previewFor: "https://example.com/odd" },
      ],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.equal(result.data.websiteImageId, image);
    assert.deepEqual(
      result.data.links.map((link) => [link.imageId, link.previewFor]),
      [
        [image, "https://example.com/book"],
        [null, null],
        // Looked for, nothing usable: not fetched again until the address changes.
        [null, "https://example.com/odd"],
      ],
    );
    // Older pages have no covers.
    const old = parseContactData(JSON.stringify({ name: "Ada", links: [{ id: "lnk00001", label: "A", url: "example.com" }] }));
    assert.equal(old?.websiteImageId, null);
    assert.equal(old?.links[0]?.imageId, null);
  });
});

describe("visible areas", () => {
  const crop = { x: 0.1, y: 0, w: 0.5, h: 1 };

  it("keeps a link cover's area with its ratio, and drops odd ones", () => {
    const result = sanitizeLinksPage({
      title: "",
      items: [
        { type: "link", label: "A", url: "a.example", crop, ratio: 1.5 },
        { type: "link", label: "B", url: "b.example", crop },
        { type: "link", label: "C", url: "c.example", crop: { x: 0.9, y: 0, w: 0.5, h: 1 }, ratio: 1 },
      ],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.deepEqual(
      result.data.links.map((link) => [link.crop, link.ratio]),
      [
        [crop, 1.5],
        [undefined, undefined],
        [undefined, undefined],
      ],
    );
    // Stored and read back unchanged.
    const again = parseLinksData(serializeLinksData(result.data));
    assert.deepEqual(again.links[0]?.crop, crop);
  });

  it("keeps the contact portrait's and covers' areas", () => {
    const result = sanitizeContact({
      name: "Ada",
      website: "example.com",
      websiteCrop: crop,
      websiteRatio: 2,
      photoCrop: crop,
      photoRatio: 0.75,
      links: [{ id: "lnk00001", label: "Book", url: "example.com/book", crop, ratio: 1 }],
    });
    assert.equal(result.state, "ready");
    if (result.state !== "ready") return;
    assert.deepEqual([result.data.websiteCrop, result.data.websiteRatio], [crop, 2]);
    assert.deepEqual([result.data.photoCrop, result.data.photoRatio], [crop, 0.75]);
    assert.deepEqual([result.data.links[0]?.crop, result.data.links[0]?.ratio], [crop, 1]);
    // Older pages have none.
    const old = parseContactData(JSON.stringify({ name: "Ada" }));
    assert.equal(old?.photoCrop, undefined);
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
