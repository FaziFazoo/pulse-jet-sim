'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Filter, Radio, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SimulationParams } from '@/lib/bogoi-dataset';
import { LiveTelemetry, Quasi1DSolver } from '@/lib/solver/kernel';

interface KuliteTelemetryPanelProps {
  solverRef: React.MutableRefObject<Quasi1DSolver | null>;
  params: SimulationParams;
  telemetry: LiveTelemetry;
  renderTick: number;
  onChangeParams: (next: SimulationParams) => void;
}

export default function KuliteTelemetryPanel({
  solverRef,
  params,
  telemetry,
  renderTick,
  onChangeParams,
}: KuliteTelemetryPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const solver = solverRef.current;
    if (!canvas || !container || !solver) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(280, containerWidth || container.clientWidth);
    const height = 215;

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, width, height);

    const padL = 44;
    const padR = 28;
    const padT = 26;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const samples = solver.kuliteHistory;
    const pMin = 0.5;
    const pMax = params.campaign === 'H2O2' ? 10.5 : 8.0;
    const pToY = (p: number) => padT + plotH - ((p - pMin) / (pMax - pMin)) * plotH;

    // Grid lines
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.5)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    const ySteps = 5;
    for (let i = 0; i <= ySteps; i++) {
      const val = pMin + (i / ySteps) * (pMax - pMin);
      const y = pToY(val);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillText(`${val.toFixed(1)}`, padL - 6, y + 3);
    }

    // 1.5 bar minimum threshold dashed line
    const threshY = pToY(params.filterThresholdBar);
    ctx.save();
    ctx.strokeStyle = params.filterEnabled
      ? 'rgba(245, 158, 11, 0.85)'
      : 'rgba(100, 116, 139, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, threshY);
    ctx.lineTo(padL + plotW, threshY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = params.filterEnabled ? '#f59e0b' : '#64748b';
    ctx.textAlign = 'left';
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(
      width < 460
        ? `${params.filterThresholdBar.toFixed(1)} bar min`
        : `MIN ${params.filterThresholdBar.toFixed(1)} bar THRESHOLD ${params.filterEnabled ? '(ACTIVE)' : '(BYPASSED)'}`,
      padL + 6,
      threshY - 4
    );
    ctx.restore();

    if (samples.length < 2) return;

    const tEnd = samples[samples.length - 1].timeS;
    const tStart = samples[0].timeS;
    const tSpan = Math.max(0.005, tEnd - tStart);
    const tToX = (t: number) => padL + ((t - tStart) / tSpan) * plotW;

    // X-axis time ticks (ms)
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'center';
    ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    for (let i = 0; i <= 4; i++) {
      const t = tStart + (i / 4) * tSpan;
      const x = tToX(t);
      ctx.fillText(`${(t * 1000).toFixed(1)} ms`, x, height - 8);
    }

    // Plot Sensor 2 (136 mm - Emerald)
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const val = params.filterEnabled ? s.s2FilteredBar : s.s2RawBar;
      const x = tToX(s.timeS);
      const y = pToY(Math.min(pMax, Math.max(pMin, val)));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.65;
    ctx.stroke();

    // If filter ON, faintly show the raw Sensor 1 trace behind the clean filtered trace so user sees removed EMI spikes!
    if (params.filterEnabled) {
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const x = tToX(s.timeS);
        const y = pToY(Math.min(pMax, Math.max(pMin, s.s1RawBar)));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.35)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // Plot Sensor 1 (36 mm - Sky Cyan)
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const val = params.filterEnabled ? s.s1FilteredBar : s.s1RawBar;
      const x = tToX(s.timeS);
      const y = pToY(Math.min(pMax, Math.max(pMin, val)));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.85;
    ctx.stroke();

    // Draw Peak Classification Markers on Sensor 1
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (!s.statusS1) continue;
      const x = tToX(s.timeS);
      const y = pToY(Math.min(pMax, Math.max(pMin, s.s1RawBar)));

      if (s.statusS1 === 'accepted') {
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.moveTo(x, y - 4.5);
        ctx.lineTo(x + 4, y);
        ctx.lineTo(x, y + 4.5);
        ctx.lineTo(x - 4, y);
        ctx.closePath();
        ctx.fill();
      } else if (params.filterEnabled) {
        if (s.statusS1 === 'rejected_emi') {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x - 3.5, y - 3.5);
          ctx.lineTo(x + 3.5, y + 3.5);
          ctx.moveTo(x + 3.5, y - 3.5);
          ctx.lineTo(x - 3.5, y + 3.5);
          ctx.stroke();
        } else if (s.statusS1 === 'rejected_duplicate') {
          ctx.strokeStyle = '#a78bfa';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.stroke();
        } else if (s.statusS1 === 'rejected_threshold') {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Plot border
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    // Y-axis unit label placed cleanly above the axis ticks
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('P (bar)', 6, 14);
  }, [renderTick, containerWidth, params, solverRef]);

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3 bg-[#090e17]">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400">
            <Radio className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100 tracking-tight">
              Virtual Kulite Probe Telemetry (20 kHz)
            </h3>
            <p className="text-[11px] text-slate-400">
              Dual stations at <span className="font-mono text-sky-300">36 mm</span> &amp;{' '}
              <span className="font-mono text-emerald-300">136 mm</span> · Spark EMI &amp; duplicate rejection
            </p>
          </div>
        </div>

        {/* Peak Filtering Toggle */}
        <button
          onClick={() =>
            onChangeParams({ ...params, filterEnabled: !params.filterEnabled })
          }
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-all ${
            params.filterEnabled
              ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
              : 'border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
          }`}
        >
          {params.filterEnabled ? (
            <ShieldCheck className="h-3.5 w-3.5" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5" />
          )}
          Peak Filter {params.filterEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Oscilloscope Canvas */}
      <div ref={containerRef} className="w-full px-2 pt-2">
        <canvas ref={canvasRef} className="block w-full rounded-lg" />
      </div>

      {/* Filter Rules Bar & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 bg-[#080d15] px-4 py-2.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 font-mono">
          <span className="inline-flex items-center gap-1.5 text-sky-300">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            S1: {telemetry.s1Bar.toFixed(2)} b
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            S2: {telemetry.s2Bar.toFixed(2)} b
          </span>
          <span className="inline-flex items-center gap-1 text-red-400">
            ✕ EMI: {telemetry.rejectedEmiCount}
          </span>
          <span className="inline-flex items-center gap-1 text-violet-300">
            ○ Dup: {telemetry.rejectedDuplicateCount}
          </span>
          <span className="inline-flex items-center gap-1 text-amber-300">
            ● Weak: {telemetry.rejectedWeakCount}
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
            ◆ Valid: {telemetry.filteredPeakCount}/{telemetry.rawPeakCount}
          </span>
        </div>

        {/* Adjustable Duplicate Rejection Window (±15% to ±25%) */}
        <div className="flex items-center gap-2">
          <Filter className="h-3 w-3 text-slate-400" />
          <span className="text-[10.5px] text-slate-400 font-mono">
            Dedup ±{params.dedupWindowPct}% T:
          </span>
          <input
            type="range"
            min={15}
            max={25}
            step={1}
            value={params.dedupWindowPct}
            onChange={(e) =>
              onChangeParams({ ...params, dedupWindowPct: Number(e.target.value) })
            }
            className="pde-slider w-20"
          />
        </div>
      </div>
    </div>
  );
}
