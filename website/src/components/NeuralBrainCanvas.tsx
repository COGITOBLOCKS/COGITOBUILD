import { useEffect, useRef } from 'react';
import type { ThemeMode } from '../hooks/useTheme';

interface NeuralBrainCanvasProps {
  pointerOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  pulseTrigger: number;
  theme: ThemeMode;
}

interface BrainNode {
  x: number;
  y: number;
  z: number;
  hemi: number;
  colorIdx: number;
  phase: number;
}

export function NeuralBrainCanvas({
  pointerOffsetRef,
  pulseTrigger,
  theme,
}: NeuralBrainCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pulseIntensityRef = useRef(0);

  useEffect(() => {
    if (pulseTrigger > 0) {
      pulseIntensityRef.current = 1;
    }
  }, [pulseTrigger]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Build 48 bilateral 3D brain hemisphere nodes (zero external assets)
    const nodes: BrainNode[] = [];
    for (let i = 0; i < 48; i++) {
      const hemi = i % 2 === 0 ? -1 : 1;
      const theta = ((i * 2.39996) % (Math.PI * 2));
      const phi = Math.acos(1 - ((i + 0.5) / 48) * 1.85);
      const r = 102 + (i % 4) * 14;
      const x = hemi * (18 + Math.abs(Math.sin(phi) * Math.cos(theta)) * r * 0.72);
      const y = Math.cos(phi) * r * 0.78;
      const z = Math.sin(phi) * Math.sin(theta) * r * 0.75;
      nodes.push({ x, y, z, hemi, colorIdx: i % 3, phase: i * 0.45 });
    }

    let width = 0;
    let height = 0;
    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth || 380;
      height = parent.clientHeight || 300;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let angleY = 0;
    let smoothTiltX = 0;
    let smoothTiltY = 0;
    let lastTs = performance.now();

    const colorsDark = ['#e8175d', '#7cc7ff', '#a78bfa'];
    const colorsLight = ['#d91456', '#0284c7', '#7c3aed'];

    const render = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      angleY += dt * 0.35;
      pulseIntensityRef.current = Math.max(0, pulseIntensityRef.current - dt * 1.35);
      const pulse = pulseIntensityRef.current;

      smoothTiltX += (pointerOffsetRef.current.y * 0.25 - smoothTiltX) * Math.min(1, dt * 6);
      smoothTiltY += (pointerOffsetRef.current.x * 0.35 - smoothTiltY) * Math.min(1, dt * 6);

      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const focal = 340;
      const cosY = Math.cos(angleY + smoothTiltY);
      const sinY = Math.sin(angleY + smoothTiltY);
      const cosX = Math.cos(smoothTiltX);
      const sinX = Math.sin(smoothTiltX);

      const projected: Array<{ sx: number; sy: number; depth: number; colorIdx: number; phase: number }> = [];

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const rx = n.x * cosY - n.z * sinY;
        const rz1 = n.x * sinY + n.z * cosY;
        const ry = n.y * cosX - rz1 * sinX;
        const rz = n.y * sinX + rz1 * cosX;

        const scale = focal / (focal + rz + 120);
        projected.push({
          sx: cx + rx * scale,
          sy: cy + ry * scale,
          depth: scale,
          colorIdx: n.colorIdx,
          phase: n.phase,
        });
      }

      const palette = theme === 'dark' ? colorsDark : colorsLight;

      // Synaptic links
      ctx.lineWidth = 1;
      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          const dx = a.sx - b.sx;
          const dy = a.sy - b.sy;
          const distSq = dx * dx + dy * dy;
          if (distSq < 3600) {
            const alpha = (1 - distSq / 3600) * (0.16 + pulse * 0.32);
            ctx.strokeStyle =
              theme === 'dark'
                ? `rgba(124, 199, 255, ${alpha.toFixed(3)})`
                : `rgba(217, 20, 86, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
      }

      // Synaptic nodes
      const tSec = now * 0.002;
      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        const radius = (1.6 + Math.sin(tSec + p.phase) * 0.45 + pulse * 1.4) * p.depth;
        ctx.fillStyle = palette[p.colorIdx];
        ctx.globalAlpha = Math.min(1, 0.45 + (p.depth - 0.5) * 0.85 + pulse * 0.25);
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, Math.max(1, radius), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [pointerOffsetRef, theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
