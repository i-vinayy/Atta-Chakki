import { formatDateIN, formatINR } from "./money";

export const BUSINESS_INFO = {
  name:
    process.env.NEXT_PUBLIC_BUSINESS_NAME ||
    "जैन एंटरप्राइजेज़",
  phone: process.env.NEXT_PUBLIC_BUSINESS_PHONE || "+91 98765 43210",
  address:
    process.env.NEXT_PUBLIC_BUSINESS_ADDRESS ||
    "Plot 14, Anaj Mandi, Wholesale Grain Market",
};

/**
 * Clean phone number for WhatsApp wa.me deep link (defaults 10-digit Indian numbers to 91).
 */
export function cleanPhoneForWhatsApp(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

export interface WhatsAppInvoicePayload {
  invoiceId: number;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  invoiceDate: string | Date;
  saleType?: string;
  items: {
    productName: string;
    quantity: number;
    unitType?: string;
    ratePaise: number;
    totalPaise: number;
  }[];
  subtotalPaise: number;
  discountPaise: number;
  totalAmountPaise: number;
  paidAmountPaise: number;
  paymentStatus: string;
  originUrl?: string;
  businessName?: string;
}

export function buildWhatsAppInvoiceText(p: WhatsAppInvoicePayload): string {
  const balanceDue = Math.max(0, p.totalAmountPaise - p.paidAmountPaise);
  const shopName = p.businessName?.trim() || BUSINESS_INFO.name;
  const isRetail = String(p.saleType || "WHOLESALE").toUpperCase() === "RETAIL";
  const lines = [
    `*${shopName}*`,
    isRetail ? `🧾 *Retail Bill*` : `🧾 *Wholesale Tax / Supply Bill*`,
    `━━━━━━━━━━━━━━━━━━`,
    `*${isRetail ? "Customer" : "Shop"}:* ${p.customerName}`,
    `*Invoice #:* ${p.invoiceNumber}`,
    `*Date:* ${formatDateIN(p.invoiceDate)}`,
    ``,
    `*Items:*`,
    ...p.items.map((item, idx) => {
      const unitLabel =
        String(item.unitType || (isRetail ? "BAG" : "KATTA")).toUpperCase() ===
        "BAG"
          ? item.quantity === 1
            ? "bag"
            : "bags"
          : "katta";
      return `${idx + 1}. ${item.productName} × ${item.quantity} ${unitLabel} @ ${formatINR(item.ratePaise)} = *${formatINR(item.totalPaise)}*`;
    }),
    `━━━━━━━━━━━━━━━━━━`,
  ];

  if (p.discountPaise > 0) {
    lines.push(`Subtotal: ${formatINR(p.subtotalPaise)}`);
    lines.push(`Discount: -${formatINR(p.discountPaise)}`);
  }

  lines.push(`*Total Bill:* ${formatINR(p.totalAmountPaise)}`);
  lines.push(`Paid: ${formatINR(p.paidAmountPaise)}`);
  lines.push(
    `*Status:* ${p.paymentStatus}${balanceDue > 0 ? ` (Due: ${formatINR(balanceDue)})` : " ✅"}`
  );

  if (p.originUrl) {
    lines.push(``);
    lines.push(`📄 View / Download Bill: ${p.originUrl}/invoices/${p.invoiceId}`);
  }

  lines.push(``);
  lines.push(`Thank you for your business! 🙏`);
  return lines.join("\n");
}

export function buildWhatsAppReminderText(params: {
  partyName: string;
  balancePaise: number;
  partyType: "CUSTOMER" | "VENDOR";
  businessName?: string;
}): string {
  const amount = formatINR(Math.abs(params.balancePaise));
  const shopName = params.businessName?.trim() || BUSINESS_INFO.name;
  if (params.partyType === "CUSTOMER") {
    return [
      `Namaste *${params.partyName}* 🙏`,
      ``,
      `Gentle payment reminder from *${shopName}*.`,
      `Your pending Udhaar / Khata balance is *${amount}*.`,
      ``,
      `Please clear the due at your convenience via Cash / UPI.`,
      `Thank you!`,
    ].join("\n");
  }

  return [
    `Namaste *${params.partyName}* 🙏`,
    ``,
    `Update from *${shopName}*:`,
    `Our current payable balance in your account is *${amount}*.`,
  ].join("\n");
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const clean = cleanPhoneForWhatsApp(phone);
  const encoded = encodeURIComponent(text);
  if (!clean) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${clean}?text=${encoded}`;
}

