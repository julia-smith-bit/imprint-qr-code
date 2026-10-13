import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isUsername, normalizeUsername, usernameProblem } from "./username.ts";

describe("usernames", () => {
  it("forgive case, spaces and a leading @", () => {
    assert.equal(normalizeUsername("  @Julia_Smith "), "julia_smith");
    assert.equal(usernameProblem(normalizeUsername("@Julia_Smith")), null);
  });

  it("accept 3 to 20 letters, numbers and underscores, starting with a letter", () => {
    assert.equal(usernameProblem("abc"), null);
    assert.equal(usernameProblem("a".repeat(20)), null);
    assert.equal(usernameProblem("julia_2026"), null);
    assert.match(usernameProblem("ab") ?? "", /at least 3/);
    assert.match(usernameProblem("a".repeat(21)) ?? "", /20 characters or fewer/);
    assert.match(usernameProblem("2julia") ?? "", /Start with a letter/);
    assert.match(usernameProblem("_julia") ?? "", /Start with a letter/);
    assert.match(usernameProblem("julia-smith") ?? "", /only letters/);
    assert.match(usernameProblem("julia smith") ?? "", /only letters/);
    assert.match(usernameProblem("") ?? "", /Choose a username/);
  });

  it("reject look-alike letters from other scripts", () => {
    // Cyrillic "а" (U+0430) looks like Latin "a".
    assert.notEqual(usernameProblem(normalizeUsername("jаne")), null);
    assert.notEqual(usernameProblem(normalizeUsername("zoë")), null);
    assert.equal(isUsername("jane"), true);
  });

  it("reserve names that read as the app or its staff", () => {
    for (const name of ["admin", "imprint", "support", "billing", "null", "root"]) {
      assert.match(usernameProblem(name) ?? "", /reserved/, name);
    }
    assert.match(usernameProblem("imprint_help") ?? "", /reserved/);
    assert.match(usernameProblem("admin_julia") ?? "", /reserved/);
    assert.equal(usernameProblem("julia_admin"), null);
  });

  it("only treat valid strings as usernames", () => {
    assert.equal(isUsername(undefined), false);
    assert.equal(isUsername("Julia"), false); // not normalized
    assert.equal(isUsername("julia"), true);
  });
});
