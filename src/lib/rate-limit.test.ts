import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DOWNLOAD_MAX,
  allowRequest,
  clientKey,
  resetRateLimit,
} from "./rate-limit.ts";

describe("allowRequest", () => {
  it("allows a burst then blocks until the window resets", () => {
    resetRateLimit();
    const now = 1_000_000;
    for (let i = 0; i < DOWNLOAD_MAX; i += 1) {
      assert.equal(allowRequest("1.1.1.1", now).ok, true);
    }
    const blocked = allowRequest("1.1.1.1", now);
    assert.equal(blocked.ok, false);
    if (blocked.ok) return;
    assert.equal(blocked.retryAfterSec > 0, true);
    assert.equal(allowRequest("2.2.2.2", now).ok, true);
    assert.equal(allowRequest("1.1.1.1", now + 60_000).ok, true);
  });
});

describe("clientKey", () => {
  it("uses the first forwarded address", () => {
    const request = new Request("http://example.com", {
      headers: { "x-forwarded-for": " 8.8.8.8, 1.1.1.1" },
    });
    assert.equal(clientKey(request), "8.8.8.8");
  });
});
