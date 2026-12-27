export interface ImageCompressOptions {
  /** Target maximum file size in bytes (stops early once reached). */
  maxBytes?: number;
  /** Maximum width/height in pixels on first pass. */
  maxDimension?: number;
  /** Smallest allowed max width/height if further downscaling is needed. */
  minDimension?: number;
  /** Descending quality levels to try cleanly. */
  qualities?: number[];
}

export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  wasCompressed: boolean;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function computeScaledDimensions(
  srcWidth: number,
  srcHeight: number,
  maxDimension: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(srcWidth));
  const safeH = Math.max(1, Math.round(srcHeight));
  const longest = Math.max(safeW, safeH);
  const scale = Math.min(1, maxDimension / longest);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

export function buildDimensionSteps(
  srcWidth: number,
  srcHeight: number,
  maxDimension: number,
  minDimension: number
): number[] {
  const longest = Math.max(1, Math.round(Math.max(srcWidth, srcHeight)));
  const start = Math.min(longest, maxDimension);
  const floor = Math.min(start, Math.max(1, minDimension));
  const mid = Math.max(floor, Math.round(start * 0.78));
  const raw = [start, mid, floor];
  const unique: number[] = [];
  for (const val of raw) {
    if (val > 0 && !unique.includes(val)) unique.push(val);
  }
  return unique;
}

export function pickSmallestCandidate<T extends { size: number }>(
  candidates: ReadonlyArray<T>
): T | null {
  let best: T | null = null;
  for (const item of candidates) {
    if (item.size > 0 && (!best || item.size < best.size)) {
      best = item;
    }
  }
  return best;
}

function replaceFileExtension(name: string, ext: string): string {
  if (/\.[^.]+$/.test(name)) {
    return name.replace(/\.[^.]+$/, `.${ext}`);
  }
  return `${name}.${ext}`;
}

async function decodeImageSource(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // fall through to HTMLImageElement decoder
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: "image/webp" | "image/jpeg",
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        // Ignore silent PNG fallbacks if browser lacks encoder for requested mimeType
        if (!blob || blob.type !== mimeType) {
          resolve(null);
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

/**
 * Compresses any uploaded image to maximum practical capacity using adaptive
 * WebP / JPEG multi-pass quality and dimension scaling so Blob & DB storage
 * footprint is minimized while keeping bills/photos legible.
 */
export async function compressImageForUpload(
  file: File,
  options: ImageCompressOptions = {}
): Promise<CompressedImageResult> {
  const {
    maxBytes = 85 * 1024, // 85 KB target for legible mill invoices
    maxDimension = 1200,
    minDimension = 680,
    qualities = [0.68, 0.52, 0.38, 0.28],
  } = options;

  const unchanged = (): CompressedImageResult => ({
    file,
    originalBytes: file.size,
    compressedBytes: file.size,
    savedPercent: 0,
    wasCompressed: false,
  });

  if (
    typeof window === "undefined" ||
    !file.type.startsWith("image/") ||
    file.type === "image/svg+xml"
  ) {
    return unchanged();
  }

  let decoded: Awaited<ReturnType<typeof decodeImageSource>> | null = null;
  try {
    decoded = await decodeImageSource(file);
    const dimSteps = buildDimensionSteps(
      decoded.width,
      decoded.height,
      maxDimension,
      minDimension
    );

    const candidates: Blob[] = [];
    const canvas = document.createElement("canvas");

    outer: for (const dim of dimSteps) {
      const { width, height } = computeScaledDimensions(
        decoded.width,
        decoded.height,
        dim
      );
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) break;

      // Fill opaque white background so transparent PNGs compress cleanly to WebP/JPEG
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      decoded.draw(ctx, width, height);

      for (const q of qualities) {
        const webpBlob = await encodeCanvas(canvas, "image/webp", q);
        if (webpBlob) {
          candidates.push(webpBlob);
          if (webpBlob.size <= maxBytes) break outer;
        }

        const jpegBlob = await encodeCanvas(canvas, "image/jpeg", q);
        if (jpegBlob) {
          candidates.push(jpegBlob);
          if (jpegBlob.size <= maxBytes) break outer;
        }
      }
    }

    const best = pickSmallestCandidate(candidates);
    if (!best || best.size >= file.size) {
      return unchanged();
    }

    const ext = best.type === "image/webp" ? "webp" : "jpg";
    const compressedFile = new File(
      [best],
      replaceFileExtension(file.name || `image.${ext}`, ext),
      { type: best.type, lastModified: Date.now() }
    );

    const savedPercent =
      file.size > 0
        ? Math.max(0, Math.round(((file.size - compressedFile.size) / file.size) * 100))
        : 0;

    return {
      file: compressedFile,
      originalBytes: file.size,
      compressedBytes: compressedFile.size,
      savedPercent,
      wasCompressed: true,
    };
  } catch {
    return unchanged();
  } finally {
    decoded?.cleanup();
  }
}

export async function uploadCompressedImage(
  file: File,
  options?: ImageCompressOptions
): Promise<{
  url: string;
  provider: "vercel-blob" | "local" | "embedded";
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  wasCompressed: boolean;
}> {
  const compressed = await compressImageForUpload(file, options);
  const formData = new FormData();
  formData.append("file", compressed.file);

  const res = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Upload failed");

  return {
    url: data.url,
    provider: data.provider,
    originalBytes: compressed.originalBytes,
    compressedBytes: compressed.compressedBytes,
    savedPercent: compressed.savedPercent,
    wasCompressed: compressed.wasCompressed,
  };
}
