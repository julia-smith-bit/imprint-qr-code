import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanLegalName, companyHandles, protectedKey } from "./company-handles.ts";

function handles(name: string): string[] {
  return companyHandles(name).handles;
}

describe("company handles from legal names", () => {
  it("strip legal suffixes, and reserve the qualified forms too", () => {
    assert.deepEqual(companyHandles("Adobe Inc."), {
      bare: "adobe",
      handles: ["adobe", "adobe-inc", "adobe-incorporated"],
    });
    assert.deepEqual(handles("Ball Corporation"), ["ball", "ball-corporation", "ball-corp"]);
    assert.deepEqual(handles("Southern Company"), ["southern", "southern-company", "southern-co"]);
    assert.deepEqual(handles("Chubb Limited"), ["chubb", "chubb-limited", "chubb-ltd"]);
    assert.deepEqual(handles("Aon plc"), ["aon", "aon-plc"]);
  });

  it("keep names with no legal suffix whole, hyphenated", () => {
    assert.deepEqual(handles("Atmos Energy"), ["atmos-energy"]);
    assert.deepEqual(handles("Bank of America"), ["bank-of-america"]);
    assert.deepEqual(handles("Colgate-Palmolive"), ["colgate-palmolive"]);
  });

  it("repair line breaks from the PDF", () => {
    assert.deepEqual(handles("Freeport- McMoRan"), ["freeport-mcmoran"]);
    assert.equal(cleanLegalName("Sherwin- Williams").name, "Sherwin-Williams");
  });

  it("drop share classes, and remember (The)", () => {
    assert.deepEqual(handles("Alphabet Inc. (Class A)"), handles("Alphabet Inc. (Class C)"));
    assert.deepEqual(handles("Coca-Cola Company (The)"), [
      "coca-cola",
      "coca-cola-company",
      "coca-cola-co",
      "the-coca-cola",
      "the-coca-cola-company",
      "the-coca-cola-co",
    ]);
    assert.deepEqual(handles("Hartford (The)"), ["hartford", "the-hartford"]);
  });

  it("move an inverted given name to the front", () => {
    assert.deepEqual(companyHandles("Lilly (Eli)").bare, "eli-lilly");
  });

  it("fold accents and drop apostrophes", () => {
    assert.equal(companyHandles("Estée Lauder Companies (The)").bare, "estee-lauder");
    assert.deepEqual(handles("McDonald's"), ["mcdonalds"]);
    assert.deepEqual(handles("O'Reilly Automotive"), ["oreilly-automotive"]);
    assert.deepEqual(handles("Lowe's"), ["lowes"]);
  });

  it("break words at a spaced &, with an 'and' form, and drop it inside a word", () => {
    assert.deepEqual(handles("Procter & Gamble"), ["procter-gamble", "procter-and-gamble"]);
    assert.deepEqual(handles("AT&T"), ["att"]);
    assert.deepEqual(handles("S&P Global"), ["sp-global", "sp"]);
    assert.equal(companyHandles("PG&E Corporation").bare, "pge");
    assert.equal(companyHandles("KKR & Co.").bare, "kkr");
    assert.equal(companyHandles("Merck & Co.").bare, "merck");
  });

  it("join initials, and keep a lone initial as its own word", () => {
    assert.equal(companyHandles("C.H. Robinson").bare, "ch-robinson");
    assert.equal(companyHandles("D. R. Horton").bare, "dr-horton");
    assert.equal(companyHandles("A. O. Smith").bare, "ao-smith");
    assert.equal(companyHandles("U.S. Bancorp").bare, "us-bancorp");
    assert.equal(companyHandles("T. Rowe Price").bare, "t-rowe-price");
    assert.equal(companyHandles("J.M. Smucker Company (The)").bare, "jm-smucker");
  });

  it("drop other punctuation", () => {
    assert.deepEqual(handles("Yum! Brands"), ["yum-brands", "yum"]);
    assert.equal(companyHandles("Nike, Inc.").bare, "nike");
    assert.deepEqual(handles("3M"), ["3m"]);
  });

  it("add one short form without a descriptive suffix", () => {
    assert.deepEqual(handles("Meta Platforms"), ["meta-platforms", "meta"]);
    assert.deepEqual(handles("Hilton Worldwide"), ["hilton-worldwide", "hilton"]);
    assert.deepEqual(handles("TKO Group Holdings"), ["tko-group-holdings", "tko"]);
    // Only one word goes, so "American International Group" never becomes "american".
    assert.deepEqual(handles("American International Group"), [
      "american-international-group",
      "american-international",
    ]);
  });

  it("compare names without separators, folding 0 and 1", () => {
    assert.equal(protectedKey("atmos-energy"), protectedKey("atmos_energy"));
    assert.equal(protectedKey("micr0soft"), protectedKey("microsoft"));
    assert.equal(protectedKey("goog1e"), protectedKey("google"));
  });
});
