import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseLastAccount } from "./last-account.ts";

describe("parseLastAccount", () => {
  it("reads what was stored", () => {
    assert.deepEqual(
      parseLastAccount(JSON.stringify({ username: "cozimo", expiresAt: 1_800_000_000_000 })),
      {
        username: "cozimo",
        expiresAt: 1_800_000_000_000,
      },
    );
  });

  it("drops extra fields", () => {
    const parsed = parseLastAccount(
      JSON.stringify({ username: "cozimo", expiresAt: 1, passcode: "never-stored" }),
    );
    assert.deepEqual(parsed, { username: "cozimo", expiresAt: 1 });
  });

  it("treats anything malformed as nothing", () => {
    for (const raw of [
      null,
      "",
      "not json",
      "null",
      "[]",
      JSON.stringify({ username: "cozimo" }),
      JSON.stringify({ username: "<script>", expiresAt: 1 }),
      JSON.stringify({ username: "cozimo", expiresAt: "soon" }),
      JSON.stringify({ username: 42, expiresAt: 1 }),
    ]) {
      assert.equal(parseLastAccount(raw), null, String(raw));
    }
  });
});
