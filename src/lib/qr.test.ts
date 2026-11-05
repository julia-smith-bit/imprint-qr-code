import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  asciiFilename,
  encodeVCard,
  filenameFromContent,
  filenameFromKind,
  parseQrExportInput,
} from "./qr.ts";

describe("encodeVCard", () => {
  it("encodes a contact and prefixes bare URLs", () => {
    const card = encodeVCard({
      name: "Ada Lovelace",
      org: "Analytical, Engines",
      phone: "+1 555 0100",
      email: "ada@example.com",
      url: "example.com",
    });
    assert.match(card, /^BEGIN:VCARD\nVERSION:3.0\nFN:Ada Lovelace\n/);
    assert.match(card, /ORG:Analytical\\, Engines/);
    assert.match(card, /URL:https:\/\/example.com/);
    assert.match(card, /END:VCARD$/);
  });
});

describe("encodeVCard: richer contacts", () => {
  const base = { name: "Ada Lovelace", org: "Engines", phone: "", email: "", url: "" };

  it("adds the structured name vCard 3.0 requires", () => {
    assert.match(encodeVCard(base), /\nN:Lovelace;Ada;;;\n/);
    assert.match(encodeVCard({ ...base, name: "Cher" }), /\nN:;Cher;;;\n/);
  });

  it("saves the full international number, so the contact dials from anywhere", () => {
    const card = encodeVCard({
      ...base,
      phones: [
        { label: "mobile", value: "+91 98765 43210", tel: "+919876543210" },
        { label: "work", value: "(567) 345-6789", tel: "+15673456789" },
        { label: "home", value: "98765 43210" }, // couldn't be read: kept as written
      ],
    });
    assert.match(card, /\nTEL;TYPE=CELL:\+919876543210\n/);
    assert.match(card, /\nTEL;TYPE=WORK:\+15673456789\n/);
    assert.match(card, /\nTEL;TYPE=HOME:98765 43210\n/);
  });

  it("writes title, typed numbers and emails, address, links, profiles and note", () => {
    const card = encodeVCard({
      ...base,
      title: "Head of design",
      phones: [
        { label: "mobile", value: "+1 416 555 0100" },
        { label: "work", value: "+1 416 555 0101" },
      ],
      emails: [{ label: "home", value: "ada@home.example" }],
      address: "12 Queen St W\nToronto, ON",
      url: "example.com",
      urls: ["https://example.com/book"],
      socials: [
        { type: "instagram", url: "https://www.instagram.com/ada/" },
        { type: "Bad Type", url: "https://x" },
      ],
      note: "Hello; world",
    });
    assert.match(card, /\nTITLE:Head of design\n/);
    assert.match(card, /\nTEL;TYPE=CELL:\+1 416 555 0100\n/);
    assert.match(card, /\nTEL;TYPE=WORK:\+1 416 555 0101\n/);
    assert.match(card, /\nEMAIL;TYPE=INTERNET,HOME:ada@home.example\n/);
    assert.match(card, /\nADR;TYPE=WORK:;;12 Queen St W\\nToronto\\, ON;;;;\n/);
    assert.match(card, /\nURL:https:\/\/example.com\nURL:https:\/\/example.com\/book\n/);
    assert.match(card, /\nX-SOCIALPROFILE;TYPE=instagram:https:\/\/www.instagram.com\/ada\/\n/);
    assert.doesNotMatch(card, /Bad Type/);
    assert.match(card, /\nNOTE:Hello\\; world\n/);
  });

  it("embeds a photo and folds long lines at 75 bytes", () => {
    const base64 = "A".repeat(400);
    const card = encodeVCard({ ...base, photo: { mime: "image/jpeg", base64 } });
    const lines = card.split("\n");
    for (const line of lines) {
      assert.ok(Buffer.byteLength(line) <= 75, `line over 75 bytes: ${line.length}`);
    }
    // Unfolding (drop each newline + space) gives the photo back whole.
    const unfolded = card.replace(/\n /g, "");
    assert.match(unfolded, new RegExp(`\\nPHOTO;ENCODING=b;TYPE=JPEG:${base64}\\n`));
  });

  it("never splits a multi-byte character when folding", () => {
    const card = encodeVCard({ ...base, note: "é".repeat(60) });
    for (const line of card.split("\n")) {
      assert.ok(Buffer.byteLength(line) <= 75);
      assert.doesNotMatch(line, /�/);
    }
    assert.match(card.replace(/\n /g, ""), new RegExp(`NOTE:${"é".repeat(60)}`));
  });
});

describe("filenames", () => {
  it("uses the host for URLs and swaps the extension", () => {
    assert.equal(
      filenameFromContent("https://www.example.com/path", "svg"),
      "qr-example-com.svg",
    );
  });

  it("names Link Hub and contact marks from the kind", () => {
    assert.equal(
      filenameFromKind("links", { text: "", name: "", title: "Cafe Menu" }, "png"),
      "qr-cafe-menu.png",
    );
    assert.equal(
      filenameFromKind("vcard", { text: "", name: "Ada Lovelace" }, "svg"),
      "qr-contact-ada-lovelace.svg",
    );
  });

  it("sanitizes download names", () => {
    assert.equal(asciiFilename('qr-../evil.png\r\n', "png"), "qr-evil.png");
  });
});

describe("parseQrExportInput", () => {
  it("clamps size and allowlists the level", () => {
    const parsed = parseQrExportInput({
      text: "hello",
      fg: "#abc",
      bg: "fff",
      size: "4096",
      level: "Z",
      format: "SVG",
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.value.size, 1024);
    assert.equal(parsed.value.level, "M");
    assert.equal(parsed.value.format, "svg");
    assert.equal(parsed.value.fg, "#AABBCC");
  });

  it("rejects empty content", () => {
    const parsed = parseQrExportInput({ text: "  ", format: "png" });
    assert.equal(parsed.ok, false);
  });
});
