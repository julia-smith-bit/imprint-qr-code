import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import {
  generatePasscode,
  isPasscodeShape,
  normalizePasscode,
  passcodeHash,
} from "./library.ts";
import { createSessionToken, verifySessionToken } from "./session-token.ts";

describe("passcodes", () => {
  it("are 16 Crockford characters in four groups, and unique", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const code = generatePasscode();
      assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
      assert.equal(isPasscodeShape(normalizePasscode(code)), true);
      codes.add(code);
    }
    assert.equal(codes.size, 200);
  });

  it("forgive case, spaces, dashes and look-alike letters", () => {
    assert.equal(normalizePasscode("k7qm 3xrd-9pwa t2hf"), "K7QM3XRD9PWAT2HF");
    assert.equal(normalizePasscode("OIL0-0000-0000-0000"), "0110000000000000");
    assert.equal(isPasscodeShape(normalizePasscode("too-short")), false);
  });

  it("hash stably and never equal the code itself", async () => {
    const a = await passcodeHash("K7QM3XRD9PWAT2HF");
    assert.equal(a, await passcodeHash("K7QM3XRD9PWAT2HF"));
    assert.notEqual(a, await passcodeHash("K7QM3XRD9PWAT2HG"));
    assert.match(a, /^[0-9a-f]{64}$/);
  });
});

describe("session tokens", () => {
  const secret = "x".repeat(40);
  const id = "abcdefghij012345";

  const claims = { libraryId: id, sessionVersion: 3, expiresAt: 2_000_000_000_000 };

  it("verify until they expire, and carry the session version", () => {
    const token = createSessionToken(claims, secret);
    assert.deepEqual(verifySessionToken(token, secret, 1_900_000_000_000), claims);
    assert.equal(verifySessionToken(token, secret, 2_000_000_000_001), null);
  });

  it("reject tampering and the wrong secret", () => {
    const token = createSessionToken(claims, secret);
    const longer = token.replace("2000000000000", "2999999999999");
    assert.equal(verifySessionToken(longer, secret, 0), null);
    const other = token.replace(id, "zzzzzzzzzzzzzzzz");
    assert.equal(verifySessionToken(other, secret, 0), null);
    // A signed-out device can't bump its version to match a newer one.
    const bumped = token.replace(`${id}.3.`, `${id}.4.`);
    assert.equal(verifySessionToken(bumped, secret, 0), null);
    assert.equal(verifySessionToken(token, "y".repeat(40), 0), null);
    assert.equal(verifySessionToken(undefined, secret, 0), null);
    assert.equal(verifySessionToken("a.b", secret, 0), null);
  });

  it("reject tokens in the old three-part format", () => {
    const payload = `${id}.2000000000000`;
    const mac = createHmac("sha256", secret).update(payload).digest("base64url");
    assert.equal(verifySessionToken(`${payload}.${mac}`, secret, 0), null);
  });
});
