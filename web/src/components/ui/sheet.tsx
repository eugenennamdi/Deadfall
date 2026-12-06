"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetTitle = DialogPrimitive.Title;
export const SheetDescription = DialogPrimitive.Description;

export const SheetContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-40 bg-[#040507]/68 backdrop-blur-[2px]",
        "data-[state=open]:animate-[df-fade-in_220ms_cubic-bezier(0.32,0.72,0,1)_forwards]",
        "data-[state=closed]:animate-[df-fade-out_180ms_cubic-bezier(0.32,0.72,0,1)_forwards]",
      )}
    />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        "fixed inset-y-0 right-0 z-50 flex w-full max-w-[420px] flex-col border-l border-white/[0.1] bg-[#0B0E15]/98 text-[#F1F4F8] outline-none backdrop-blur-xl",
        "shadow-[-24px_0_72px_-12px_rgba(0,0,0,0.95)]",
        "data-[state=open]:animate-[df-sheet-in_280ms_cubic-bezier(0.32,0.72,0,1)_forwards]",
        "data-[state=closed]:animate-[df-sheet-out_200ms_cubic-bezier(0.32,0.72,0,1)_forwards]",
        className,
      )}
      {...props}
    >
      {children}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
));
SheetContent.displayName = "SheetContent";
