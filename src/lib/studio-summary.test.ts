import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  hostOf,
  itemProblem,
  itemSummary,
  itemsSummary,
  linkProblem,
  linkSummary,
  problemsSummary,
  socialProblem,
  socialSummary,
  socialsSummary,
  type ItemLike,
} from "./studio-summary.ts";

const link = (label: string, url: string): ItemLike => ({ type: "link", label, url, text: "" });
const block = (type: "header" | "text", text: string): ItemLike => ({
  type,
  text,
  label: "",
  url: "",
});

describe("hostOf", () => {
  it("names the site, without www", () => {
    assert.equal(hostOf("https://www.example.com/menu.pdf"), "example.com");
    assert.equal(hostOf("shop.example.org"), "shop.example.org");
  });
  it("is null for anything that isn't an address", () => {
    assert.equal(hostOf(""), null);
    assert.equal(hostOf("not an address"), null);
    assert.equal(hostOf("javascript:alert(1)"), null);
  });
});

describe("link problems", () => {
  it("an empty row is fine (it is left off the page)", () => {
    assert.equal(linkProblem({ label: "", url: "" }), null);
    assert.equal(linkProblem({ label: "  ", url: " " }), null);
  });
  it("a half-filled row says what is missing", () => {
    assert.equal(linkProblem({ label: "Menu", url: "" }), "Needs an address");
    assert.equal(linkProblem({ label: "", url: "example.com" }), "Needs a label");
    assert.equal(linkProblem({ label: "Menu", url: "two words" }), "Check the address");
  });
  it("a complete row has none", () => {
    assert.equal(linkProblem({ label: "Menu", url: "example.com/menu" }), null);
  });
  it("headers and text never have one", () => {
    assert.equal(itemProblem(block("header", "")), null);
    assert.equal(itemProblem(block("text", "Open daily")), null);
  });
});

describe("summaries", () => {
  it("a link reads as its label and site", () => {
    assert.equal(linkSummary({ label: "Breakfast", url: "https://www.example.com/b" }), "Breakfast · example.com");
    assert.equal(linkSummary({ label: "Breakfast", url: "" }), "Breakfast");
    assert.equal(linkSummary({ label: "", url: "example.com" }), "example.com");
    assert.equal(linkSummary({ label: "", url: "" }), "Empty");
  });
  it("long labels are cut", () => {
    const summary = linkSummary({ label: "A".repeat(60), url: "" });
    assert.ok(summary.length <= 32 && summary.endsWith("…"));
  });
  it("headers and text read as their words", () => {
    assert.equal(itemSummary(block("header", "Menu")), "Menu");
    assert.equal(itemSummary(block("text", "")), "Empty");
  });
  it("a list counts only what is filled in", () => {
    assert.equal(
      itemsSummary([link("A", "a.com"), link("B", ""), block("header", "H"), link("", "")]),
      "2 links · 1 header",
    );
    assert.equal(itemsSummary([block("text", "x"), block("text", "y")]), "2 texts");
    assert.equal(itemsSummary([link("", "")]), "No links yet");
  });
  it("problems are counted in words", () => {
    assert.equal(problemsSummary(0), null);
    assert.equal(problemsSummary(1), "1 needs attention");
    assert.equal(problemsSummary(3), "3 need attention");
  });
});

describe("social profiles", () => {
  it("summaries name the platform", () => {
    assert.equal(socialSummary({ platform: "instagram", value: "@bakery" }), "Instagram · @bakery");
    assert.equal(socialSummary({ platform: "instagram", value: "" }), "Instagram");
  });
  it("a value that can't be used is a problem; an empty one isn't", () => {
    assert.equal(socialProblem({ platform: "instagram", value: "" }), null);
    assert.equal(socialProblem({ platform: "instagram", value: "bakery" }), null);
    assert.equal(socialProblem({ platform: "instagram", value: "not a handle!!" }), "Check the username");
  });
  it("the section lists the platforms", () => {
    assert.equal(socialsSummary([]), "None yet");
    assert.equal(socialsSummary([{ platform: "instagram", value: "a" }]), "Instagram");
    assert.equal(
      socialsSummary([
        { platform: "instagram", value: "a" },
        { platform: "tiktok", value: "b" },
      ]),
      "Instagram and TikTok",
    );
    assert.equal(
      socialsSummary([
        { platform: "instagram", value: "a" },
        { platform: "tiktok", value: "b" },
        { platform: "youtube", value: "c" },
        { platform: "linkedin", value: "https://linkedin.com/in/d" },
      ]),
      "Instagram, TikTok and 2 more",
    );
  });
});
