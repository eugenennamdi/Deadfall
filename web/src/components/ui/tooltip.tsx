"use client";

import * as React from "react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={320} skipDelayDuration={550}>
      {children}
    </TooltipPrimitive.Provider>
  );
}

export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export const TooltipContent = React.forwardRef<
  React.ComponentRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 6, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        "z-50 max-w-xs rounded-lg bg-[#141B29] px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-slate-200",
        "origin-[var(--radix-tooltip-content-transform-origin)]",
        "shadow-[0_0_0_1px_rgba(255,255,255,0.12),0_12px_32px_-8px_rgba(0,0,0,0.85)]",
        "data-[state=delayed-open]:animate-[df-pop-in_130ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
        "data-[state=closed]:animate-[df-pop-out_100ms_ease-out_forwards]",
        className,
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = "TooltipContent";
