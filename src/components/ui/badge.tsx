import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const badgeVariants = cva(
  "inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]",
        navy: "bg-[#172B4D]/8 text-[#172B4D] border-[#172B4D]/20",
        success: "bg-[#15803D]/10 text-[#15803D] border-[#15803D]/25",
        warning: "bg-[#D97706]/10 text-[#B45309] border-[#D97706]/30",
        danger: "bg-[#DC2626]/10 text-[#DC2626] border-[#DC2626]/25",
        blue: "bg-[#2563EB]/10 text-[#1D4ED8] border-[#2563EB]/25",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
