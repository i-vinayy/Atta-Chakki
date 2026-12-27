const SAFE_IMAGE_EXT: Record<string, { mimeType: string; ext: string }> = {
  "image/jpeg": { mimeType: "image/jpeg", ext: "jpg" },
  "image/jpg": { mimeType: "image/jpeg", ext: "jpg" },
  "image/png": { mimeType: "image/png", ext: "png" },
  "image/webp": { mimeType: "image/webp", ext: "webp" },
  "image/gif": { mimeType: "image/gif", ext: "gif" },
  "image/avif": { mimeType: "image/avif", ext: "avif" },
  "image/heic": { mimeType: "image/heic", ext: "heic" },
  "image/bmp": { mimeType: "image/bmp", ext: "bmp" },
};

export interface ParsedImageDataUrl {
  mimeType: string;
  ext: string;
  buffer: Buffer;
}

/**
 * Decodes an embedded `data:image/...` URL into safe binary image bytes.
 * Rejects non-raster image types (such as SVG) and malformed payloads.
 */
export function parseImageDataUrl(value: string): ParsedImageDataUrl | null {
  const trimmed = value.trim();
  if (trimmed.slice(0, 5).toLowerCase() !== "data:") {
    return null;
  }

  const commaIdx = trimmed.indexOf(",");
  if (commaIdx === -1) {
    return null;
  }

  const header = trimmed.slice(5, commaIdx);
  const parts = header
    .split(";")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  const rawMime = parts[0] || "";
  const safeMeta = SAFE_IMAGE_EXT[rawMime];
  if (!safeMeta) {
    return null;
  }

  const isBase64 = parts.includes("base64");
  const rawPayload = trimmed.slice(commaIdx + 1);
  if (!rawPayload) {
    return null;
  }

  let buffer: Buffer;
  if (isBase64) {
    const cleaned = rawPayload.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
      return null;
    }
    buffer = Buffer.from(cleaned, "base64");
  } else {
    try {
      buffer = Buffer.from(decodeURIComponent(rawPayload), "utf8");
    } catch {
      return null;
    }
  }

  if (buffer.length === 0) {
    return null;
  }

  return {
    mimeType: safeMeta.mimeType,
    ext: safeMeta.ext,
    buffer,
  };
}

/**
 * Maps embedded `data:` URLs to a same-origin HTTP image route because
 * browsers block opening `data:` URLs in a new top-level tab (`about:blank`).
 */
export function getSafeImageHref(
  purchaseId: number,
  imageUrl: string,
  options?: { download?: boolean }
): string {
  const trimmed = imageUrl.trim();
  if (trimmed.slice(0, 5).toLowerCase() === "data:") {
    return `/api/purchases/${purchaseId}/image${options?.download ? "?download=1" : ""}`;
  }
  return trimmed;
}

