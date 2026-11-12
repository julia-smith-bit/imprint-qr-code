import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashIp } from "./ip-hash.ts";

const PEPPER = "a-test-pepper-that-is-at-least-32-characters";

describe("hashIp", () => {
  it("never contains the IP", () => {
    for (const ip of ["203.0.113.7", "2001:db8::1"]) {
      const key = hashIp(ip, PEPPER);
      assert.equal(key.includes(ip), false);
      assert.match(key, /^[A-Za-z0-9_-]{22}$/);
    }
  });
  it("is stable for one IP and differs between IPs", () => {
    assert.equal(hashIp("203.0.113.7", PEPPER), hashIp("203.0.113.7", PEPPER));
    assert.notEqual(hashIp("203.0.113.7", PEPPER), hashIp("203.0.113.8", PEPPER));
  });
  it("depends on the pepper, so a leaked table can't be reversed without it", () => {
    assert.notEqual(hashIp("203.0.113.7", PEPPER), hashIp("203.0.113.7", `${PEPPER}x`));
  });
  it("keeps the dev placeholder readable", () => {
    assert.equal(hashIp("local", PEPPER), "local");
  });
});
