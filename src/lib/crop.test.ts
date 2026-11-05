import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CROP_MIN,
  coverArea,
  cropAspect,
  fitArea,
  growCrop,
  measureRatio,
  moveCrop,
  ratioFor,
  resizeCrop,
  sameCrop,
  sanitizeCrop,
  sanitizeRatio,
  type ImageCrop,
  type ImageView,
} from "./crop.ts";

const near = (a: number, b: number, label = "") =>
  assert.ok(Math.abs(a - b) < 0.002, `${label} ${a} ≈ ${b}`);

/** The area lies whole inside the view. */
function assertInside(view: ImageView, crop: ImageCrop) {
  assert.ok(view.left <= crop.x + 0.001, "left");
  assert.ok(view.top <= crop.y + 0.001, "top");
  assert.ok(view.left + view.width >= crop.x + crop.w - 0.001, "right");
  assert.ok(view.top + view.height >= crop.y + crop.h - 0.001, "bottom");
}

describe("sanitizeCrop", () => {
  it("keeps an area inside the image, rounded", () => {
    assert.deepEqual(sanitizeCrop({ x: 0.1234, y: 0, w: 0.5, h: 1 }), {
      x: 0.123,
      y: 0,
      w: 0.5,
      h: 1,
    });
  });

  it("drops anything odd", () => {
    assert.equal(sanitizeCrop(null), undefined);
    assert.equal(sanitizeCrop({ x: 0, y: 0, w: 1 }), undefined);
    assert.equal(sanitizeCrop({ x: "0", y: 0, w: 1, h: 1 }), undefined);
    assert.equal(sanitizeCrop({ x: 0.6, y: 0, w: 0.6, h: 1 }), undefined);
    assert.equal(sanitizeCrop({ x: -0.2, y: 0, w: 0.5, h: 1 }), undefined);
    assert.equal(sanitizeCrop({ x: 0, y: 0, w: 0.01, h: 1 }), undefined);
    assert.equal(sanitizeCrop({ x: 0, y: 0, w: Number.NaN, h: 1 }), undefined);
  });

  it("keeps a sensible ratio only", () => {
    assert.equal(sanitizeRatio(1.5), 1.5);
    assert.equal(sanitizeRatio(4 / 3), 1.333);
    assert.equal(sanitizeRatio(0.1), undefined);
    assert.equal(sanitizeRatio(9), undefined);
    assert.equal(sanitizeRatio("2"), undefined);
  });
});

describe("fitArea", () => {
  it("shows a wide area whole in a tall frame, with the photo above and below", () => {
    // 2:1 photo; area: the left half's middle band; frame 3:4.
    const crop = { x: 0, y: 0.25, w: 0.5, h: 0.5 };
    const view = fitArea(0.75, 2, crop);
    assertInside(view, crop);
    near(view.width, 0.5, "width");
    near(view.left, 0, "left");
    // Taller than the photo: centred, fill above and below.
    assert.ok(view.height > 1);
    near(view.top, (1 - view.height) / 2, "top");
  });

  it("shows a tall area whole in a wide frame, with the photo beside it", () => {
    const crop = { x: 0.4, y: 0, w: 0.2, h: 1 };
    const view = fitArea(3, 1.5, crop);
    assertInside(view, crop);
    near(view.height, 1);
    near(view.width, 2);
    near(view.left, -0.5);
  });

  it("slides the view to show real photo instead of fill where it can", () => {
    const crop = { x: 0, y: 0, w: 0.2, h: 0.2 };
    const view = fitArea(1, 1, crop);
    assert.deepEqual(view, { left: 0, top: 0, width: 0.2, height: 0.2 });
    const corner = fitArea(2, 1, { x: 0.9, y: 0.4, w: 0.1, h: 0.2 });
    near(corner.width, 0.4);
    near(corner.left, 0.6);
    assertInside(corner, { x: 0.9, y: 0.4, w: 0.1, h: 0.2 });
  });

  it("keeps every area whole in every frame", () => {
    for (const ratio of [0.5, 1, 1.91, 3]) {
      for (const aspect of [0.75, 1, 16 / 9, 3]) {
        for (const crop of [
          { x: 0, y: 0, w: 1, h: 1 },
          { x: 0.3, y: 0.1, w: 0.2, h: 0.7 },
          { x: 0.7, y: 0.8, w: 0.3, h: 0.2 },
        ]) {
          const view = fitArea(aspect, ratio, crop);
          assertInside(view, crop);
          near((view.width * ratio) / view.height, aspect, "frame shape");
        }
      }
    }
  });
});

