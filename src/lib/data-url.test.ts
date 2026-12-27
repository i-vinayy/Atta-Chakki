import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getSafeImageHref, parseImageDataUrl } from "./data-url";

describe("parseImageDataUrl & getSafeImageHref", () => {
  it("decodes valid base64 raster image data URLs cleanly", () => {
    const sampleBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const url = `data:image/png;base64,${sampleBytes.toString("base64")}`;

    const parsed = parseImageDataUrl(url);
    assert.ok(parsed);
    assert.equal(parsed.mimeType, "image/png");
    assert.equal(parsed.ext, "png");
    assert.deepEqual(parsed.buffer, sampleBytes);
  });

  it("normalizes image/jpg mime type and tolerates whitespace in base64", () => {
    const payload = Buffer.from("fake-jpeg-bytes").toString("base64");
    const parsed = parseImageDataUrl(`data:image/jpg;charset=utf-8;base64, ${payload} `);

    assert.ok(parsed);
    assert.equal(parsed.mimeType, "image/jpeg");
    assert.equal(parsed.ext, "jpg");
    assert.equal(parsed.buffer.toString("utf8"), "fake-jpeg-bytes");
  });

  it("rejects non-image, SVG, or malformed data URLs", () => {
    assert.equal(parseImageDataUrl("https://example.com/bill.jpg"), null);
    assert.equal(
      parseImageDataUrl("data:image/svg+xml;base64,PHN2Zy8+"),
      null
    );
    assert.equal(parseImageDataUrl("data:image/webp;base64"), null);
    assert.equal(parseImageDataUrl("data:image/webp;base64,"), null);
  });

  it("routes embedded data URLs through /api/purchases/[id]/image instead of direct data: navigation", () => {
    assert.equal(
      getSafeImageHref(42, "data:image/webp;base64,UklGR=="),
      "/api/purchases/42/image"
    );
    assert.equal(
      getSafeImageHref(42, "data:image/webp;base64,UklGR==", { download: true }),
      "/api/purchases/42/image?download=1"
    );
    assert.equal(
      getSafeImageHref(42, "https://blob.vercel-storage.com/bill.webp"),
      "https://blob.vercel-storage.com/bill.webp"
    );
  });
});

