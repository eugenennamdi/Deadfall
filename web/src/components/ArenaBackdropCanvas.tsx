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
  tile: { colors: ["#F1F4F8", "#B8C4D4", "#8B95A5"], count: 10, ring: 46, speed: 2.8 },
  shield: { colors: ["#E5A00D", "#F0B429", "#FDE68A"], count: 18, ring: 96, speed: 3.4 },
  safe: { colors: ["#22B573", "#4ADE9D", "#D1FAE5"], count: 14, ring: 64, speed: 3.0 },
  trap: { colors: ["#E04646", "#F87171", "#E5A00D"], count: 28, ring: 124, speed: 4.8 },
  victory: { colors: ["#22B573", "#E5A00D", "#F1F4F8"], count: 48, ring: 196, speed: 5.4 },
};

interface ArenaBackdropCanvasProps {
  accentMode: "default" | "shield" | "audited" | "architect";
}

/**
 * Restrained architectural vault atmosphere:
 * calm overhead key lighting + reactive impact shockwaves & sparks on gameplay events.
 * Zero gimmicky radar rings or neon scan lasers.
 */
export function ArenaBackdropCanvas({ accentMode }: ArenaBackdropCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const accentRef = useRef(accentMode);
  accentRef.current = accentMode;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const particles: Particle[] = [];
    const waves: Shockwave[] = [];

    // Sparse monochrome tungsten vault dust motes
    const motes: AmbientMote[] = Array.from({ length: 18 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.14,
      vy: -0.06 - Math.random() * 0.14,
      r: 1 + Math.random() * 1.1,
      alpha: 0.08 + Math.random() * 0.14,
    }));

    const unsub = subscribeVfx(({ x, y, kind }) => {
      if (reduceMotion) return;
      const spec = PALETTE[kind];
      waves.push({
        x,
        y,
        radius: 6,
        maxRadius: spec.ring,
        alpha: 0.62,
        color: spec.colors[0]!,
        lineWidth: kind === "victory" || kind === "trap" ? 2 : 1.25,
      });
      for (let i = 0; i < spec.count; i++) {
        const angle = (Math.PI * 2 * i) / spec.count + (Math.random() - 0.5) * 0.35;
        const speed = (0.45 + Math.random() * 0.8) * spec.speed;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.4 + Math.random() * 1.8,
          alpha: 0.9,
          decay: 0.02 + Math.random() * 0.022,
          color: spec.colors[i % spec.colors.length]!,
        });
      }
    });

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      const mode = accentRef.current;
      const glowColor =
        mode === "shield" || mode === "architect"
          ? "rgba(229, 160, 13, 0.048)"
          : mode === "audited"
            ? "rgba(34, 181, 115, 0.048)"
            : "rgba(241, 244, 248, 0.03)";

      const cx = width * 0.5;
      const cy = height * 0.5;

      // Single restrained studio spotlight centered behind the 4x4 monolith
      const radial = ctx.createRadialGradient(cx, cy, 30, cx, cy, Math.max(width, height) * 0.44);
      radial.addColorStop(0, glowColor);
      radial.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);

      if (!reduceMotion) {
        for (const m of motes) {
          m.x += m.vx;
          m.y += m.vy;
          if (m.y < -8) {
            m.y = height + 8;
            m.x = Math.random() * width;
          }
          if (m.x < -8) m.x = width + 8;
          if (m.x > width + 8) m.x = -8;
          ctx.globalAlpha = m.alpha;
          ctx.fillStyle = "#D5DDE8";
          ctx.fillRect(m.x, m.y, m.r, m.r);
        }
        ctx.globalAlpha = 1;
      }

      // Reactive shockwave rings on gameplay actions
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i]!;
        w.radius += (w.maxRadius - w.radius) * 0.14;
        w.alpha *= 0.9;
        if (w.alpha < 0.02) {
          waves.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = w.alpha;
        ctx.strokeStyle = w.color;
        ctx.lineWidth = w.lineWidth;
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Reactive impact sparks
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
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
        ctx.restore();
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
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
