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
        "fixed inset-0 z-50 bg-[#040507]/82 backdrop-blur-md",
        "data-[state=open]:animate-[df-fade-in_180ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
        "data-[state=closed]:animate-[df-fade-out_140ms_ease-out_forwards]",
      )}
    />
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4">
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          "chamfer-md pointer-events-auto relative max-h-[90dvh] w-full max-w-lg overflow-y-auto",
          "bg-[#0C1017] text-[#F1F4F8] outline-none",
          "shadow-[0_0_0_1px_rgba(241,244,248,0.12)_inset,0_32px_96px_-16px_rgba(0,0,0,0.95)]",
          "data-[state=open]:animate-[df-modal-in_200ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
          "data-[state=closed]:animate-[df-modal-out_140ms_cubic-bezier(0.23,1,0.32,1)_forwards]",
          className,
        )}
        {...props}
      >
        {children}
        {!hideClose && (
          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute top-3.5 right-3.5 flex h-7 w-7 items-center justify-center rounded-[2px] bg-[#141A24] text-[#8B95A5] shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset] transition-[transform,background-color,color] duration-150 hover:bg-[#1C2432] hover:text-[#F1F4F8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A00D] active:scale-[0.95]"
          >
            <X weight="bold" className="h-3.5 w-3.5" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </div>
  </DialogPrimitive.Portal>
));
DialogContent.displayName = "DialogContent";

export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;
