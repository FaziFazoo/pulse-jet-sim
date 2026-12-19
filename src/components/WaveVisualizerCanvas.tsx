'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Flame,
  Gauge,
  Wind,
  Layers,
  Activity,
} from 'lucide-react';
import { CAMPAIGN_BENCHMARKS, SENSOR_1_MM, SENSOR_2_MM, SimulationParams } from '@/lib/bogoi-dataset';
import { ColormapName, getColormapLut, getCssGradient, getRgbString } from '@/lib/colormaps';
import {
  CYCLE_STAGES,
  LiveTelemetry,
  PLENUM_START_M,
  Quasi1DSolver,
} from '@/lib/solver/kernel';

export type FieldMode = 'pressure' | 'temperature' | 'mach';
export type ProfileViewMode = 'both' | 'profile' | 'xt';

interface WaveVisualizerCanvasProps {
  solverRef: React.MutableRefObject<Quasi1DSolver | null>;
  params: SimulationParams;
  telemetry: LiveTelemetry;
  isPlaying: boolean;
  timeScale: number;
  renderTick: number;
  onTogglePlay: () => void;
  onStep: () => void;
  onReset: () => void;
  onChangeTimeScale: (scale: number) => void;
}

const TIME_SCALES = [
  { label: '0.25×', value: 0.25 },
  { label: '0.5×', value: 0.5 },
  { label: '1×', value: 1.0 },
  { label: '2×', value: 2.0 },
  { label: '4×', value: 4.0 },
];

