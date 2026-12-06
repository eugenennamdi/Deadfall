"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap font-display font-bold tracking-[0.12em] uppercase",
    "select-none cursor-pointer",
    "transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
    "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D]",
  ].join(" "),
  {
    variants: {
      variant: {
        primary:
          "chamfer-sm bg-[#E5A00D] text-[#07090C] shadow-[0_10px_28px_-10px_rgba(229,160,13,0.45)] hover:bg-[#F0B429]",
        emerald:
          "chamfer-sm bg-[#22B573] text-[#07090C] shadow-[0_10px_28px_-10px_rgba(34,181,115,0.4)] hover:bg-[#2BC781]",
        amber:
          "chamfer-sm bg-[#E5A00D] text-[#07090C] shadow-[0_10px_28px_-10px_rgba(229,160,13,0.45)] hover:bg-[#F0B429]",
        crimson:
          "chamfer-sm bg-[#E04646]/15 text-[#F27A7A] shadow-[0_0_0_1px_rgba(224,70,70,0.45)_inset] hover:bg-[#E04646]/25",
        surface:
          "rounded-[2px] bg-[#121721] text-[#D8E0EA] shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] hover:bg-[#18202E] hover:text-[#F1F4F8]",
        ghost:
          "rounded-[2px] bg-transparent text-[#8B95A5] hover:bg-white/[0.06] hover:text-[#F1F4F8]",
      },
      size: {
        sm: "h-8 px-3 text-[11px]",
        md: "h-9 px-4 text-[11px]",
        lg: "h-11 px-5 text-xs tracking-[0.16em]",
        icon: "h-8 w-8",
      },
    },
    defaultVariants: {
      variant: "surface",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = "Button";
