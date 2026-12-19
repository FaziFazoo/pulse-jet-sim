'use client';

import React, { useMemo, useState } from 'react';
import {
  Cell,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  ArrowUpDown,
  Download,
  Grid,
  PlayCircle,
  ScatterChart as ScatterIcon,
  Star,
  Table2,
  Zap,
} from 'lucide-react';
import {
  CAMPAIGN_BENCHMARKS,
  EXHAUST_LENGTHS_MM,
  ExhaustLengthMm,
  FuelPressureBar,
  OxPressureBar,
  SPARK_FREQUENCIES_HZ,
  SimulationParams,
  SparkFrequencyHz,
} from '@/lib/bogoi-dataset';
import { getColormapLut, getRgbString } from '@/lib/colormaps';
import { SweepResult, exportSweepToCsv } from '@/lib/solver/kernel';

type SweepMetric =
  | 'pressureGain'
  | 'shockSpeedMs'
  | 'peakPressureBar'
  | 'exitMach'
  | 'stabilityIndex'
  | 'misfireRatePct';

type SweepView = 'scatter' | 'heatmap' | 'table';

interface SweepExplorerTabProps {
  params: SimulationParams;
  results: SweepResult[];
  isRunning: boolean;
  progress: number;
  elapsedMs: number | null;
  onRunSweep: () => void;
  onLoadCase: (result: SweepResult) => void;
}

const METRIC_META: Record<SweepMetric, { label: string; unit: string; invertColor?: boolean }> = {
  pressureGain: { label: 'Pressure Gain', unit: 'ΔP/P₀' },
  shockSpeedMs: { label: 'Shock Speed', unit: 'm/s' },
  peakPressureBar: { label: 'Peak Pressure', unit: 'bar' },
  exitMach: { label: 'Exit Mach', unit: 'M' },
  stabilityIndex: { label: 'Stability Index', unit: '/100' },
  misfireRatePct: { label: 'Misfire Rate', unit: '%', invertColor: true },
};

