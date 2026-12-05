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
        "fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px]",
        "data-[state=open]:animate-[df-fade-in_220ms_cubic-bezier(0.32,0.72,0,1)_forwards]",
        "data-[state=closed]:animate-[df-fade-out_180ms_cubic-bezier(0.32,0.72,0,1)_forwards]",
      )}
    />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        "fixed inset-y-2 right-2 z-50 flex w-[calc(100vw-1rem)] max-w-[420px] flex-col rounded-2xl bg-[#0B0F18]/98 text-slate-100 outline-none backdrop-blur-xl",
        "shadow-[0_0_0_1px_rgba(255,255,255,0.1),0_28px_80px_-10px_rgba(0,0,0,0.95)]",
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
