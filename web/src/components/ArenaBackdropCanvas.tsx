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
  tint: string;
}

const PALETTE: Record<VfxKind, { colors: string[]; count: number; ring: number; speed: number }> = {
  tile: { colors: ["#38BDF8", "#7DD3FC", "#E0F2FE"], count: 14, ring: 52, speed: 3.2 },
  shield: { colors: ["#F59E0B", "#FBBF24", "#FEF3C7"], count: 22, ring: 110, speed: 3.8 },
  safe: { colors: ["#10B981", "#34D399", "#A7F3D0"], count: 18, ring: 72, speed: 3.4 },
  trap: { colors: ["#EF4444", "#F97316", "#FBBF24"], count: 38, ring: 140, speed: 5.4 },
  victory: { colors: ["#10B981", "#34D399", "#FBBF24", "#FDE68A"], count: 64, ring: 220, speed: 6.2 },
};

interface ArenaBackdropCanvasProps {
  accentMode: "default" | "shield" | "audited" | "architect";
}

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

    // Seed restrained ambient vault dust motes
    const motes: AmbientMote[] = Array.from({ length: 42 }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.1 - Math.random() * 0.24,
      r: 0.8 + Math.random() * 1.4,
      alpha: 0.14 + Math.random() * 0.28,
      tint: idx % 4 === 0 ? "#F59E0B" : idx % 3 === 0 ? "#10B981" : "#38BDF8",
    }));

    const unsub = subscribeVfx(({ x, y, kind }) => {
      if (reduceMotion) return;
      const spec = PALETTE[kind];
      waves.push({
        x,
        y,
        radius: 8,
        maxRadius: spec.ring,
        alpha: 0.72,
        color: spec.colors[0]!,
        lineWidth: kind === "victory" || kind === "trap" ? 2.5 : 1.5,
      });
      for (let i = 0; i < spec.count; i++) {
        const angle = (Math.PI * 2 * i) / spec.count + (Math.random() - 0.5) * 0.4;
        const speed = (0.45 + Math.random() * 0.85) * spec.speed;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.5 + Math.random() * 2.4,
          alpha: 0.95,
          decay: 0.018 + Math.random() * 0.02,
          color: spec.colors[i % spec.colors.length]!,
        });
      }
    });

    let startTs = performance.now();

    const draw = (now: number) => {
      const t = (now - startTs) * 0.001;
      ctx.clearRect(0, 0, width, height);

      // 1. Subtle volumetric diagonal vault light shaft
      const mode = accentRef.current;
      const beamColor =
        mode === "shield" || mode === "architect"
          ? "rgba(245, 158, 11, 0.055)"
          : mode === "audited"
            ? "rgba(16, 185, 129, 0.065)"
            : "rgba(56, 189, 248, 0.045)";

      const cx = width * 0.5;
      const cy = height * 0.52;

      // Ambient vault spotlight centered behind 4x4 hardware
      const radial = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.max(width, height) * 0.48);
      radial.addColorStop(0, beamColor);
      radial.addColorStop(0.55, "rgba(16, 185, 129, 0.015)");
      radial.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);

      if (!reduceMotion) {
        // 2. Slow rotating outer tactical vault ring (diegetic depth behind center arena)
        const ringRadius = Math.min(width, height) * 0.37;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * 0.05);
        ctx.strokeStyle =
          mode === "shield"
            ? "rgba(245, 158, 11, 0.09)"
            : "rgba(148, 163, 184, 0.065)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 14]);
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(-t * 0.085);
        ctx.strokeStyle =
          mode === "shield"
            ? "rgba(245, 158, 11, 0.06)"
            : "rgba(16, 185, 129, 0.06)";
        ctx.setLineDash([28, 42]);
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius * 1.14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // 3. Sweeping security laser line across the vault chamber
        const sweepY = ((t * 42) % (height + 160)) - 80;
        const laserGrad = ctx.createLinearGradient(0, sweepY - 30, 0, sweepY + 30);
        laserGrad.addColorStop(0, "rgba(0,0,0,0)");
        laserGrad.addColorStop(
          0.5,
          mode === "shield" ? "rgba(245,158,11,0.035)" : "rgba(16,185,129,0.03)",
        );
        laserGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = laserGrad;
        ctx.fillRect(0, sweepY - 30, width, 60);

        // 4. Floating encrypted dust motes
        for (const m of motes) {
          m.x += m.vx;
          m.y += m.vy;
          if (m.y < -10) {
            m.y = height + 10;
            m.x = Math.random() * width;
          }
          if (m.x < -10) m.x = width + 10;
          if (m.x > width + 10) m.x = -10;
          ctx.globalAlpha = m.alpha;
          ctx.fillStyle = m.tint;
          ctx.fillRect(m.x, m.y, m.r, m.r);
        }
        ctx.globalAlpha = 1;
      }

      // 5. Reactive shockwave rings
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i]!;
        w.radius += (w.maxRadius - w.radius) * 0.14;
        w.alpha *= 0.91;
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

      // 6. Reactive explosion / spark particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.95;
        p.vy *= 0.95;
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
