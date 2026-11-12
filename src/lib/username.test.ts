import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isStoredUsernameShape,
  isUsername,
  normalizeUsername,
  usernameKey,
  usernameProblem,
} from "./username.ts";

describe("usernames", () => {
  it("forgive case, spaces and a leading @", () => {
    assert.equal(normalizeUsername("  @Julia_Smith "), "julia_smith");
    assert.equal(usernameProblem(normalizeUsername("@Julia_Smith")), null);
  });

  it("accept 3 to 30 letters, numbers, hyphens and underscores, starting with a letter", () => {
    assert.equal(usernameProblem("abc"), null);
    assert.equal(usernameProblem("a".repeat(30)), null);
    assert.equal(usernameProblem("julia_2026"), null);
    assert.equal(usernameProblem("julia-smith"), null);
    assert.equal(usernameProblem("atmos-energy"), null);
    assert.equal(usernameProblem("a-b_c"), null);
    assert.match(usernameProblem("ab") ?? "", /at least 3/);
    assert.match(usernameProblem("a".repeat(31)) ?? "", /30 characters or fewer/);
    assert.match(usernameProblem("2julia") ?? "", /Start with a letter/);
    assert.match(usernameProblem("_julia") ?? "", /Start with a letter/);
    assert.match(usernameProblem("-julia") ?? "", /Start with a letter/);
    assert.match(usernameProblem("julia smith") ?? "", /only letters/);
    assert.match(usernameProblem("julia.smith") ?? "", /only letters/);
    assert.match(usernameProblem("") ?? "", /Choose a username/);
  });

  it("put hyphens and underscores between letters or numbers, one at a time", () => {
    assert.match(usernameProblem("julia--smith") ?? "", /one hyphen or underscore at a time/);
    assert.match(usernameProblem("julia-_smith") ?? "", /one hyphen or underscore at a time/);
    assert.match(usernameProblem("julia-") ?? "", /don't end with one/);
    assert.match(usernameProblem("julia_") ?? "", /don't end with one/);
  });

  it("treat hyphens and underscores as decoration", () => {
    assert.equal(usernameKey("john-doe"), "johndoe");
    assert.equal(usernameKey("john_doe"), "johndoe");
    assert.equal(usernameKey("johndoe"), "johndoe");
  });

  it("reject look-alike letters from other scripts", () => {
    // Cyrillic "а" (U+0430) looks like Latin "a".
    assert.notEqual(usernameProblem(normalizeUsername("jаne")), null);
    assert.notEqual(usernameProblem(normalizeUsername("zoë")), null);
    assert.equal(isUsername("jane"), true);
  });

  it("reserve names that read as the app or its staff", () => {
    for (const name of ["admin", "identicuz", "imprint", "lyynki", "support", "billing", "null", "root"]) {
      assert.match(usernameProblem(name) ?? "", /reserved/, name);
    }
    assert.match(usernameProblem("identicuz_help") ?? "", /reserved/);
    assert.match(usernameProblem("identicuz-team") ?? "", /reserved/);
    assert.match(usernameProblem("imprint_help") ?? "", /reserved/);
    assert.match(usernameProblem("admin-julia") ?? "", /reserved/);
    assert.match(usernameProblem("sign-in") ?? "", /reserved/);
    assert.equal(usernameProblem("julia_admin"), null);
  });

  it("reserve the website's pages and the words billing will need", () => {
    for (const name of [
      "pricing",
      "terms",
      "privacy",
      "refunds",
      "blog",
      "faq",
      "marketplace",
      "mcp",
      "link-in-bio",
      "qr_code_generator",
      "playable-ads",
      "identicus",
      "identikuz-team",
      "gnarkly",
    ]) {
      assert.match(usernameProblem(name) ?? "", /reserved/, name);
    }
  });

  it("catch reserved names spelled with look-alike characters", () => {
    for (const name of [
      "adm1n",
      "supp0rt",
      "rnoderator",
      "l0gin",
      "r00t",
      "offic1al",
      "identicu5",
      "impr1nt-team",
    ]) {
      assert.match(usernameProblem(name) ?? "", /reserved/, name);
    }
  });

  it("leave ordinary names that only contain those characters alone", () => {
    for (const name of ["turnover", "barnes", "julia5", "team5", "r00tbeer", "fern", "pr1ya"]) {
      assert.equal(usernameProblem(name), null, name);
    }
  });

  it("only treat valid strings as usernames", () => {
    assert.equal(isUsername(undefined), false);
    assert.equal(isUsername("Julia"), false); // not normalized
    assert.equal(isUsername("julia"), true);
  });

  it("store a little more than anyone may pick, for names an admin grants", () => {
    // A verified company's "@3m" or "@hp": never self-service.
    assert.equal(isStoredUsernameShape("3m"), true);
    assert.equal(isStoredUsernameShape("hp"), true);
    assert.notEqual(usernameProblem("3m"), null);
    assert.notEqual(usernameProblem("hp"), null);
    // Lookups still accept reserved names: someone holds them.
    assert.equal(isStoredUsernameShape("support"), true);
    assert.equal(isStoredUsernameShape("a"), false);
    assert.equal(isStoredUsernameShape("a".repeat(31)), false);
    assert.equal(isStoredUsernameShape("julia--smith"), false);
    assert.equal(isStoredUsernameShape("-julia"), false);
  });
});
