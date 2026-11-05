import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { latestOnly } from "./latest-only.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

describe("latest only", () => {
  it("applies the last step started, even when an earlier one finishes later", async () => {
    const latest = latestOnly();
    const applied: string[] = [];
    const first = deferred<string>();
    const second = deferred<string>();
    const a = latest.run(first.promise, (value) => applied.push(value));
    const b = latest.run(second.promise, (value) => applied.push(value));
    second.resolve("photo B");
    await b;
    first.resolve("photo A");
    await a;
    assert.deepEqual(applied, ["photo B"]);
  });

  it("applies nothing in flight once cancelled", async () => {
    const latest = latestOnly();
    const applied: string[] = [];
    const pending = deferred<string>();
    const run = latest.run(pending.promise, (value) => applied.push(value));
    latest.cancel();
    pending.resolve("photo A");
    await run;
    assert.equal(applied.length, 0);
    await latest.run(Promise.resolve("photo C"), (value) => applied.push(value));
    assert.deepEqual(applied, ["photo C"]);
  });
});
