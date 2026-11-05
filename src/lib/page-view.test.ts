import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { randomId } from "./creations.ts";
import { inCountry } from "./country-names.ts";
import { CREATION_ID_LENGTH, ITEM_ID_LENGTH, isCreationId, isItemId } from "./page-view.ts";

describe("ids", () => {
  it("are checked by the same length they're made with", () => {
    // One definition: changing a length can't make new ids fail the check.
    assert.equal(isCreationId(randomId(CREATION_ID_LENGTH)), true);
    assert.equal(isItemId(randomId(ITEM_ID_LENGTH)), true);
    assert.equal(isCreationId(randomId(CREATION_ID_LENGTH + 1)), false);
    assert.equal(isItemId(randomId(ITEM_ID_LENGTH - 1)), false);
    assert.equal(isCreationId("ABCDEFGHIJKLMNOP"), false);
    assert.equal(isCreationId(null), false);
  });
});

describe("country names in sentences", () => {
  it("take 'the' where English does", () => {
    assert.equal(inCountry("IN"), "in India");
    assert.equal(inCountry("US"), "in the United States");
    assert.equal(inCountry("GB"), "in the United Kingdom");
    assert.equal(inCountry("NL"), "in the Netherlands");
    assert.equal(inCountry("KY"), "in the Cayman Islands");
    assert.equal(inCountry("DO"), "in the Dominican Republic");
    assert.equal(inCountry("FR"), "in France");
  });
});