export default function WaveVisualizerCanvas({
  solverRef,
  params,
  telemetry,
  isPlaying,
  timeScale,
  renderTick,
  onTogglePlay,
  onStep,
  onReset,
  onChangeTimeScale,
}: WaveVisualizerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fieldMode, setFieldMode] = useState<FieldMode>('pressure');
  const [viewMode, setViewMode] = useState<ProfileViewMode>('both');
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setContainerWidth(Math.max(0, Math.round(el.clientWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cmap: ColormapName =
    fieldMode === 'pressure' ? 'turbo' : fieldMode === 'temperature' ? 'plasma' : 'viridis';
  const fieldRange =
    fieldMode === 'pressure'
      ? { min: 0.8, max: params.campaign === 'H2O2' ? 9.5 : 7.0, unit: 'bar', label: 'Pressure' }
      : fieldMode === 'temperature'
      ? { min: 280, max: params.campaign === 'H2O2' ? 3200 : 2500, unit: 'K', label: 'Temperature' }
      : { min: 0.0, max: 1.55, unit: 'M', label: 'Mach Number' };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const solver = solverRef.current;
    if (!canvas || !container || !solver) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(320, containerWidth || container.clientWidth);
    const height = viewMode === 'both' ? 430 : 290;

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Background obsidian panel with subtle engineering grid
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(30, 41, 59, 0.42)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < width; gx += 36) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, height);
      ctx.stroke();
    }
    for (let gy = 0; gy < height; gy += 36) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
      ctx.stroke();
    }

    const padLeft = 58;
    const padRight = 108; // Reserve room for supersonic Mach disk exhaust plume!
    const drawW = Math.max(180, width - padLeft - padRight);
    const lM = params.exhaustLengthMm * 1e-3;
    const totalLenM = lM - PLENUM_START_M;

    const xToPx = (xM: number) => padLeft + ((xM - PLENUM_START_M) / totalLenM) * drawW;

    const tubeCenterY = 98;
    const tubeHalfH = 30;
    const cavityHalfH = 44;
    const valveThroatH = 19;
    const lut = getColormapLut(cmap);

    const getVal = (i: number) => {
      if (fieldMode === 'pressure') return solver.pressure[i] * 1e-5;
      if (fieldMode === 'temperature') return solver.temperature[i];
      return Math.abs(solver.mach[i]);
    };

    const normVal = (v: number) =>
      Math.max(0, Math.min(1, (v - fieldRange.min) / (fieldRange.max - fieldRange.min)));

    // --- 1. Draw Hartmann-Sprenger Resonator Cavity outer housing ---
    const xCavStart = xToPx(-0.02);
    const xCavEnd = xToPx(0);
    const xTubeEnd = xToPx(lM);
    const xInletStart = xToPx(PLENUM_START_M);
    const xValveThroat = xToPx(-0.05);

    // Subtle cavity acoustic glow during Resonance (01) and Coupling (03)
    const stageId = telemetry.stage.id;
    if (stageId === 1 || stageId === 3) {
      const pulse = 0.25 + 0.2 * Math.sin(telemetry.phase * Math.PI * 16);
      const grad = ctx.createRadialGradient(
        (xCavStart + xCavEnd) * 0.5,
        tubeCenterY,
        4,
        (xCavStart + xCavEnd) * 0.5,
        tubeCenterY,
        52
      );
      if (stageId === 3 && !telemetry.currentCycleMisfire) {
        grad.addColorStop(0, `rgba(251, 146, 60, ${pulse + 0.22})`);
        grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      } else {
        grad.addColorStop(0, `rgba(56, 189, 248, ${pulse})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(xCavStart - 30, tubeCenterY - 64, xCavEnd - xCavStart + 60, 128);
    }

    // Build combustor inner wall clip path
    const traceTubePath = () => {
      ctx.beginPath();
      // Top contour
      ctx.moveTo(xInletStart, tubeCenterY - tubeHalfH - 4);
      ctx.lineTo(xValveThroat, tubeCenterY - valveThroatH);
      ctx.lineTo(xCavStart, tubeCenterY - tubeHalfH);
      ctx.lineTo(xCavStart, tubeCenterY - cavityHalfH);
      ctx.lineTo(xCavEnd, tubeCenterY - cavityHalfH);
      ctx.lineTo(xCavEnd, tubeCenterY - tubeHalfH);
      ctx.lineTo(xTubeEnd, tubeCenterY - tubeHalfH);
      // Exit plane
      ctx.lineTo(xTubeEnd, tubeCenterY + tubeHalfH);
      // Bottom contour
      ctx.lineTo(xCavEnd, tubeCenterY + tubeHalfH);
      ctx.lineTo(xCavEnd, tubeCenterY + cavityHalfH);
      ctx.lineTo(xCavStart, tubeCenterY + cavityHalfH);
      ctx.lineTo(xCavStart, tubeCenterY + tubeHalfH);
      ctx.lineTo(xValveThroat, tubeCenterY + valveThroatH);
      ctx.lineTo(xInletStart, tubeCenterY + tubeHalfH + 4);
      ctx.closePath();
    };

    // Fill tube interior with live colormap cells
    ctx.save();
    traceTubePath();
    ctx.clip();

    const n = solver.n;
    const cellW = drawW / n;
    for (let i = 0; i < n; i++) {
      const nv = normVal(getVal(i));
      const cx = padLeft + i * cellW;
      ctx.fillStyle = getRgbString(lut, nv);
      ctx.fillRect(cx - 0.6, tubeCenterY - cavityHalfH - 4, cellW + 1.4, (cavityHalfH + 4) * 2);
    }

    // Subtle internal shock front highlight ribbon
    if ((stageId === 3 || stageId === 4) && !telemetry.currentCycleMisfire && solver.shockFrontXM > -0.01 && solver.shockFrontXM < lM) {
      const sx = xToPx(solver.shockFrontXM);
      const sg = ctx.createLinearGradient(sx - 18, 0, sx + 8, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.75, 'rgba(255,255,255,0.45)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(sx - 18, tubeCenterY - cavityHalfH, 26, cavityHalfH * 2);
    }

    // Animated vortex swirl lines during Resonance (01)
    if (stageId === 1) {
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
      ctx.lineWidth = 1.4;
      const cx = (xCavStart + xCavEnd) * 0.5;
      const spin = telemetry.phase * 18 * Math.PI;
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        const dir = k === 0 ? -1 : 1;
        ctx.arc(cx, tubeCenterY + dir * 24, 11, spin * dir, spin * dir + Math.PI * 1.2);
        ctx.stroke();
      }
    }

    // Metallic cylinder inner highlight sheen
    const sheen = ctx.createLinearGradient(0, tubeCenterY - tubeHalfH, 0, tubeCenterY + tubeHalfH);
    sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
    sheen.addColorStop(0.28, 'rgba(255,255,255,0.03)');
    sheen.addColorStop(0.85, 'rgba(0,0,0,0.28)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = sheen;
    ctx.fillRect(xInletStart, tubeCenterY - cavityHalfH, xTubeEnd - xInletStart, cavityHalfH * 2);

    ctx.restore();

    // Draw outer tube steel walls
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.2;
    traceTubePath();
    ctx.stroke();

    // Aerodynamic Valve animated flow/closure vanes at throat
    const vc = telemetry.valveClosure;
    ctx.save();
    ctx.strokeStyle = vc > 0.65 ? '#f59e0b' : '#38bdf8';
    ctx.lineWidth = 2;
    const arrowAlpha = 1 - vc * 0.7;
    if (arrowAlpha > 0.15 && stageId !== 3) {
      ctx.globalAlpha = arrowAlpha;
      const shift = (telemetry.phase * 60) % 18;
      for (let a = 0; a < 2; a++) {
        const ax = xInletStart + 10 + shift * 0.7 + a * 12;
        if (ax < xValveThroat + 8) {
          ctx.beginPath();
          ctx.moveTo(ax - 6, tubeCenterY - 7 + a * 14);
          ctx.lineTo(ax, tubeCenterY - 7 + a * 14);
          ctx.lineTo(ax - 4, tubeCenterY - 10 + a * 14);
          ctx.stroke();
        }
      }
    }
    // Red/amber valve-closed barrier pulse during ignition coupling
    if (vc > 0.6) {
      ctx.globalAlpha = (vc - 0.6) * 2.2;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(xValveThroat, tubeCenterY - valveThroatH + 2);
      ctx.lineTo(xValveThroat, tubeCenterY + valveThroatH - 2);
      ctx.stroke();
    }
    ctx.restore();

    // Spark Plug & Plasma Flash at x = 0 (cavity exit)
    const xSpark = xToPx(0.0);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(xSpark, tubeCenterY - cavityHalfH - 12);
    ctx.lineTo(xSpark, tubeCenterY - cavityHalfH + 6);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(xSpark - 4, tubeCenterY - cavityHalfH - 16, 8, 5);

    if (telemetry.sparkActive) {
      const sparkGrad = ctx.createRadialGradient(xSpark, tubeCenterY - 16, 2, xSpark, tubeCenterY - 16, 28);
      sparkGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      sparkGrad.addColorStop(0.35, telemetry.currentCycleMisfire ? 'rgba(248, 113, 113, 0.85)' : 'rgba(56, 189, 248, 0.95)');
      sparkGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = sparkGrad;
      ctx.beginPath();
      ctx.arc(xSpark, tubeCenterY - 16, 28, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- 2. Supersonic Exhaust Plume & Mach Disk Diamonds ---
    const plumeIntensity =
      stageId === 4
        ? Math.max(0.15, 1.0 - (telemetry.phase - 0.72) * 2.8)
        : stageId === 3 && telemetry.phase > 0.64
        ? (telemetry.phase - 0.64) * 8
        : 0.08;
    const effPlume = telemetry.currentCycleMisfire ? plumeIntensity * 0.25 : plumeIntensity;
    const plumeLen = (params.campaign === 'H2O2' ? 84 : 64) * effPlume * (telemetry.exitMach / 1.15);

    if (plumeLen > 6) {
      const pg = ctx.createLinearGradient(xTubeEnd, 0, xTubeEnd + plumeLen, 0);
      if (params.campaign === 'H2O2') {
        pg.addColorStop(0, `rgba(251, 191, 36, ${0.72 * effPlume})`);
        pg.addColorStop(0.38, `rgba(16, 185, 129, ${0.42 * effPlume})`);
        pg.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else {
        pg.addColorStop(0, `rgba(251, 146, 60, ${0.65 * effPlume})`);
        pg.addColorStop(0.42, `rgba(56, 189, 248, ${0.32 * effPlume})`);
        pg.addColorStop(1, 'rgba(56, 189, 248, 0)');
      }
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.moveTo(xTubeEnd, tubeCenterY - tubeHalfH + 3);
      ctx.lineTo(xTubeEnd + plumeLen, tubeCenterY - tubeHalfH * 0.35);
      ctx.lineTo(xTubeEnd + plumeLen + 14, tubeCenterY);
      ctx.lineTo(xTubeEnd + plumeLen, tubeCenterY + tubeHalfH * 0.35);
      ctx.lineTo(xTubeEnd, tubeCenterY + tubeHalfH - 3);
      ctx.closePath();
      ctx.fill();

      // Draw Mach Disk Shock Diamonds when supersonic (M >= 1.0)
      if (telemetry.exitMach >= 1.0 && !telemetry.currentCycleMisfire) {
        const diamonds = params.campaign === 'H2O2' ? 3 : 2;
        ctx.strokeStyle = `rgba(254, 249, 195, ${0.72 * effPlume})`;
        ctx.lineWidth = 1.4;
        for (let d = 0; d < diamonds; d++) {
          const dx0 = xTubeEnd + d * 24 + 4;
          const dw = 20 - d * 3;
          const dh = (tubeHalfH - 8) * (1 - d * 0.24);
          if (dx0 + dw < xTubeEnd + plumeLen + 8) {
            ctx.beginPath();
            ctx.moveTo(dx0, tubeCenterY);
            ctx.lineTo(dx0 + dw * 0.5, tubeCenterY - dh);
            ctx.lineTo(dx0 + dw, tubeCenterY);
            ctx.lineTo(dx0 + dw * 0.5, tubeCenterY + dh);
            ctx.closePath();
            ctx.stroke();
          }
        }
      }

      // Mach badge beside plume
      ctx.fillStyle = telemetry.exitMach >= 1.0 ? '#10b981' : '#94a3b8';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`M ${telemetry.exitMach.toFixed(2)}`, xTubeEnd + 6, tubeCenterY - tubeHalfH - 10);
      if (telemetry.exitMach >= 1.15) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText('MACH DISK', xTubeEnd + 6, tubeCenterY + tubeHalfH + 14);
      }
    }

    // --- 3. Sensor 1 (36 mm) & Sensor 2 (136 mm) dashed markers ---
    const xS1 = xToPx(SENSOR_1_MM * 1e-3);
    const xS2 = xToPx(SENSOR_2_MM * 1e-3);

    const drawSensorMarker = (sx: number, label: string, valBar: number, color: string) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, 26);
      ctx.lineTo(sx, height - 18);
      ctx.stroke();
      ctx.setLineDash([]);

      // Probe pill badge
      ctx.fillStyle = '#0b111b';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(sx - 31, 8, 62, 20, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${label}`, sx, 21);

      // Live bar chip right under tube
      ctx.fillStyle = 'rgba(11, 17, 27, 0.92)';
      ctx.beginPath();
      ctx.roundRect(sx - 26, tubeCenterY + tubeHalfH + 8, 52, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(`${valBar.toFixed(2)} b`, sx, tubeCenterY + tubeHalfH + 19);
      ctx.restore();
    };

    drawSensorMarker(xS1, 'S1 · 36mm', telemetry.s1Bar, '#38bdf8');
    drawSensorMarker(xS2, 'S2 · 136mm', telemetry.s2Bar, '#10b981');

    // Schematic text labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    const isNarrow = width < 480;
    ctx.fillText('AERO VALVE', (xInletStart + xCavStart) * 0.5, tubeCenterY - tubeHalfH - 12);
    ctx.fillText(
      isNarrow ? 'H–S' : 'H–S CAVITY',
      (xCavStart + xCavEnd) * 0.5 - (isNarrow ? 6 : 0),
      tubeCenterY - cavityHalfH - (isNarrow ? 10 : 22)
    );
    ctx.fillText(
      isNarrow ? `L = ${params.exhaustLengthMm} mm` : `COMBUSTOR L = ${params.exhaustLengthMm} mm`,
      (xCavEnd + xTubeEnd) * 0.5 + (isNarrow ? 26 : 24),
      tubeCenterY - tubeHalfH - 12
    );

    // Axis ticks along bottom of tube
    ctx.fillStyle = '#64748b';
    ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('0', xCavEnd - (isNarrow ? 8 : 0), tubeCenterY + cavityHalfH + 14);
    ctx.fillText(`${params.exhaustLengthMm} mm`, xTubeEnd, tubeCenterY + cavityHalfH + 14);

    // --- 4. 1D Spatial Wave Profile Plot ---
    const drawProfile = (topY: number, plotH: number) => {
      // Panel box
      ctx.fillStyle = 'rgba(11, 17, 27, 0.72)';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.fillRect(padLeft, topY, drawW, plotH);
      ctx.strokeRect(padLeft, topY, drawW, plotH);

      // Horizontal guide lines
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
      ctx.fillStyle = '#64748b';
      ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'right';
      for (let g = 0; g <= 4; g++) {
        const frac = g / 4;
        const gy = topY + plotH - frac * plotH;
        if (g > 0 && g < 4) {
          ctx.beginPath();
          ctx.moveTo(padLeft, gy);
          ctx.lineTo(padLeft + drawW, gy);
          ctx.stroke();
        }
        const labelVal = fieldRange.min + frac * (fieldRange.max - fieldRange.min);
        ctx.fillText(
          fieldMode === 'temperature' ? `${Math.round(labelVal)}` : labelVal.toFixed(1),
          padLeft - 6,
          gy + 3
        );
      }

      // Draw 1.5 bar Kulite threshold line when viewing Pressure
      if (fieldMode === 'pressure') {
        const threshY = topY + plotH - normVal(params.filterThresholdBar) * plotH;
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(padLeft, threshY);
        ctx.lineTo(padLeft + drawW, threshY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#f59e0b';
        ctx.textAlign = 'left';
        ctx.font = '600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`${params.filterThresholdBar.toFixed(1)} bar filter`, padLeft + 6, threshY - 3);
        ctx.restore();
      }

      // Line gradient fill
      const areaGrad = ctx.createLinearGradient(0, topY, 0, topY + plotH);
      if (fieldMode === 'pressure') {
        areaGrad.addColorStop(0, 'rgba(249, 115, 22, 0.42)');
        areaGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.18)');
        areaGrad.addColorStop(1, 'rgba(16, 185, 129, 0.02)');
      } else if (fieldMode === 'temperature') {
        areaGrad.addColorStop(0, 'rgba(250, 204, 21, 0.42)');
        areaGrad.addColorStop(0.6, 'rgba(217, 70, 239, 0.18)');
        areaGrad.addColorStop(1, 'rgba(13, 8, 135, 0.02)');
      } else {
        areaGrad.addColorStop(0, 'rgba(16, 185, 129, 0.42)');
        areaGrad.addColorStop(1, 'rgba(16, 185, 129, 0.02)');
      }

      ctx.beginPath();
      let maxV = -Infinity;
      let maxX = padLeft;
      let maxY = topY + plotH;

      for (let i = 0; i < n; i++) {
        const v = getVal(i);
        const nv = normVal(v);
        const px = xToPx(solver.x[i]);
        const py = topY + plotH - nv * plotH;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        if (v > maxV) {
          maxV = v;
          maxX = px;
          maxY = py;
        }
      }
      ctx.strokeStyle =
        fieldMode === 'pressure' ? '#38bdf8' : fieldMode === 'temperature' ? '#fb923c' : '#10b981';
      ctx.lineWidth = 2.1;
      ctx.stroke();

      ctx.lineTo(xToPx(solver.x[n - 1]), topY + plotH);
      ctx.lineTo(xToPx(solver.x[0]), topY + plotH);
      ctx.closePath();
      ctx.fillStyle = areaGrad;
      ctx.fill();

      // Peak marker dot
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(maxX, maxY, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = maxX > padLeft + drawW - 70 ? 'right' : 'left';
      const labelOffset = maxX > padLeft + drawW - 70 ? -8 : 8;
      ctx.fillText(
        `Peak ${fieldMode === 'temperature' ? Math.round(maxV) : maxV.toFixed(2)} ${fieldRange.unit}`,
        maxX + labelOffset,
        Math.max(topY + 12, maxY - 2)
      );

      // Title label
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'left';
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(`1D ${fieldRange.label.toUpperCase()} PROFILE (${fieldRange.unit})`, padLeft + 8, topY - 6);
    };

    // --- 5. x-t Space-Time Wave Diagram ---
    const drawXtDiagram = (topY: number, plotH: number) => {
      ctx.fillStyle = '#070b12';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.fillRect(padLeft, topY, drawW, plotH);

      const cols = solver.xtCols;
      const rows = solver.xtRows;
      const rowH = plotH / cols;
      const colW = drawW / rows;
      const pLut = getColormapLut('turbo');

      for (let t = 0; t < cols; t++) {
        // Newest sample at bottom, scrolling upward
        const srcCol = (solver.xtWriteCol + t) % cols;
        const offset = srcCol * rows;
        const py = topY + (t / cols) * plotH;
        for (let i = 0; i < rows; i++) {
          const val = solver.xtPressure[offset + i];
          if (val <= 0.01) continue;
          const idx = Math.min(255, Math.max(0, Math.round(val * 255))) * 3;
          ctx.fillStyle = `rgb(${pLut[idx]},${pLut[idx + 1]},${pLut[idx + 2]})`;
          ctx.fillRect(padLeft + i * colW, py, colW + 0.7, rowH + 0.7);
        }
      }

      ctx.strokeRect(padLeft, topY, drawW, plotH);

      // Sensor vertical reference lines overlaid on x-t diagram
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(xS1, topY);
      ctx.lineTo(xS1, topY + plotH);
      ctx.moveTo(xS2, topY);
      ctx.lineTo(xS2, topY + plotH);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('x–t WAVE DIAGRAM (PRESSURE STREAKLINES · TIME ↓)', padLeft + 8, topY - 6);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748b';
      ctx.fillText('older', padLeft - 6, topY + 10);
      ctx.fillText('now', padLeft - 6, topY + plotH - 2);
    };

    if (viewMode === 'profile') {
      drawProfile(182, 92);
    } else if (viewMode === 'xt') {
      drawXtDiagram(182, 92);
    } else {
      drawProfile(180, 108);
      drawXtDiagram(314, 100);
    }
  }, [renderTick, containerWidth, params, telemetry, fieldMode, viewMode, cmap, fieldRange.min, fieldRange.max, fieldRange.unit, fieldRange.label, solverRef]);

  const bench = CAMPAIGN_BENCHMARKS[params.campaign];

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 shadow-2xl overflow-hidden">
      {/* Top Visualizer Header & 4-Stage Progress Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3 bg-[#090e17]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
            <Activity className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-slate-100">
                Live 4-Stage Valveless PDC Wave Visualizer
              </h2>
              <span className="hidden sm:inline-flex items-center rounded-full border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                Case #{telemetry.caseId}/256
              </span>
              {telemetry.currentCycleMisfire ? (
                <span className="inline-flex items-center rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-300">
                  MISFIRE CYCLE
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  DETONATION
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {telemetry.stage.code}. {telemetry.stage.label} — {telemetry.stage.description}
            </p>
          </div>
        </div>

        {/* Field & View Switchers */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-800 bg-slate-950/80 p-0.5">
            {(
              [
                { id: 'pressure', label: 'P (bar)', icon: Gauge },
                { id: 'temperature', label: 'T (K)', icon: Flame },
                { id: 'mach', label: 'Mach', icon: Wind },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = fieldMode === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setFieldMode(item.id)}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-all ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex rounded-lg border border-slate-800 bg-slate-950/80 p-0.5">
            {(
              [
                { id: 'both', label: 'Split' },
                { id: 'profile', label: '1D' },
                { id: 'xt', label: 'x–t' },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                onClick={() => setViewMode(v.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-mono transition-all ${
                  viewMode === v.id
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/35'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4-Stage Cycle Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-800/80 bg-[#080d15]">
        {CYCLE_STAGES.map((stage) => {
          const active = telemetry.stage.id === stage.id;
          const stageSpan = stage.phaseEnd - stage.phaseStart;
          const localProgress = active
            ? Math.min(100, Math.max(0, ((telemetry.phase - stage.phaseStart) / stageSpan) * 100))
            : telemetry.stage.id > stage.id
            ? 100
            : 0;
          return (
            <div
              key={stage.id}
              className={`relative px-3 py-2 border-r last:border-r-0 border-slate-800/70 transition-colors ${
                active ? 'bg-slate-900/90' : 'opacity-65'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className={active ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                  {stage.code}. {stage.shortLabel}
                </span>
                <span className="text-[10px] text-slate-500 tabular-nums">
                  {Math.round(stage.phaseStart * 100)}–{Math.round(stage.phaseEnd * 100)}%
                </span>
              </div>
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all duration-75 ${
                    active
                      ? telemetry.currentCycleMisfire && stage.id === 3
                        ? 'bg-red-500'
                        : 'bg-emerald-400'
                      : 'bg-emerald-700/70'
                  }`}
                  style={{ width: `${localProgress}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Main HTML5 Canvas */}
      <div ref={containerRef} className="relative w-full">
        <canvas ref={canvasRef} className="block w-full" />
      </div>

      {/* Dedicated Colorbar Legend Strip (zero overlap with x–t diagram or plume) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 bg-[#070b12] px-4 py-1.5 font-mono text-[10px] text-slate-400">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3 w-3 text-slate-500" />
          <span className="text-slate-300">
            {fieldRange.label} Colormap ({fieldRange.unit})
          </span>
        </div>
        <div className="flex items-center gap-2 tabular-nums">
          <span>{fieldRange.min}</span>
          <div
            className="h-2 w-36 sm:w-44 rounded-full border border-slate-700/70"
            style={{ background: getCssGradient(cmap) }}
          />
          <span>{((fieldRange.min + fieldRange.max) * 0.5).toFixed(fieldMode === 'temperature' ? 0 : 1)}</span>
          <span className="text-slate-600">→</span>
          <span className="text-slate-200">{fieldRange.max} {fieldRange.unit}</span>
        </div>
      </div>

      {/* Playback Controls Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 px-4 py-2.5 bg-[#090e17]">
        <div className="flex items-center gap-2">
          <button
            onClick={onTogglePlay}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all border ${
              isPlaying
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
            }`}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            onClick={onStep}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            title="Advance single simulation frame"
          >
            <StepForward className="h-3.5 w-3.5" />
            Step
          </button>

          <button
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            title="Reset tube state"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-mono text-slate-400">Speed</span>
            <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
              {TIME_SCALES.map((ts) => (
                <button
                  key={ts.value}
                  onClick={() => onChangeTimeScale(ts.value)}
                  className={`rounded-md px-2 py-0.5 font-mono text-[10px] transition-colors ${
                    timeScale === ts.value
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {ts.label}
                </button>
              ))}
            </div>
          </div>

          <div className="hidden md:flex items-center gap-3 border-l border-slate-800 pl-3 font-mono text-[11px] text-slate-400 tabular-nums">
            <span>
              t = <span className="text-slate-200">{(telemetry.timeS * 1000).toFixed(2)} ms</span>
            </span>
            <span>
              Cycle <span className="text-slate-200">#{telemetry.cycleIndex + 1}</span>
            </span>
            <span>
              Benchmark{' '}
              <span style={{ color: bench.color }}>~{bench.benchmarkShockSpeedMs} m/s</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
