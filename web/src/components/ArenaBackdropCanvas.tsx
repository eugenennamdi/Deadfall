"use client";

import { useEffect, useRef } from "react";
import { subscribeVfx, type VfxKind } from "@/lib/vfxBus";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
  lineWidth: number;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

const PALETTE: Record<VfxKind, { colors: string[]; count: number; ring: number; speed: number }> = {
  tile: { colors: ["#F1F4F8", "#B8C4D4", "#8B95A5"], count: 10, ring: 48, speed: 2.8 },
  shield: { colors: ["#E5A00D", "#F0B429", "#FDE68A"], count: 18, ring: 96, speed: 3.5 },
  safe: { colors: ["#22B573", "#4ADE9D", "#D1FAE5"], count: 14, ring: 64, speed: 3.0 },
  trap: { colors: ["#E04646", "#F87171", "#E5A00D"], count: 28, ring: 124, speed: 4.8 },
  victory: { colors: ["#22B573", "#E5A00D", "#F1F4F8"], count: 48, ring: 196, speed: 5.4 },
};

interface ArenaBackdropCanvasProps {
  accentMode: "default" | "shield" | "audited" | "architect";
}

/**
 * Split-layer vault atmosphere:
 * 1) Background canvas (z-0): restrained overhead studio spotlight + sparse tungsten dust motes
 *    (pauses RAF completely when prefers-reduced-motion is active).
 * 2) Foreground combat VFX canvas (z-30, pointer-events-none): renders reactive shockwaves & sparks
 *    OVER the opaque 4×4 board so every tile tap, shield deflection, trap blast, and core breach pops.
 */
export function ArenaBackdropCanvas({ accentMode }: ArenaBackdropCanvasProps) {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const accentRef = useRef(accentMode);
  accentRef.current = accentMode;

  useEffect(() => {
    const bgCanvas = bgCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!bgCanvas || !fxCanvas) return;
    const bgCtx = bgCanvas.getContext("2d");
    const fxCtx = fxCanvas.getContext("2d");
    if (!bgCtx || !fxCtx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const drawStaticBackdrop = () => {
      bgCtx.clearRect(0, 0, width, height);
      const mode = accentRef.current;
      const glowColor =
        mode === "shield" || mode === "architect"
          ? "rgba(229, 160, 13, 0.05)"
          : mode === "audited"
            ? "rgba(34, 181, 115, 0.05)"
            : "rgba(241, 244, 248, 0.032)";
      const cx = width * 0.5;
      const cy = height * 0.5;
      const radial = bgCtx.createRadialGradient(cx, cy, 30, cx, cy, Math.max(width, height) * 0.44);
      radial.addColorStop(0, glowColor);
      radial.addColorStop(1, "rgba(0, 0, 0, 0)");
      bgCtx.fillStyle = radial;
      bgCtx.fillRect(0, 0, width, height);
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      bgCanvas.width = Math.floor(width * dpr);
      bgCanvas.height = Math.floor(height * dpr);
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCanvas.width = Math.floor(width * dpr);
      fxCanvas.height = Math.floor(height * dpr);
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reduceMotion) drawStaticBackdrop();
    };
    resize();
    window.addEventListener("resize", resize);

    if (reduceMotion) {
      drawStaticBackdrop();
      return () => window.removeEventListener("resize", resize);
    }

    const particles: Particle[] = [];
    const waves: Shockwave[] = [];
    const motes: AmbientMote[] = Array.from({ length: 18 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.14,
      vy: -0.06 - Math.random() * 0.14,
      r: 1 + Math.random() * 1.1,
      alpha: 0.08 + Math.random() * 0.14,
    }));

    const unsub = subscribeVfx(({ x, y, kind }) => {
      const spec = PALETTE[kind];
      waves.push({
        x,
        y,
        radius: 6,
        maxRadius: spec.ring,
        alpha: 0.68,
        color: spec.colors[0]!,
        lineWidth: kind === "victory" || kind === "trap" ? 2.2 : 1.35,
      });
      for (let i = 0; i < spec.count; i++) {
        const angle = (Math.PI * 2 * i) / spec.count + (Math.random() - 0.5) * 0.35;
        const speed = (0.45 + Math.random() * 0.8) * spec.speed;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.5 + Math.random() * 1.9,
          alpha: 0.92,
          decay: 0.02 + Math.random() * 0.022,
          color: spec.colors[i % spec.colors.length]!,
        });
      }
    });

    let hadFxLastFrame = false;

    const draw = () => {
      drawStaticBackdrop();

      for (const m of motes) {
        m.x += m.vx;
        m.y += m.vy;
        if (m.y < -8) {
          m.y = height + 8;
          m.x = Math.random() * width;
        }
        if (m.x < -8) m.x = width + 8;
        if (m.x > width + 8) m.x = -8;
        bgCtx.globalAlpha = m.alpha;
        bgCtx.fillStyle = "#D5DDE8";
        bgCtx.fillRect(m.x, m.y, m.r, m.r);
      }
      bgCtx.globalAlpha = 1;

      const hasFx = waves.length > 0 || particles.length > 0;
      if (hasFx || hadFxLastFrame) {
        fxCtx.clearRect(0, 0, width, height);
        for (let i = waves.length - 1; i >= 0; i--) {
          const w = waves[i]!;
          w.radius += (w.maxRadius - w.radius) * 0.14;
          w.alpha *= 0.9;
          if (w.alpha < 0.02) {
            waves.splice(i, 1);
            continue;
          }
          fxCtx.save();
          fxCtx.globalAlpha = w.alpha;
          fxCtx.strokeStyle = w.color;
          fxCtx.lineWidth = w.lineWidth;
          fxCtx.beginPath();
          fxCtx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
          fxCtx.stroke();
          fxCtx.restore();
        }

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i]!;
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.94;
          p.vy *= 0.94;
          p.alpha -= p.decay;
          if (p.alpha <= 0) {
            particles.splice(i, 1);
            continue;
          }
          fxCtx.save();
          fxCtx.globalAlpha = p.alpha;
          fxCtx.fillStyle = p.color;
          fxCtx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
          fxCtx.restore();
        }
        hadFxLastFrame = waves.length > 0 || particles.length > 0;
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      unsub();
    };
  }, []);

  return (
    <>
      <canvas
        ref={bgCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      />
      <canvas
        ref={fxCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 h-full w-full"
      />
    </>
  );
}
