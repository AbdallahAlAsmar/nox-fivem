'use client';

import { useEffect, useRef } from 'react';

interface SignalPulse {
  col: number;
  row: number;
  dx: number;
  dy: number;
  progress: number;
  speed: number;
  life: number;
}

/**
 * Cursor-reactive Canvas 2D coordinate & Signal Vermilion pulse field.
 * Pauses offscreen and when tab is hidden; renders a single static frame under reduced motion.
 */
export default function PrecisionFoundryCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const useStaticField = reduceMotion || window.matchMedia('(pointer: coarse)').matches;
    const STEP = 56;
    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let isVisible = true;
    let rafId = 0;
    let lastTime = performance.now();

    const pointer = { x: -9999, y: -9999, active: false };
    const pulses: SignalPulse[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(width / STEP) + 1;
      rows = Math.ceil(height / STEP) + 1;
    };

    const spawnPulse = (col: number, row: number) => {
      if (pulses.length >= 14) return;
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      const [dx, dy] = dirs[Math.floor(Math.random() * dirs.length)];
      pulses.push({
        col,
        row,
        dx,
        dy,
        progress: 0,
        speed: 1.6 + Math.random() * 1.4,
        life: 1,
      });
    };

    const drawFrame = (dt: number) => {
      ctx.clearRect(0, 0, width, height);

      const offsetX = ((width % STEP) / 2) || STEP / 2;
      const offsetY = 24;

      // Subtle coordinate crosshairs weighted by proximity to pointer
      for (let c = 0; c < cols; c++) {
        const gx = offsetX + c * STEP;
        for (let r = 0; r < rows; r++) {
          const gy = offsetY + r * STEP;
          // Edge vignette fade
          const edgeX = Math.min(gx, width - gx) / Math.max(width * 0.22, 1);
          const edgeY = Math.min(gy, height - gy) / Math.max(height * 0.25, 1);
          const vignette = Math.max(0, Math.min(1, Math.min(edgeX, edgeY)));
          if (vignette <= 0.02) continue;

          let prox = 0;
          if (pointer.active) {
            const dist = Math.hypot(gx - pointer.x, gy - pointer.y);
            prox = Math.max(0, 1 - dist / 220);
          }

          if (prox > 0.15) {
            ctx.strokeStyle = `rgba(232, 55, 8, ${(0.18 + prox * 0.52) * vignette})`;
          } else {
            ctx.strokeStyle = `rgba(65, 69, 72, ${0.34 * vignette})`;
          }

          const arm = 2.5 + prox * 2.5;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(gx - arm, gy);
          ctx.lineTo(gx + arm, gy);
          ctx.moveTo(gx, gy - arm);
          ctx.lineTo(gx, gy + arm);
          ctx.stroke();
        }
      }

      if (useStaticField) return;

      // Ambient occasional pulse even without pointer
      if (Math.random() < dt * 1.8 && cols > 2 && rows > 2) {
        spawnPulse(
          1 + Math.floor(Math.random() * (cols - 2)),
          1 + Math.floor(Math.random() * (rows - 2))
        );
      }

      // Advance & draw orthogonal signal pulses
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        p.progress += dt * p.speed;
        p.life -= dt * 0.75;
        if (p.life <= 0) {
          pulses.splice(i, 1);
          continue;
        }
        if (p.progress >= 1) {
          p.col += p.dx;
          p.row += p.dy;
          p.progress -= 1;
        }

        const x1 = offsetX + p.col * STEP;
        const y1 = offsetY + p.row * STEP;
        const x2 = x1 + p.dx * STEP;
        const y2 = y1 + p.dy * STEP;
        const headX = x1 + (x2 - x1) * p.progress;
        const headY = y1 + (y2 - y1) * p.progress;
        const tailFrac = Math.max(0, p.progress - 0.55);
        const tailX = x1 + (x2 - x1) * tailFrac;
        const tailY = y1 + (y2 - y1) * tailFrac;

        ctx.strokeStyle = `rgba(232, 55, 8, ${Math.min(0.65, p.life * 0.65)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(headX, headY);
        ctx.stroke();

        ctx.fillStyle = `rgba(232, 55, 8, ${Math.min(0.9, p.life)})`;
        ctx.fillRect(headX - 1.5, headY - 1.5, 3, 3);
      }
    };

    const loop = (now: number) => {
      if (!isVisible || document.hidden || useStaticField) {
        rafId = 0;
        return;
      }
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      drawFrame(dt);
      rafId = window.requestAnimationFrame(loop);
    };

    const startLoop = () => {
      if (!rafId && isVisible && !document.hidden && !useStaticField) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x >= 0 && x <= rect.width && y >= 0 && y <= rect.height) {
        pointer.x = x;
        pointer.y = y;
        pointer.active = true;
        if (!reduceMotion && Math.random() < 0.14) {
          const col = Math.round(x / STEP);
          const row = Math.round((y - 24) / STEP);
          spawnPulse(col, row);
        }
      } else {
        pointer.active = false;
      }
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        if (isVisible) startLoop();
      },
      { threshold: 0.01 }
    );

    const onVisibility = () => {
      if (!document.hidden) startLoop();
    };

    resize();
    drawFrame(0.016);
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);
    startLoop();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
