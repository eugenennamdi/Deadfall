"use client";

export type VfxKind = "tile" | "shield" | "safe" | "trap" | "victory";

export interface VfxBurstEvent {
  x: number; // viewport clientX (or 0.5 * window.innerWidth if omitted)
  y: number; // viewport clientY
  kind: VfxKind;
}

type Listener = (evt: VfxBurstEvent) => void;

const listeners = new Set<Listener>();

export function subscribeVfx(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitVfxBurst(kind: VfxKind, x?: number, y?: number): void {
  if (typeof window === "undefined") return;
  const cx = x ?? window.innerWidth * 0.5;
  const cy = y ?? window.innerHeight * 0.5;
  listeners.forEach((fn) => fn({ x: cx, y: cy, kind }));
}