describe("fitArea for a banner (cover)", () => {
  it("fills a wide screen with the photo instead of shrinking it between bands", () => {
    // The reported case: a 3:2 photo, the area most of its height, a 1895×480 banner.
    const crop = { x: 0, y: 0.1, w: 1, h: 0.75 };
    const aspect = 1895 / 480;
    // Shown whole, the area needs a view wider than the photo: blurred bands.
    assert.ok(fitArea(aspect, 1.5, crop).width > 1);
    // As a banner the photo spans the frame, and the area's top and bottom are trimmed.
    const view = fitArea(aspect, 1.5, crop, true);
    near(view.width, 1, "width");
    near(view.left, 0, "left");
    near((view.width * 1.5) / view.height, aspect, "frame shape");
    near(view.top + view.height / 2, crop.y + crop.h / 2, "centred on the area");
  });

  it("never reaches past the photo, and shows the area whole whenever it fits", () => {
    for (const ratio of [0.5, 1, 1.5, 16 / 9, 3]) {
      for (const aspect of [0.75, 1.5, 3, 4, 5.3]) {
        for (const crop of [
          { x: 0, y: 0, w: 1, h: 1 },
          { x: 0.3, y: 0.1, w: 0.2, h: 0.7 },
          { x: 0, y: 0.6, w: 1, h: 0.4 },
          { x: 0.7, y: 0.8, w: 0.3, h: 0.2 },
        ]) {
          const view = fitArea(aspect, ratio, crop, true);
          const label = `ratio ${ratio}, frame ${aspect}, ${JSON.stringify(crop)}`;
          assert.ok(view.left >= -0.001 && view.top >= -0.001, label);
          assert.ok(view.left + view.width <= 1.001, label);
          assert.ok(view.top + view.height <= 1.001, label);
          near((view.width * ratio) / view.height, aspect, label);
          const whole = fitArea(aspect, ratio, crop);
          if (whole.width <= 1 && whole.height <= 1) assert.deepEqual(view, whole, label);
        }
      }
    }
  });

  it("starts from an area that draws like the photo before any area was chosen", () => {
    // The editor's first box is the cover area of the widest guide (a 1920 window,
    // 4:1); moving it a hair must not change a narrower screen's banner.
    const crop = coverArea(4, 1.5, 50, 50);
    for (const aspect of [1.5, 2.25, 3, 4]) {
      const view = fitArea(aspect, 1.5, crop, true);
      const expected = coverArea(aspect, 1.5, 50, 50);
      near(view.left, expected.x, `left at ${aspect}`);
      near(view.top, expected.y, `top at ${aspect}`);
      near(view.width, expected.w, `width at ${aspect}`);
      near(view.height, expected.h, `height at ${aspect}`);
    }
  });
});

describe("coverArea", () => {
  it("is what object-fit: cover shows at a position", () => {
    assert.deepEqual(coverArea(3, 1.5, 50, 0), { x: 0, y: 0, w: 1, h: 0.5 });
    assert.deepEqual(coverArea(3, 1.5, 50, 100), { x: 0, y: 0.5, w: 1, h: 0.5 });
    assert.deepEqual(coverArea(0.75, 1.5), { x: 0.25, y: 0, w: 0.5, h: 1 });
  });

  it("shows exactly itself in that frame", () => {
    const crop = coverArea(0.75, 1.91);
    const view = fitArea(0.75, 1.91, crop);
    near(view.left, crop.x);
    near(view.width, crop.w);
    near(view.top, 0);
    near(view.height, 1);
  });
});

describe("moving and resizing", () => {
  const crop = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };

  it("moves inside the image", () => {
    assert.deepEqual(moveCrop(crop, 0.1, -0.1), { x: 0.3, y: 0.1, w: 0.4, h: 0.4 });
    assert.deepEqual(moveCrop(crop, 1, 1), { x: 0.6, y: 0.6, w: 0.4, h: 0.4 });
  });

  it("pulls one side from an edge and two from a corner", () => {
    assert.deepEqual(resizeCrop(crop, "e", 0.1, 0.5), { x: 0.2, y: 0.2, w: 0.5, h: 0.4 });
    assert.deepEqual(resizeCrop(crop, "w", -0.1, 0), { x: 0.1, y: 0.2, w: 0.5, h: 0.4 });
    assert.deepEqual(resizeCrop(crop, "n", 0, 0.1), { x: 0.2, y: 0.3, w: 0.4, h: 0.3 });
    assert.deepEqual(resizeCrop(crop, "s", 0, 0.1), { x: 0.2, y: 0.2, w: 0.4, h: 0.5 });
    assert.deepEqual(resizeCrop(crop, "nw", -0.1, -0.1), { x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
    assert.deepEqual(resizeCrop(crop, "se", 0.1, 0.2), { x: 0.2, y: 0.2, w: 0.5, h: 0.6 });
  });

  it("stops at the image's edges and the smallest size", () => {
    assert.deepEqual(resizeCrop(crop, "e", 5, 0), { x: 0.2, y: 0.2, w: 0.8, h: 0.4 });
    assert.deepEqual(resizeCrop(crop, "w", -5, 0), { x: 0, y: 0.2, w: 0.6, h: 0.4 });
    assert.equal(resizeCrop(crop, "e", -5, 0).w, CROP_MIN);
    assert.equal(resizeCrop(crop, "n", 0, 5).h, CROP_MIN);
  });

  it("grows about its centre", () => {
    assert.deepEqual(growCrop(crop, 0.2, 0), { x: 0.1, y: 0.2, w: 0.6, h: 0.4 });
    assert.deepEqual(growCrop(crop, 2, 2), { x: 0, y: 0, w: 1, h: 1 });
  });

  it("compares and measures areas", () => {
    assert.ok(sameCrop(crop, { ...crop }));
    assert.ok(sameCrop(null, undefined));
    assert.ok(!sameCrop(crop, null));
    near(cropAspect({ x: 0, y: 0, w: 0.5, h: 1 }, 2), 1);
  });
});

describe("an image's ratio", () => {
  it("is measured and rounded as it's stored", () => {
    assert.equal(measureRatio(1234, 1000), 1.234);
    assert.equal(measureRatio(4000, 3000), 1.333);
    assert.equal(measureRatio(800, 0), null);
    assert.equal(measureRatio(0, 600), null);
  });

  it("comes from the image it was measured from, never the one it replaced", () => {
    const measured = { src: "data:old", ratio: 1.5 };
    assert.equal(ratioFor("data:old", null, measured), 1.5);
    // A new photo whose ratio couldn't be read: no ratio, not the old one.
    assert.equal(ratioFor("data:new", null, measured), null);
    assert.equal(ratioFor(null, null, measured), null);
    // A stored ratio always wins.
    assert.equal(ratioFor("data:new", 0.75, measured), 0.75);
  });
});