export default function SweepExplorerTab({
  params,
  results,
  isRunning,
  progress,
  elapsedMs,
  onRunSweep,
  onLoadCase,
}: SweepExplorerTabProps) {
  const [metric, setMetric] = useState<SweepMetric>('pressureGain');
  const [view, setView] = useState<SweepView>('scatter');
  const [lengthFilter, setLengthFilter] = useState<number | 'all'>('all');
  const [freqFilter, setFreqFilter] = useState<number | 'all'>('all');
  const [sortAsc, setSortAsc] = useState(false);

  const filtered = useMemo(() => {
    return results.filter((r) => {
      if (lengthFilter !== 'all' && r.exhaustLengthMm !== lengthFilter) return false;
      if (freqFilter !== 'all' && r.sparkFrequencyHz !== freqFilter) return false;
      return true;
    });
  }, [results, lengthFilter, freqFilter]);

  const sortedTable = useMemo(() => {
    return [...filtered].sort((a, b) =>
      sortAsc ? a[metric] - b[metric] : b[metric] - a[metric]
    );
  }, [filtered, metric, sortAsc]);

  const metricRange = useMemo(() => {
    if (results.length === 0) return { min: 0, max: 1 };
    let min = Infinity;
    let max = -Infinity;
    for (const r of results) {
      const v = r[metric];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min, max: max === min ? min + 1 : max };
  }, [results, metric]);

  const topCase = useMemo(() => {
    if (results.length === 0) return null;
    return results.reduce((best, curr) =>
      curr.pressureGain > best.pressureGain ? curr : best
    );
  }, [results]);

  const lut = useMemo(() => getColormapLut('turbo'), []);

  const getColor = (value: number) => {
    let t = (value - metricRange.min) / (metricRange.max - metricRange.min);
    if (METRIC_META[metric].invertColor) t = 1 - t;
    return getRgbString(lut, t);
  };

  // Build 4x4 (Exhaust Length x Spark Frequency) heatmap cells using best/mean pressure combination
  const heatmapGrid = useMemo(() => {
    const map = new Map<string, { mean: number; best: SweepResult; count: number }>();
    for (const r of results) {
      const key = `${r.exhaustLengthMm}-${r.sparkFrequencyHz}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { mean: r[metric], best: r, count: 1 });
      } else {
        existing.mean += r[metric];
        existing.count += 1;
        const isBetter = METRIC_META[metric].invertColor
          ? r[metric] < existing.best[metric]
          : r[metric] > existing.best[metric];
        if (isBetter) existing.best = r;
      }
    }
    return map;
  }, [results, metric]);

  const handleExportCsv = () => {
    if (results.length === 0) return;
    const csv = exportSweepToCsv(results);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulselab_bogoi2024_${params.campaign}_ER${params.equivalenceRatio.toFixed(2)}_256cases.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const bench = CAMPAIGN_BENCHMARKS[params.campaign];

  return (
    <div className="flex flex-col gap-4">
      {/* Control Strip */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-emerald-400" />
              <h2 className="text-base font-semibold text-slate-100">
                256-Case Full-Factorial Sweep Explorer
              </h2>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                4 L × 4 ν × 4 P_fuel × 4 P_ox
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Evaluates every Bogoi et al. (2024) combination for{' '}
              <span className="font-semibold text-slate-200">{bench.label}</span> at ER{' '}
              <span className="font-mono text-emerald-300">{params.equivalenceRatio.toFixed(2)}</span>.
              Click any point, cell, or row to load directly into the live 1D simulator.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onRunSweep}
              disabled={isRunning}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 shadow-lg shadow-emerald-950/40 transition-all hover:bg-emerald-500/30 disabled:opacity-60"
            >
              <PlayCircle className="h-4 w-4" />
              {isRunning ? `Sweeping ${progress}/256...` : 'Run 256-Case Sweep'}
            </button>

            <button
              onClick={handleExportCsv}
              disabled={results.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Export Sweep CSV
            </button>
          </div>
        </div>

        {/* Live Progress Bar */}
        {(isRunning || elapsedMs !== null) && (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-400 tabular-nums">
              <span>
                {isRunning
                  ? `Solving Quasi-1D Euler batch (${progress} / 256 cases)...`
                  : `Completed ${results.length} cases in ${elapsedMs?.toFixed(0)} ms`}
              </span>
              {topCase && !isRunning && (
                <button
                  onClick={() => onLoadCase(topCase)}
                  className="text-emerald-300 hover:text-emerald-200 underline decoration-emerald-500/40 underline-offset-2"
                >
                  Load Top Case #{topCase.caseId} (L={topCase.exhaustLengthMm} mm, ν={topCase.sparkFrequencyHz} Hz, PG={topCase.pressureGain.toFixed(2)})
                </button>
              )}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-100"
                style={{ width: `${(progress / 256) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Filters, Metric Selector & View Tabs */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as SweepMetric)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              {(Object.keys(METRIC_META) as SweepMetric[]).map((m) => (
                <option key={m} value={m}>
                  Metric: {METRIC_META[m].label} ({METRIC_META[m].unit})
                </option>
              ))}
            </select>

            <select
              value={lengthFilter}
              onChange={(e) =>
                setLengthFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Lengths</option>
              {EXHAUST_LENGTHS_MM.map((l) => (
                <option key={l} value={l}>
                  L = {l} mm
                </option>
              ))}
            </select>

            <select
              value={freqFilter}
              onChange={(e) =>
                setFreqFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Frequencies</option>
              {SPARK_FREQUENCIES_HZ.map((f) => (
                <option key={f} value={f}>
                  ν = {f} Hz
                </option>
              ))}
            </select>
          </div>

          <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
            {(
              [
                { id: 'scatter', label: 'Scatter', icon: ScatterIcon },
                { id: 'heatmap', label: 'L×ν Heatmap', icon: Grid },
                { id: 'table', label: 'Matrix Table', icon: Table2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setView(item.id)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {results.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#0b111b]/60 py-16 text-center">
          <Zap className="h-8 w-8 text-emerald-400/70 mb-3" />
          <p className="text-sm font-medium text-slate-200">Ready to evaluate 256 factorial cases</p>
          <p className="mt-1 text-xs text-slate-400 max-w-md">
            Runs the Quasi-1D Euler kernel client-side across every Exhaust Length, Spark Frequency,
            Fuel Pressure, and Oxidizer Pressure combination.
          </p>
          <button
            onClick={onRunSweep}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
          >
            <PlayCircle className="h-4 w-4" />
            Launch 256-Case Sweep
          </button>
        </div>
      ) : view === 'scatter' ? (
        <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 p-4 shadow-xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-200">
              {METRIC_META[metric].label} vs. Pressure Ratio (P_fuel / P_ox) · bubble size = Stability Index
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-300 font-mono">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              Ring highlight = Bogoi et al. optimal case
            </span>
          </div>
          <div className="h-96 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 14, right: 20, bottom: 20, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  type="number"
                  dataKey="pressureRatio"
                  name="P_fuel / P_ox"
                  domain={[0.5, 2.35]}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  label={{
                    value: 'Pressure Ratio (P_fuel / P_ox)',
                    position: 'bottom',
                    fill: '#94a3b8',
                    fontSize: 11,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey={metric}
                  name={METRIC_META[metric].label}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                />
                <ZAxis type="number" dataKey="stabilityIndex" range={[40, 220]} name="Stability" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3', stroke: '#475569' }}
                  content={({ payload }) => {
                    if (!payload || !payload.length) return null;
                    const d = payload[0].payload as SweepResult;
                    return (
                      <div className="rounded-lg border border-slate-700 bg-[#090e17]/95 p-3 text-xs shadow-2xl">
                        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-1.5 mb-1.5">
                          <span className="font-mono font-bold text-emerald-300">
                            Case #{d.caseId} {d.isBenchmarkOptimal ? '★ OPTIMAL' : ''}
                          </span>
                          <span className="font-mono text-slate-400">
                            {d.exhaustLengthMm} mm · {d.sparkFrequencyHz} Hz
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums">
                          <span className="text-slate-400">P_fuel / P_ox:</span>
                          <span className="text-slate-200">{d.pFuelBar.toFixed(1)} / {d.pOxBar.toFixed(1)} bar</span>
                          <span className="text-slate-400">Shock Speed:</span>
                          <span className="text-sky-300">{d.shockSpeedMs.toFixed(1)} m/s</span>
                          <span className="text-slate-400">Pressure Gain:</span>
                          <span className="text-amber-300">{d.pressureGain.toFixed(2)}</span>
                          <span className="text-slate-400">Exit Mach:</span>
                          <span className="text-emerald-300">M {d.exitMach.toFixed(2)}</span>
                          <span className="text-slate-400">Misfire Rate:</span>
                          <span className={d.misfireRatePct >= 20 ? 'text-red-400' : 'text-emerald-300'}>
                            {d.misfireRatePct.toFixed(1)}%
                          </span>
                        </div>
                        <p className="mt-2 text-[10px] text-sky-400">Click dot to load into live simulator</p>
                      </div>
                    );
                  }}
                />
                <Scatter
                  data={filtered}
                  isAnimationActive={false}
                  onClick={(pt) => {
                    if (pt?.payload) onLoadCase(pt.payload as SweepResult);
                  }}
                  style={{ cursor: 'pointer' }}
                  shape={(props: unknown) => {
                    const p = props as {
                      cx?: number;
                      cy?: number;
                      payload?: SweepResult;
                    };
                    if (p.cx == null || p.cy == null || !p.payload) return <g />;
                    const d = p.payload;
                    const r = 4.2 + (d.stabilityIndex / 100) * 4.5;
                    const fill = getColor(d[metric]);
                    return (
                      <g className="cursor-pointer">
                        {d.isBenchmarkOptimal && (
                          <circle
                            cx={p.cx}
                            cy={p.cy}
                            r={r + 4.5}
                            fill="none"
                            stroke="#fef08a"
                            strokeWidth={2}
                            strokeOpacity={0.95}
                          />
                        )}
                        <circle
                          cx={p.cx}
                          cy={p.cy}
                          r={d.isBenchmarkOptimal ? r + 1.5 : r}
                          fill={fill}
                          fillOpacity={d.isBenchmarkOptimal ? 1 : 0.85}
                          stroke={d.isBenchmarkOptimal ? '#ffffff' : '#0f172a'}
                          strokeWidth={d.isBenchmarkOptimal ? 1.8 : 0.9}
                        />
                      </g>
                    );
                  }}
                >
                  {filtered.map((entry) => (
                    <Cell key={entry.caseId} fill={getColor(entry[metric])} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : view === 'heatmap' ? (
        <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              Exhaust Length (L) × Spark Frequency (ν) Heatmap — Mean {METRIC_META[metric].label}
            </h3>
            <span className="text-[11px] text-slate-400">
              Click any cell to load its best P_fuel / P_ox configuration
            </span>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[520px]">
              <div className="grid grid-cols-[100px_repeat(4,1fr)] gap-2 mb-2 text-center font-mono text-xs text-slate-400">
                <div className="text-left pl-2">L \ ν</div>
                {SPARK_FREQUENCIES_HZ.map((f) => (
                  <div key={f}>{f} Hz</div>
                ))}
              </div>
              {EXHAUST_LENGTHS_MM.map((len) => (
                <div key={len} className="grid grid-cols-[100px_repeat(4,1fr)] gap-2 mb-2 items-center">
                  <div className="font-mono text-xs text-slate-300 pl-2">{len} mm</div>
                  {SPARK_FREQUENCIES_HZ.map((freq) => {
                    const entry = heatmapGrid.get(`${len}-${freq}`);
                    if (!entry) return <div key={freq} />;
                    const meanVal = entry.mean / entry.count;
                    const bg = getColor(meanVal);
                    const isOptCell =
                      len === bench.optimalLengthMm && freq === bench.optimalFrequencyHz;
                    return (
                      <button
                        key={freq}
                        onClick={() => onLoadCase(entry.best)}
                        className={`relative flex flex-col items-center justify-center rounded-lg border px-3 py-4 transition-transform hover:scale-[1.03] ${
                          isOptCell
                            ? 'border-amber-300 ring-2 ring-amber-400/40'
                            : 'border-slate-700/70'
                        }`}
                        style={{ backgroundColor: bg }}
                      >
                        <span className="rounded bg-black/55 px-1.5 py-0.5 font-mono text-sm font-bold text-white tabular-nums">
                          {meanVal.toFixed(metric === 'shockSpeedMs' ? 0 : 2)}
                        </span>
                        <span className="mt-1 rounded bg-black/45 px-1.5 py-0.5 font-mono text-[10px] text-slate-100 tabular-nums">
                          best {entry.best.pFuelBar}/{entry.best.pOxBar} b
                        </span>
                        {isOptCell && (
                          <Star className="absolute top-1.5 right-1.5 h-3.5 w-3.5 fill-amber-300 text-amber-300" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 shadow-xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-400">
            <span>Showing {sortedTable.length} of {results.length} evaluated cases</span>
            <button
              onClick={() => setSortAsc((v) => !v)}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 hover:text-emerald-200"
            >
              <ArrowUpDown className="h-3 w-3" />
              Sort by {METRIC_META[metric].label} ({sortAsc ? 'Asc' : 'Desc'})
            </button>
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left font-mono text-xs tabular-nums">
              <thead className="sticky top-0 bg-[#090e17] text-[10.5px] uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-3 py-2.5">Case</th>
                  <th className="px-3 py-2.5">L (mm)</th>
                  <th className="px-3 py-2.5">ν (Hz)</th>
                  <th className="px-3 py-2.5">P_fuel</th>
                  <th className="px-3 py-2.5">P_ox</th>
                  <th className="px-3 py-2.5">Shock (m/s)</th>
                  <th className="px-3 py-2.5">PG</th>
                  <th className="px-3 py-2.5">Exit M</th>
                  <th className="px-3 py-2.5">Misfire</th>
                  <th className="px-3 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {sortedTable.map((r) => (
                  <tr
                    key={r.caseId}
                    onClick={() => onLoadCase(r)}
                    className={`cursor-pointer transition-colors hover:bg-slate-800/60 ${
                      r.isBenchmarkOptimal ? 'bg-amber-500/8' : ''
                    }`}
                  >
                    <td className="px-3 py-2 text-slate-300">
                      #{r.caseId} {r.isBenchmarkOptimal ? '★' : ''}
                    </td>
                    <td className="px-3 py-2 text-slate-200">{r.exhaustLengthMm}</td>
                    <td className="px-3 py-2 text-slate-200">{r.sparkFrequencyHz}</td>
                    <td className="px-3 py-2 text-amber-300">{r.pFuelBar.toFixed(1)}</td>
                    <td className="px-3 py-2 text-cyan-300">{r.pOxBar.toFixed(1)}</td>
                    <td className="px-3 py-2 text-sky-300">{r.shockSpeedMs.toFixed(1)}</td>
                    <td className="px-3 py-2 text-emerald-300 font-semibold">{r.pressureGain.toFixed(2)}</td>
                    <td className="px-3 py-2 text-slate-200">{r.exitMach.toFixed(2)}</td>
                    <td
                      className={`px-3 py-2 ${
                        r.misfireRatePct >= 20 ? 'text-red-400' : 'text-emerald-300'
                      }`}
                    >
                      {r.misfireRatePct.toFixed(1)}%
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                        Load
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// Re-export helper types so consumers can stay cleanly typed
export type { ExhaustLengthMm, SparkFrequencyHz, FuelPressureBar, OxPressureBar };
