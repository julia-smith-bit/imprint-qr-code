import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dropTarget, moveItem, positionOptions, shortLabel } from "./reorder.ts";

const list = ["a", "b", "c", "d", "e"];

describe("moveItem", () => {
  it("inserts the row at its new position, shifting the rows between", () => {
    assert.deepEqual(moveItem(list, 4, 1), ["a", "e", "b", "c", "d"]);
    assert.deepEqual(moveItem(list, 0, 3), ["b", "c", "d", "a", "e"]);
    assert.deepEqual(moveItem(list, 0, 4), ["b", "c", "d", "e", "a"]);
    assert.deepEqual(moveItem(list, 4, 0), ["e", "a", "b", "c", "d"]);
  });

  it("leaves the list as it is for the same index or out of range", () => {
    assert.deepEqual(moveItem(list, 2, 2), list);
    assert.deepEqual(moveItem(list, -1, 2), list);
    assert.deepEqual(moveItem(list, 2, 5), list);
    assert.deepEqual(moveItem(list, 1.5, 2), list);
  });

  it("never changes the list it was given", () => {
    const copy = [...list];
    moveItem(list, 0, 4);
    assert.deepEqual(list, copy);
  });
});

describe("dropTarget", () => {
  it("accounts for the dragged row leaving its old place", () => {
    // Dragging "b" (1) to just before "e" (4) lands it at index 3.
    assert.equal(dropTarget(1, 4), 3);
    assert.deepEqual(moveItem(list, 1, dropTarget(1, 4)), ["a", "c", "d", "b", "e"]);
    // To the very end.
    assert.deepEqual(moveItem(list, 1, dropTarget(1, 5)), ["a", "c", "d", "e", "b"]);
    // Upward moves need no correction.
    assert.equal(dropTarget(3, 0), 0);
    assert.equal(dropTarget(2, 2), 2);
    assert.equal(dropTarget(2, 3), 2);
  });
});

describe("positionOptions", () => {
  it("names what sits at each position, and marks the row being moved", () => {
    assert.deepEqual(
      positionOptions(["Order", "Menu"], 1, (row) => `Link: ${row}`),
      [
        { value: 0, label: "1 · Link: Order" },
        { value: 1, label: "2 · Link: Menu (this one)" },
      ],
    );
  });

  it("cuts long labels", () => {
    assert.equal(
      shortLabel("Open Tuesday to Sunday, 8 am to 4 pm"),
      "Open Tuesday to Sunday, 8 a…",
    );
    assert.equal(shortLabel("  Short \n label "), "Short label");
  });
});
