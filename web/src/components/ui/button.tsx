"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap font-mono font-semibold",
    "select-none cursor-pointer",
    "transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
    "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080A0F]",
  ].join(" "),
  {
    variants: {
      variant: {
        emerald:
          "bg-emerald-500 text-slate-950 shadow-[0_1px_0_0_rgba(255,255,255,0.28)_inset,0_10px_28px_-10px_rgba(16,185,129,0.7)] hover:bg-emerald-400",
        amber:
          "bg-amber-400 text-slate-950 shadow-[0_1px_0_0_rgba(255,255,255,0.3)_inset,0_10px_28px_-10px_rgba(245,158,11,0.65)] hover:bg-amber-300",
        sky:
          "bg-sky-400 text-slate-950 shadow-[0_1px_0_0_rgba(255,255,255,0.3)_inset,0_10px_28px_-10px_rgba(56,189,248,0.6)] hover:bg-sky-300",
        crimson:
          "bg-rose-500/15 text-rose-300 shadow-[0_0_0_1px_rgba(244,63,94,0.45)_inset] hover:bg-rose-500/25",
        surface:
          "bg-[#131926] text-slate-200 shadow-[0_0_0_1px_rgba(255,255,255,0.09)_inset,0_4px_12px_-4px_rgba(0,0,0,0.6)] hover:bg-[#192233] hover:text-white",
        ghost:
          "bg-transparent text-slate-400 hover:bg-white/[0.06] hover:text-slate-100",
      },
      size: {
        sm: "h-8 rounded-lg px-2.5 text-[11px]",
        md: "h-9 rounded-lg px-3.5 text-xs",
        lg: "h-12 rounded-xl px-5 text-xs tracking-[0.14em] uppercase",
        icon: "h-9 w-9 rounded-lg",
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
