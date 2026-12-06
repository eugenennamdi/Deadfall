"use client";

import * as React from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = "end", sideOffset = 8, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      className={cn(
        "chamfer-sm z-50 w-72 bg-[#0C1017] text-[#F1F4F8] outline-none",
        "origin-[var(--radix-popover-content-transform-origin)]",
        "shadow-[0_0_0_1px_rgba(241,244,248,0.12)_inset,0_24px_64px_-12px_rgba(0,0,0,0.92)]",
        "data-[state=open]:animate-[df-pop-in_170ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
        "data-[state=closed]:animate-[df-pop-out_120ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
        className,
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = "PopoverContent";
