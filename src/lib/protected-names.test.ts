import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { companiesForHandle, protectedMatch, protectedProblem } from "./protected-names.ts";
import { PROTECTED_COMPANIES } from "./protected-names.data.ts";

describe("protected company names", () => {
  it("cover the whole S&P 500 and the extras", () => {
    assert.equal(PROTECTED_COMPANIES.filter((company) => company.source === "sp500").length, 500);
    assert.ok(PROTECTED_COMPANIES.some((company) => company.primary === "anthropic"));
  });

  it("match a company's own handles, whatever the separators", () => {
    for (const name of ["adobe", "adobe-inc", "atmos-energy", "atmos_energy", "atmosenergy"]) {
      assert.equal(protectedMatch(name)?.kind, "exact", name);
    }
    assert.equal(protectedMatch("microsoft")?.company.name, "Microsoft");
    assert.equal(protectedMatch("walmart")?.company.name, "Walmart");
    assert.equal(protectedMatch("google")?.company.name, "Alphabet Inc.");
    assert.equal(protectedMatch("instagram")?.company.name, "Meta Platforms");
    assert.equal(protectedMatch("anthropic")?.company.name, "Anthropic");
    assert.equal(protectedMatch("ball")?.kind, "exact");
    assert.equal(protectedMatch("ball-corp")?.kind, "exact");
  });

  it("catch digits swapped for look-alike letters", () => {
    assert.equal(protectedMatch("micr0soft")?.company.name, "Microsoft");
    assert.equal(protectedMatch("goog1e")?.company.name, "Alphabet Inc.");
  });

  it("catch a company name dressed up as its official account", () => {
    for (const name of ["microsoft-support", "adobe_official", "realtesla", "the-walmart", "nikestore"]) {
      assert.equal(protectedMatch(name)?.kind, "close", name);
    }
  });

  it("leave ordinary words that only start with a company name alone", () => {
    for (const name of ["applesauce", "targeted", "ballet", "julia", "cozimo", "visage", "metallica"]) {
      assert.equal(protectedMatch(name), null, name);
    }
  });

  it("know when a handle is shared by two companies", () => {
    const names = companiesForHandle("huntington").map((company) => company.name);
    assert.deepEqual(names.sort(), ["Huntington Bancshares", "Huntington Ingalls Industries"]);
  });

  it("explain the match", () => {
    const exact = protectedMatch("adobe")!;
    assert.equal(protectedProblem(exact, "adobe"), "@adobe is reserved for Adobe Inc.");
    assert.equal(protectedProblem(protectedMatch("walmart")!, "walmart"), "@walmart is reserved for Walmart.");
  });
});
