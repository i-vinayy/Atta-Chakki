import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDimensionSteps,
  computeScaledDimensions,
  formatBytes,
  pickSmallestCandidate,
} from "./image-compress";

describe("Adaptive image compression helpers", () => {
  it("scales dimensions proportionally without ever upscaling small images", () => {
    assert.deepEqual(computeScaledDimensions(4000, 3000, 1200), {
      width: 1200,
      height: 900,
    });
    assert.deepEqual(computeScaledDimensions(800, 600, 1200), {
      width: 800,
      height: 600,
    });
  });

  it("builds descending unique dimension steps between maxDimension and minDimension", () => {
    const steps = buildDimensionSteps(4032, 3024, 1200, 680);
    assert.deepEqual(steps, [1200, 936, 680]);

    const smallSteps = buildDimensionSteps(500, 400, 1200, 680);
    assert.deepEqual(smallSteps, [500]);
  });

  it("picks the strictly smallest non-empty candidate blob", () => {
    const winner = pickSmallestCandidate([
      { size: 140000, label: "jpg" },
      { size: 58000, label: "webp" },
      { size: 0, label: "invalid" },
      { size: 82000, label: "jpg-low" },
    ]);
    assert.equal(winner?.label, "webp");
    assert.equal(pickSmallestCandidate([]), null);
  });

  it("formats byte sizes readably for upload feedback", () => {
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(640), "640 B");
    assert.equal(formatBytes(62 * 1024), "62 KB");
    assert.equal(formatBytes(2.4 * 1024 * 1024), "2.4 MB");
  });
});
