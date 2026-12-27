import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, purchases } from "@/db";
import { parseImageDataUrl } from "@/lib/data-url";

/**
 * Serves a purchase's attached mill bill image over HTTP so clicking
 * "Open Full Image" works for embedded PostgreSQL `data:` URLs as well as
 * cloud Blob / local upload URLs.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const purchaseId = Number(id);
    if (!Number.isInteger(purchaseId) || purchaseId <= 0) {
      return NextResponse.json(
        { error: "Invalid purchase ID" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [purchase] = await db
      .select({
        id: purchases.id,
        invoiceNumber: purchases.invoiceNumber,
        invoiceImageUrl: purchases.invoiceImageUrl,
      })
      .from(purchases)
      .where(eq(purchases.id, purchaseId));

    if (!purchase || !purchase.invoiceImageUrl) {
      return NextResponse.json(
        { error: "Bill image not found" },
        { status: 404 }
      );
    }

    const imageUrl = purchase.invoiceImageUrl.trim();
    const download = req.nextUrl.searchParams.get("download") === "1";

    if (imageUrl.slice(0, 5).toLowerCase() === "data:") {
      const parsed = parseImageDataUrl(imageUrl);
      if (!parsed) {
        return NextResponse.json(
          { error: "Unsupported or invalid bill image format" },
          { status: 400 }
        );
      }

      const safeRef =
        (purchase.invoiceNumber || String(purchase.id))
          .replace(/[^a-zA-Z0-9_-]+/g, "-")
          .replace(/^-+|-+$/g, "") || String(purchase.id);
      const disposition = download ? "attachment" : "inline";

      return new NextResponse(new Uint8Array(parsed.buffer), {
        status: 200,
        headers: {
          "Content-Type": parsed.mimeType,
          "Content-Disposition": `${disposition}; filename="mill-bill-${safeRef}.${parsed.ext}"`,
          "Cache-Control": "private, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (imageUrl.startsWith("https://") || imageUrl.startsWith("http://")) {
      return NextResponse.redirect(imageUrl);
    }

    if (imageUrl.startsWith("/") && !imageUrl.startsWith("//")) {
      return NextResponse.redirect(new URL(imageUrl, req.url));
    }

    return NextResponse.json(
      { error: "Unsupported bill image URL" },
      { status: 400 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load bill image" },
      { status: 500 }
    );
  }
}

