import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  asciiFilename,
  encodeVCard,
  encodeWifi,
  filenameFromContent,
  filenameFromKind,
  parseQrExportInput,
} from "./qr.ts";

describe("encodeWifi", () => {
  it("builds a WPA payload and escapes reserved characters", () => {
    assert.equal(
      encodeWifi({
        ssid: "Cafe;Net",
        password: "p@ss;word",
        security: "WPA",
        hidden: false,
      }),
      "WIFI:T:WPA;S:Cafe\\;Net;P:p@ss\\;word;H:false;;",
    );
  });

  it("omits the password on open networks", () => {
    assert.equal(
      encodeWifi({
        ssid: "Guest",
        password: "ignored",
        security: "nopass",
        hidden: true,
      }),
      "WIFI:T:nopass;S:Guest;H:true;;",
    );
  });

  it("returns empty when the SSID is blank", () => {
    assert.equal(
      encodeWifi({
        ssid: "  ",
        password: "x",
        security: "WPA",
        hidden: false,
      }),
      "",
    );
  });
});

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

describe("filenames", () => {
  it("uses the host for URLs and swaps the extension", () => {
    assert.equal(
      filenameFromContent("https://www.example.com/path", "svg"),
      "qr-example-com.svg",
    );
  });

  it("names wifi and contact marks from the kind", () => {
    assert.equal(
      filenameFromKind(
        "wifi",
        { text: "", ssid: "Cafe Net", name: "" },
        "png",
      ),
      "qr-wifi-cafe-net.png",
    );
    assert.equal(
      filenameFromKind(
        "vcard",
        { text: "", ssid: "", name: "Ada Lovelace" },
        "svg",
      ),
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
