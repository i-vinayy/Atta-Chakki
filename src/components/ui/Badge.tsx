import React from "react";
import { cn } from "@/lib/money";

type BadgeTone = "green" | "terracotta" | "gold" | "teal" | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  green: "bg-ledger-greenLight text-ledger-green border-ledger-green/25",
  terracotta:
    "bg-ledger-terracottaLight text-ledger-terracotta border-ledger-terracotta/25",
  gold: "bg-ledger-goldLight text-ledger-gold border-ledger-gold/25",
  teal: "bg-ledger-tealLight text-ledger-teal border-ledger-teal/25",
  neutral: "bg-ledger-elevated text-ledger-secondary border-ledger-border",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide",
        TONE_CLASSES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

