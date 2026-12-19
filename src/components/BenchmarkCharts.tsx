'use client';

import React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { CAMPAIGN_BENCHMARKS, SimulationParams } from '@/lib/bogoi-dataset';
import { LiveTelemetry } from '@/lib/solver/kernel';

interface BenchmarkChartsProps {
  params: SimulationParams;
  telemetry: LiveTelemetry;
  showBenchmarkOverlay: boolean;
}

export default function BenchmarkCharts({
  params,
  telemetry,
  showBenchmarkOverlay,
}: BenchmarkChartsProps) {
  const airBench = CAMPAIGN_BENCHMARKS.H2Air;
  const o2Bench = CAMPAIGN_BENCHMARKS.H2O2;

  const lengthData = [200, 300, 400, 500].map((len) => {
    const airPt = airBench.lengthBenchmarks.find((d) => d.lengthMm === len)!;
    const o2Pt = o2Bench.lengthBenchmarks.find((d) => d.lengthMm === len)!;
    return {
      lengthMm: len,
      h2AirShock: airPt.shockSpeedMs,
      h2O2Shock: o2Pt.shockSpeedMs,
      h2AirGain: airPt.pressureGain,
      h2O2Gain: o2Pt.pressureGain,
    };
  });

  const erData = airBench.erStabilityCurve.map((pt, idx) => ({
    er: pt.er,
    h2AirMisfire: pt.misfirePct,
    h2O2Misfire: o2Bench.erStabilityCurve[idx]?.misfirePct ?? 1.0,
  }));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Leading Shock Speed vs Exhaust Length */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Shock Speed vs. Exhaust Length
              </h3>
              <p className="text-[11px] text-slate-400">
                {showBenchmarkOverlay
                  ? 'Bogoi et al. (2024) H₂/Air & H₂/O₂ benchmark curves + live run'
                  : 'Benchmark overlay hidden — toggle in sidebar'}
              </p>
            </div>
          </div>
          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300 tabular-nums">
            Live: {telemetry.shockSpeedMs.toFixed(0)} m/s
          </span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={lengthData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="lengthMm"
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => `${v}mm`}
              />
              <YAxis
                domain={[480, 740]}
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: 8,
                  fontSize: 12,
                }}
                formatter={(val) => [`${Number(val).toFixed(1)} m/s`, '']}
                labelFormatter={(l) => `Exhaust Length: ${l} mm`}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {showBenchmarkOverlay && (
                <>
                  <Line
                    type="monotone"
                    dataKey="h2AirShock"
                    name="Bogoi H₂/Air"
                    stroke="#38bdf8"
                    strokeWidth={2.4}
                    dot={{ r: 3.5, fill: '#38bdf8', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="h2O2Shock"
                    name="Bogoi H₂/O₂"
                    stroke="#10b981"
                    strokeWidth={2.4}
                    dot={{ r: 3.5, fill: '#10b981', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                </>
              )}
              <ReferenceDot
                x={params.exhaustLengthMm}
                y={Math.min(735, Math.max(485, telemetry.shockSpeedMs))}
                r={6}
                fill="#f59e0b"
                stroke="#fef3c7"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Misfire Stability Curve vs Equivalence Ratio */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Misfire Rate vs. Equivalence Ratio
              </h3>
              <p className="text-[11px] text-slate-400">
                H₂/Air lean cutoff (ER &lt; 0.6) vs. H₂/O₂ stability down to ER 0.1
              </p>
            </div>
          </div>
          <span
            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] tabular-nums ${
              telemetry.misfireRatePct >= 20
                ? 'border-red-500/40 bg-red-500/15 text-red-300'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            ER {params.equivalenceRatio.toFixed(2)} · {telemetry.misfireRatePct.toFixed(1)}%
          </span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={erData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="er"
                type="number"
                domain={[0.1, 1.5]}
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => v.toFixed(1)}
              />
              <YAxis
                domain={[0, 100]}
                stroke="#64748b"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: 8,
                  fontSize: 12,
                }}
                formatter={(val) => [`${Number(val).toFixed(1)}%`, '']}
                labelFormatter={(l) => `Equivalence Ratio: ${Number(l).toFixed(2)}`}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {showBenchmarkOverlay && (
                <ReferenceLine
                  x={0.6}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                  label={{
                    value: 'H₂/Air Cutoff 0.6',
                    position: 'insideTopRight',
                    fill: '#fca5a5',
                    fontSize: 10,
                  }}
                />
              )}
              <Line
                type="monotone"
                dataKey="h2AirMisfire"
                name="H₂/Air Misfire %"
                stroke="#38bdf8"
                strokeWidth={2.4}
                dot={{ r: 3, fill: '#38bdf8', strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="h2O2Misfire"
                name="H₂/O₂ Misfire %"
                stroke="#10b981"
                strokeWidth={2.4}
                dot={{ r: 3, fill: '#10b981', strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
              <ReferenceDot
                x={params.equivalenceRatio}
                y={Math.min(99, Math.max(0.5, telemetry.misfireRatePct))}
                r={6}
                fill={telemetry.misfireRatePct >= 20 ? '#ef4444' : '#f59e0b'}
                stroke="#ffffff"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
