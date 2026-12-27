import React from "react";
import { cn } from "@/lib/money";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "surface" | "elevated" | "teal";
}

export function Card({
  className,
  variant = "surface",
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[20px] border transition-colors",
        variant === "surface" &&
          "bg-ledger-surface border-ledger-border shadow-card",
        variant === "elevated" &&
          "bg-ledger-elevated border-ledger-border shadow-card",
        variant === "teal" &&
          "bg-ledger-teal border-ledger-tealDark text-white shadow-card",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

