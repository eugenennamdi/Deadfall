"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    hideClose?: boolean;
  }
>(({ className, children, hideClose, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-50 bg-black/75 backdrop-blur-md",
        "data-[state=open]:animate-[df-fade-in_180ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
        "data-[state=closed]:animate-[df-fade-out_140ms_ease-out_forwards]",
      )}
    />
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4">
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          "pointer-events-auto w-full max-w-lg",
          "rounded-2xl bg-[#0D121C] p-1.5 text-slate-100 outline-none",
          "shadow-[0_0_0_1px_rgba(255,255,255,0.1),0_30px_90px_-15px_rgba(0,0,0,0.9),0_0_60px_-20px_rgba(16,185,129,0.18)]",
          "data-[state=open]:animate-[df-modal-in_200ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
          "data-[state=closed]:animate-[df-modal-out_140ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
          className,
        )}
        {...props}
      >
        <div className="relative rounded-[10px] bg-[#101622] shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset]">
          {children}
          {!hideClose && (
            <DialogPrimitive.Close
              aria-label="Close"
              className="absolute top-3.5 right-3.5 flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.04] text-slate-400 shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset] transition-[transform,background-color,color] duration-150 hover:bg-white/[0.1] hover:text-white active:scale-[0.95]"
            >
              <X weight="bold" className="h-3.5 w-3.5" />
            </DialogPrimitive.Close>
          )}
        </div>
      </DialogPrimitive.Content>
    </div>
  </DialogPrimitive.Portal>
));
DialogContent.displayName = "DialogContent";

export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;
