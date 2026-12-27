import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

export async function saveInvoiceImage(file: File): Promise<{
  url: string;
  provider: "vercel-blob" | "local" | "embedded";
  sizeBytes: number;
}> {
  const safeExt =
    file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() ||
    (file.type === "image/webp" ? "webp" : "jpg");
  const uniqueName = `purchase-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${safeExt}`;

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (blobToken) {
    const { put } = await import("@vercel/blob");
    const blob = await put(`purchases/${uniqueName}`, file, {
      access: "public",
      token: blobToken,
      contentType: file.type || "image/webp",
      cacheControlMaxAge: 31536000,
    });
    return { url: blob.url, provider: "vercel-blob", sizeBytes: file.size };
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  // On Vercel serverless (/var/task is read-only) when BLOB_READ_WRITE_TOKEN is unset,
  // return a compact data URL so bill photos still save cleanly into PostgreSQL.
  if (process.env.VERCEL) {
    const mime = file.type || "image/jpeg";
    const base64 = buffer.toString("base64");
    return {
      url: `data:${mime};base64,${base64}`,
      provider: "embedded",
      sizeBytes: buffer.length,
    };
  }

  // Local dev fallback in .data/uploads served via /api/uploads/[filename]
  try {
    const uploadsDir = path.join(process.cwd(), ".data", "uploads");
    await fs.mkdir(uploadsDir, { recursive: true });
    await fs.writeFile(path.join(uploadsDir, uniqueName), buffer);
    return {
      url: `/api/uploads/${uniqueName}`,
      provider: "local",
      sizeBytes: buffer.length,
    };
  } catch {
    const mime = file.type || "image/jpeg";
    const base64 = buffer.toString("base64");
    return {
      url: `data:${mime};base64,${base64}`,
      provider: "embedded",
      sizeBytes: buffer.length,
    };
  }
}

