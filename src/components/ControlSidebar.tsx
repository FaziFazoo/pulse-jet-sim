'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  Gauge,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  CAMPAIGN_BENCHMARKS,
  EXHAUST_LENGTHS_MM,
  FUEL_PRESSURES_BAR,
  OPTIMAL_PRESETS,
  OX_PRESSURES_BAR,
  OxidizerCampaign,
  SPARK_FREQUENCIES_HZ,
  SimulationParams,
  estimateErFromPressures,
  getCaseId,
} from '@/lib/bogoi-dataset';
import { computeMisfireProbabilityPct } from '@/lib/solver/kernel';

interface ControlSidebarProps {
  params: SimulationParams;
  showBenchmarkOverlay: boolean;
  onChangeParams: (next: SimulationParams) => void;
  onToggleBenchmarkOverlay: () => void;
}

export default function ControlSidebar({
  params,
  showBenchmarkOverlay,
  onChangeParams,
  onToggleBenchmarkOverlay,
}: ControlSidebarProps) {
  const bench = CAMPAIGN_BENCHMARKS[params.campaign];
  const caseId = getCaseId(
    params.exhaustLengthMm,
    params.sparkFrequencyHz,
    params.pFuelBar,
    params.pOxBar
  );
  const predictedMisfire = computeMisfireProbabilityPct(params);
  const belowCutoff = params.equivalenceRatio < bench.leanCutoffEr;
  const nearCutoff =
    params.campaign === 'H2Air'
      ? params.equivalenceRatio >= 0.6 && params.equivalenceRatio < 0.72
      : params.equivalenceRatio <= 0.14;
  const isOptimal =
    params.exhaustLengthMm === bench.optimalLengthMm &&
    params.sparkFrequencyHz === bench.optimalFrequencyHz &&
    params.pFuelBar === bench.optimalPFuelBar &&
    params.pOxBar === bench.optimalPOxBar;

  const setCampaign = (campaign: OxidizerCampaign) => {
    onChangeParams({ ...params, campaign });
  };

  const applyPreset = (campaign: OxidizerCampaign) => {
    onChangeParams({
      ...OPTIMAL_PRESETS[campaign],
      filterEnabled: params.filterEnabled,
      filterThresholdBar: params.filterThresholdBar,
      dedupWindowPct: params.dedupWindowPct,
    });
  };

  return (
    <aside className="flex flex-col gap-4 rounded-xl border border-slate-800/90 bg-[#0b111b]/95 p-4 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-100 tracking-tight">
            Factorial Matrix Controls
          </h2>
        </div>
        <span className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-emerald-300 tabular-nums">
          #{caseId} / 256
        </span>
      </div>

      {/* Oxidizer Campaign Toggle */}
      <div>
        <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Oxidizer Campaign
        </label>
        <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-slate-950 p-1">
          {(['H2Air', 'H2O2'] as const).map((cid) => {
            const active = params.campaign === cid;
            return (
              <button
                key={cid}
                onClick={() => setCampaign(cid)}
                className={`rounded-md py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? cid === 'H2O2'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-inner'
                      : 'bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-inner'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {cid === 'H2Air' ? 'H₂ / Air' : 'H₂ / O₂'}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
          {bench.description}
        </p>
      </div>

      {/* One-Click Bogoi Optimal Presets */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
          Bogoi et al. (2024) Presets
        </span>
        <button
          onClick={() => applyPreset('H2Air')}
          className="group flex items-center justify-between rounded-lg border border-sky-500/25 bg-sky-500/8 px-3 py-2 text-left text-[11px] transition-all hover:border-sky-400/50 hover:bg-sky-500/15"
        >
          <span className="flex items-center gap-1.5 font-medium text-sky-200">
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
            Optimal H₂/Air (500 mm, 100 Hz)
          </span>
          <span className="font-mono text-[10px] text-sky-300/80">10/6 bar</span>
        </button>
        <button
          onClick={() => applyPreset('H2O2')}
          className="group flex items-center justify-between rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-3 py-2 text-left text-[11px] transition-all hover:border-emerald-400/50 hover:bg-emerald-500/15"
        >
          <span className="flex items-center gap-1.5 font-medium text-emerald-200">
            <Zap className="h-3.5 w-3.5 text-emerald-400" />
            Optimal H₂/O₂ (300 mm, 100 Hz)
          </span>
          <span className="font-mono text-[10px] text-emerald-300/80">10/6 bar</span>
        </button>
      </div>

      <div className="h-px bg-slate-800/80" />

      {/* Exhaust Length L (mm) */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="text-[11px] font-medium text-slate-300">Exhaust Length L</label>
          <span className="font-mono text-[11px] text-emerald-300 tabular-nums">
            {params.exhaustLengthMm} mm
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {EXHAUST_LENGTHS_MM.map((len) => {
            const active = params.exhaustLengthMm === len;
            const isBenchOpt = len === bench.optimalLengthMm;
            return (
              <button
                key={len}
                onClick={() => onChangeParams({ ...params, exhaustLengthMm: len })}
                className={`relative rounded-lg border py-1.5 font-mono text-xs tabular-nums transition-all ${
                  active
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200 font-semibold'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                {len}
                {isBenchOpt && (
                  <span
                    className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0b111b]"
                    title="Benchmark optimal length"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Spark Frequency ν (Hz) */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="text-[11px] font-medium text-slate-300">Spark Frequency ν</label>
          <span className="font-mono text-[11px] text-sky-300 tabular-nums">
            {params.sparkFrequencyHz} Hz · T = {(1000 / params.sparkFrequencyHz).toFixed(2)} ms
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {SPARK_FREQUENCIES_HZ.map((freq) => {
            const active = params.sparkFrequencyHz === freq;
            return (
              <button
                key={freq}
                onClick={() => onChangeParams({ ...params, sparkFrequencyHz: freq })}
                className={`rounded-lg border py-1.5 font-mono text-xs tabular-nums transition-all ${
                  active
                    ? 'border-sky-500/60 bg-sky-500/20 text-sky-200 font-semibold'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                {freq}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fuel Pressure P_fuel (bar) */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="flex items-center gap-1 text-[11px] font-medium text-slate-300">
            <Flame className="h-3 w-3 text-amber-400" />
            Fuel Pressure P_fuel (H₂)
          </label>
          <span className="font-mono text-[11px] text-amber-300 tabular-nums">
            {params.pFuelBar.toFixed(1)} bar
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {FUEL_PRESSURES_BAR.map((p) => {
            const active = params.pFuelBar === p;
            return (
              <button
                key={p}
                onClick={() => onChangeParams({ ...params, pFuelBar: p })}
                className={`rounded-lg border py-1.5 font-mono text-xs tabular-nums transition-all ${
                  active
                    ? 'border-amber-500/60 bg-amber-500/20 text-amber-200 font-semibold'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                {p.toFixed(1)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Oxidizer Pressure P_ox (bar) */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="flex items-center gap-1 text-[11px] font-medium text-slate-300">
            <Gauge className="h-3 w-3 text-cyan-400" />
            Oxidizer Pressure P_ox
          </label>
          <span className="font-mono text-[11px] text-cyan-300 tabular-nums">
            {params.pOxBar.toFixed(1)} bar
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {OX_PRESSURES_BAR.map((p) => {
            const active = params.pOxBar === p;
            return (
              <button
                key={p}
                onClick={() => onChangeParams({ ...params, pOxBar: p })}
                className={`rounded-lg border py-1.5 font-mono text-xs tabular-nums transition-all ${
                  active
                    ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200 font-semibold'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                {p.toFixed(1)}
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-slate-500 tabular-nums">
          <span>P_fuel / P_ox ratio: {(params.pFuelBar / params.pOxBar).toFixed(2)}</span>
          <button
            onClick={() =>
              onChangeParams({
                ...params,
                equivalenceRatio: estimateErFromPressures(
                  params.campaign,
                  params.pFuelBar,
                  params.pOxBar
                ),
              })
            }
            className="text-sky-400 hover:text-sky-300 underline decoration-sky-500/40 underline-offset-2"
          >
            Sync ER
          </button>
        </div>
      </div>

      <div className="h-px bg-slate-800/80" />

      {/* Equivalence Ratio Fine-Tune Slider */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="text-[11px] font-medium text-slate-300">
            Equivalence Ratio (ER)
          </label>
          <span
            className={`font-mono text-xs font-bold tabular-nums ${
              belowCutoff ? 'text-red-400' : nearCutoff ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {params.equivalenceRatio.toFixed(2)}
          </span>
        </div>

        <input
          type="range"
          min={0.1}
          max={1.5}
          step={0.02}
          value={params.equivalenceRatio}
          onChange={(e) =>
            onChangeParams({ ...params, equivalenceRatio: Number(e.target.value) })
          }
          className={`pde-slider w-full ${belowCutoff ? 'danger' : nearCutoff ? 'warn' : ''}`}
        />

        <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
          <span>0.10</span>
          <span className={params.campaign === 'H2Air' ? 'text-amber-400/90' : 'text-slate-500'}>
            {params.campaign === 'H2Air' ? 'Cutoff 0.60' : 'Stoich 1.0'}
          </span>
          <span>1.50</span>
        </div>

        {/* Dynamic Lean-Cutoff Warning Callout */}
        {belowCutoff ? (
          <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/12 p-2.5 text-[11px] text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
            <div>
              <p className="font-semibold text-red-300">Lean-Cutoff Misfire Zone (ER &lt; {bench.leanCutoffEr.toFixed(1)})</p>
              <p className="mt-0.5 text-[10.5px] text-red-200/85">
                Bogoi et al. (2024) reports rising misfires below ER {bench.leanCutoffEr.toFixed(1)} for{' '}
                {bench.shortLabel}. Estimated misfire rate: <strong className="font-mono">{predictedMisfire.toFixed(1)}%</strong>.
              </p>
            </div>
          </div>
        ) : nearCutoff ? (
          <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-300">
                {params.campaign === 'H2O2' ? 'Ultra-Lean Detonation Limit' : 'Approaching Lean Cutoff'}
              </p>
              <p className="mt-0.5 text-[10.5px] text-amber-200/85">
                {params.campaign === 'H2O2'
                  ? 'H₂/O₂ sustains detonation down to ER 0.10 per Bogoi et al. (2024).'
                  : 'Misfire probability rises steeply below ER 0.60.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-2.5 py-2 text-[11px] text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>
              {isOptimal ? 'Matches Bogoi et al. optimal geometry' : 'Stable detonation regime'} · est. misfire{' '}
              <span className="font-mono font-semibold">{predictedMisfire.toFixed(1)}%</span>
            </span>
          </div>
        )}
      </div>

      {/* Benchmark Overlay Toggle */}
      <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
        <span className="text-[11px] font-medium text-slate-300">
          Bogoi et al. Benchmark Overlay
        </span>
        <button
          onClick={onToggleBenchmarkOverlay}
          className={`relative h-5 w-9 rounded-full transition-colors ${
            showBenchmarkOverlay ? 'bg-emerald-500' : 'bg-slate-700'
          }`}
          aria-pressed={showBenchmarkOverlay}
        >
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
              showBenchmarkOverlay ? 'left-4.5' : 'left-0.5'
            }`}
          />
        </button>
      </div>
    </aside>
  );
}
