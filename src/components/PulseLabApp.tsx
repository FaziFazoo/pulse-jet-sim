'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Code2,
  Flame,
  Gauge,
  Grid,
  Play,
  Rocket,
  ShieldCheck,
  TrendingUp,
  Wind,
  AlertTriangle,
} from 'lucide-react';
import {
  CAMPAIGN_BENCHMARKS,
  DEFAULT_PARAMS,
  ExhaustLengthMm,
  FuelPressureBar,
  OxPressureBar,
  SimulationParams,
  SparkFrequencyHz,
  getCaseId,
} from '@/lib/bogoi-dataset';
import {
  CYCLE_STAGES,
  LiveTelemetry,
  Quasi1DSolver,
  SweepResult,
  computeExpectedWaveMetrics,
  runFullFactorialSweep,
} from '@/lib/solver/kernel';
import WaveVisualizerCanvas from './WaveVisualizerCanvas';
import ControlSidebar from './ControlSidebar';
import KuliteTelemetryPanel from './KuliteTelemetryPanel';
import BenchmarkCharts from './BenchmarkCharts';
import SweepExplorerTab from './SweepExplorerTab';
import RustExportModal from './RustExportModal';

type ActiveTab = 'simulator' | 'sweep' | 'validation';

function buildInitialTelemetry(params: SimulationParams): LiveTelemetry {
  const expected = computeExpectedWaveMetrics(params);
  return {
    timeS: 0,
    cycleIndex: 1,
    phase: 0.62,
    stage: CYCLE_STAGES[2],
    currentCycleMisfire: false,
    shockSpeedMs: expected.shockSpeedMs,
    peakPressureBar: expected.peakPressureBar,
    pressureGain: Math.max(0, expected.peakPressureBar / 1.01325 - 1),
    exitMach: expected.exitMach,
    effectiveFrequencyHz: params.sparkFrequencyHz * (1 - expected.misfirePct / 100),
    misfireRatePct: expected.misfirePct,
    s1Bar: expected.peakPressureBar * 0.85,
    s2Bar: expected.peakPressureBar * 0.55,
    rawPeakCount: 2,
    filteredPeakCount: 1,
    rejectedEmiCount: 1,
    rejectedDuplicateCount: 0,
    rejectedWeakCount: 0,
    valveClosure: 0.9,
    sparkActive: true,
    couplingFactor: expected.coupling,
    caseId: getCaseId(
      params.exhaustLengthMm,
      params.sparkFrequencyHz,
      params.pFuelBar,
      params.pOxBar
    ),
  };
}

export default function PulseLabApp() {
  const [params, setParams] = useState<SimulationParams>(DEFAULT_PARAMS);
  const [activeTab, setActiveTab] = useState<ActiveTab>('simulator');
  const [isPlaying, setIsPlaying] = useState(true);
  const [timeScale, setTimeScale] = useState(1.0);
  const [showBenchmarkOverlay, setShowBenchmarkOverlay] = useState(true);
  const [rustModalOpen, setRustModalOpen] = useState(false);
  const [compactHero, setCompactHero] = useState(false);
  const [renderTick, setRenderTick] = useState(0);
  const [telemetry, setTelemetry] = useState<LiveTelemetry>(() =>
    buildInitialTelemetry(DEFAULT_PARAMS)
  );

  // 256-case Sweep state
  const [sweepResults, setSweepResults] = useState<SweepResult[]>([]);
  const [sweepRunning, setSweepRunning] = useState(false);
  const [sweepProgress, setSweepProgress] = useState(0);
  const [sweepElapsedMs, setSweepElapsedMs] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const solverRef = useRef<Quasi1DSolver | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const paramsRef = useRef(params);
  const isPlayingRef = useRef(isPlaying);
  const timeScaleRef = useRef(timeScale);
  const activeTabRef = useRef<ActiveTab>(activeTab);

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    timeScaleRef.current = timeScale;
  }, [timeScale]);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // Initialize solver once on client mount
  useEffect(() => {
    const solver = new Quasi1DSolver(DEFAULT_PARAMS, 112);
    solverRef.current = solver;
    setTelemetry(solver.getTelemetry());
    setRenderTick((t) => t + 1);
  }, []);

  // Live 60 FPS Quasi-1D simulation loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let uiAccum = 0;

    const tick = (now: number) => {
      const dtWall = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const solver = solverRef.current;
      if (solver && isPlayingRef.current) {
        // Only step physics & push frames when simulator is visible (keeps Sweep/Validation tabs ultra-responsive)
        if (activeTabRef.current === 'simulator') {
          const periodS = 1 / paramsRef.current.sparkFrequencyHz;
          const simSpeedFactor = (periodS / 2.8) * timeScaleRef.current;
          const dtPhys = dtWall * simSpeedFactor;
          solver.advancePhysicalTime(dtPhys);

          uiAccum += dtWall;
          setRenderTick((t) => (t + 1) % 1_000_000);
          if (uiAccum >= 0.08) {
            uiAccum = 0;
            setTelemetry(solver.getTelemetry());
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2600);
  }, []);

  const handleChangeParams = useCallback((next: SimulationParams) => {
    setParams(next);
    const solver = solverRef.current;
    if (solver) {
      solver.updateParams(next, false);
      setTelemetry(solver.getTelemetry());
      setRenderTick((t) => t + 1);
    }
  }, []);

  const handleStep = useCallback(() => {
    const solver = solverRef.current;
    if (!solver) return;
    setIsPlaying(false);
    const period = 1 / paramsRef.current.sparkFrequencyHz;
    solver.advancePhysicalTime(period * 0.04);
    setTelemetry(solver.getTelemetry());
    setRenderTick((t) => t + 1);
  }, []);

  const handleReset = useCallback(() => {
    const solver = solverRef.current;
    if (!solver) return;
    solver.reset(paramsRef.current);
    setTelemetry(solver.getTelemetry());
    setRenderTick((t) => t + 1);
    showToast('Combustor tube state reset');
  }, [showToast]);

  const handleLaunchWorkspace = () => {
    setActiveTab('simulator');
    setCompactHero(true);
    setIsPlaying(true);
    workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleRunSweep = useCallback(async () => {
    if (sweepRunning) return;
    setSweepRunning(true);
    setSweepProgress(0);
    setSweepElapsedMs(null);
    const t0 = performance.now();
    const res = await runFullFactorialSweep(
      paramsRef.current.campaign,
      paramsRef.current.equivalenceRatio,
      (done) => setSweepProgress(done),
      paramsRef.current.filterThresholdBar,
      paramsRef.current.dedupWindowPct
    );
    const dt = performance.now() - t0;
    setSweepResults(res);
    setSweepElapsedMs(dt);
    setSweepRunning(false);
    showToast(`Evaluated 256 cases in ${dt.toFixed(0)} ms`);
  }, [sweepRunning, showToast]);

  const handleLoadSweepCase = useCallback(
    (res: SweepResult) => {
      const next: SimulationParams = {
        ...paramsRef.current,
        campaign: res.campaign,
        exhaustLengthMm: res.exhaustLengthMm as ExhaustLengthMm,
        sparkFrequencyHz: res.sparkFrequencyHz as SparkFrequencyHz,
        pFuelBar: res.pFuelBar as FuelPressureBar,
        pOxBar: res.pOxBar as OxPressureBar,
        equivalenceRatio: res.equivalenceRatio,
      };
      handleChangeParams(next);
      setActiveTab('simulator');
      setIsPlaying(true);
      showToast(
        `Loaded Case #${res.caseId}: L=${res.exhaustLengthMm} mm, ν=${res.sparkFrequencyHz} Hz, ${res.pFuelBar}/${res.pOxBar} bar`
      );
      workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [handleChangeParams, showToast]
  );

  // Auto-open sweep when user clicks the Sweep tab for the first time if empty?
  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'sweep' && sweepResults.length === 0 && !sweepRunning) {
      void handleRunSweep();
    }
  };

  const bench = CAMPAIGN_BENCHMARKS[params.campaign];
  const shockDelta = telemetry.shockSpeedMs - bench.benchmarkShockSpeedMs;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Compact Aerospace Top Navigation & Hero Strip */}
      <header className="sticky top-0 z-40 border-b border-slate-800/85 bg-[#06090f]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/25 to-sky-500/25 border border-emerald-500/40 shadow-lg shadow-emerald-950/50">
              <Flame className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-bold tracking-tight text-white">
                  PulseLab
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE 60 FPS
                </span>
                <span className="hidden lg:inline-flex rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                  Quasi-1D Euler / ZND · Bogoi et al. (2024)
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Zero-Mesh 1D PDE Cycle Simulator
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/90 p-1">
            {(
              [
                { id: 'simulator', label: 'Live Simulator', icon: Activity },
                { id: 'sweep', label: '256-Case Sweep', icon: Grid },
                { id: 'validation', label: 'Bogoi Validation', icon: BarChart3 },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => handleSelectTab(t.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t.label}</span>
                  <span className="sm:hidden">
                    {t.id === 'simulator' ? 'Sim' : t.id === 'sweep' ? 'Sweep' : 'Data'}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Rust Export CTA */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setRustModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/12 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-all hover:bg-amber-500/22 hover:border-amber-400/60"
            >
              <Code2 className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden md:inline">Native Rust Export</span>
              <span className="md:hidden">Rust</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hero Banner (Compact & Collapsible for instant workspace launch) */}
      {!compactHero && (
        <section className="relative border-b border-slate-800/70 bg-aerospace-grid">
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#06090f]/45 to-[#06090f]" />
          <div className="relative mx-auto flex max-w-[1600px] flex-col gap-3 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl">
              <div className="mb-1.5 inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/80 px-2.5 py-0.5 font-mono text-[10.5px] text-slate-300">
                <ShieldCheck className="h-3 w-3 text-emerald-400" />
                <span>256-Case Full-Factorial Matrix · H₂/Air &amp; H₂/O₂ Benchmarks</span>
              </div>
              <h1 className="text-xl sm:text-2xl lg:text-[28px] font-bold tracking-tight text-white">
                PulseLab — Zero-Mesh 1D PDE Cycle Simulator.
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-300">
                Simulate valveless H₂/Air and H₂/O₂ detonation waves in milliseconds. Validated against{' '}
                <span className="text-emerald-300 font-medium">Bogoi et al. (Aerospace 2024)</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={handleLaunchWorkspace}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs sm:text-sm font-bold text-[#04130c] shadow-lg shadow-emerald-500/25 transition-all hover:bg-emerald-400"
              >
                <Rocket className="h-4 w-4" />
                Launch Live Workspace
              </button>
              <button
                onClick={() => handleSelectTab('sweep')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-200 transition-all hover:border-slate-500 hover:bg-slate-800"
              >
                <Grid className="h-4 w-4 text-sky-400" />
                Explore 256 Cases
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Main Workspace */}
      <main
        ref={workspaceRef}
        className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-4 sm:px-6 scroll-mt-16"
      >
        {/* Live KPI Readout Cards Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 px-3.5 py-3 shadow-lg">
            <div className="flex items-center justify-between text-[10.5px] font-medium text-slate-400">
              <span>Leading Shock Speed</span>
              <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-white">
                {telemetry.shockSpeedMs.toFixed(0)}
              </span>
              <span className="text-[11px] text-slate-400">m/s</span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] tabular-nums">
              <span className="text-slate-500">vs {bench.benchmarkShockSpeedMs} bmk </span>
              <span className={Math.abs(shockDelta) < 25 ? 'text-emerald-400' : 'text-amber-400'}>
                ({shockDelta >= 0 ? '+' : ''}
                {shockDelta.toFixed(0)})
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 px-3.5 py-3 shadow-lg">
            <div className="flex items-center justify-between text-[10.5px] font-medium text-slate-400">
              <span>Peak Cycle Pressure</span>
              <Gauge className="h-3.5 w-3.5 text-amber-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-amber-300">
                {telemetry.peakPressureBar.toFixed(2)}
              </span>
              <span className="text-[11px] text-slate-400">bar</span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
              Gain ΔP/P₀: <span className="text-slate-300">{telemetry.pressureGain.toFixed(2)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 px-3.5 py-3 shadow-lg">
            <div className="flex items-center justify-between text-[10.5px] font-medium text-slate-400">
              <span>Est. Exit Mach</span>
              <Wind className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-emerald-300">
                {telemetry.exitMach.toFixed(2)}
              </span>
              <span className="text-[11px] text-slate-400">M</span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] tabular-nums">
              {telemetry.exitMach >= 1.15 ? (
                <span className="text-amber-300">Mach disk active</span>
              ) : telemetry.exitMach >= 1.0 ? (
                <span className="text-emerald-400">Choked supersonic</span>
              ) : (
                <span className="text-slate-500">Subsonic exhaust</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 px-3.5 py-3 shadow-lg">
            <div className="flex items-center justify-between text-[10.5px] font-medium text-slate-400">
              <span>Effective Frequency</span>
              <Play className="h-3.5 w-3.5 text-cyan-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-sky-300">
                {telemetry.effectiveFrequencyHz.toFixed(1)}
              </span>
              <span className="text-[11px] text-slate-400">Hz</span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
              Cmd: {params.sparkFrequencyHz} Hz · {params.filterEnabled ? 'filtered' : 'unfiltered'}
            </div>
          </div>

          <div
            className={`rounded-xl border px-3.5 py-3 shadow-lg ${
              telemetry.misfireRatePct >= 20
                ? 'border-red-500/45 bg-red-950/25'
                : telemetry.misfireRatePct >= 8
                ? 'border-amber-500/40 bg-amber-950/20'
                : 'border-slate-800/90 bg-[#0b111b]/95'
            }`}
          >
            <div className="flex items-center justify-between text-[10.5px] font-medium text-slate-400">
              <span>Misfire Rate</span>
              {telemetry.misfireRatePct >= 15 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              )}
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span
                className={`text-xl font-bold ${
                  telemetry.misfireRatePct >= 20
                    ? 'text-red-400'
                    : telemetry.misfireRatePct >= 8
                    ? 'text-amber-300'
                    : 'text-emerald-300'
                }`}
              >
                {telemetry.misfireRatePct.toFixed(1)}
              </span>
              <span className="text-[11px] text-slate-400">%</span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
              Cutoff ER &lt; {bench.leanCutoffEr.toFixed(1)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 px-3.5 py-3 shadow-lg">
            <div className="flex items-center justify-between text-[10.5px] font-medium text-slate-400">
              <span>Active Geometry</span>
              <Activity className="h-3.5 w-3.5 text-violet-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-slate-100">{params.exhaustLengthMm}</span>
              <span className="text-[11px] text-slate-400">mm</span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
              {bench.shortLabel} · Case #{telemetry.caseId}/256
            </div>
          </div>
        </section>

        {/* Tab Views */}
        {activeTab === 'simulator' && (
          <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] xl:grid-cols-[330px_1fr] gap-4 items-start">
            <ControlSidebar
              params={params}
              showBenchmarkOverlay={showBenchmarkOverlay}
              onChangeParams={handleChangeParams}
              onToggleBenchmarkOverlay={() => setShowBenchmarkOverlay((v) => !v)}
            />

            <div className="flex flex-col gap-4 min-w-0">
              <WaveVisualizerCanvas
                solverRef={solverRef}
                params={params}
                telemetry={telemetry}
                isPlaying={isPlaying}
                timeScale={timeScale}
                renderTick={renderTick}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                onStep={handleStep}
                onReset={handleReset}
                onChangeTimeScale={setTimeScale}
              />

              <KuliteTelemetryPanel
                solverRef={solverRef}
                params={params}
                telemetry={telemetry}
                renderTick={renderTick}
                onChangeParams={handleChangeParams}
              />

              <BenchmarkCharts
                params={params}
                telemetry={telemetry}
                showBenchmarkOverlay={showBenchmarkOverlay}
              />
            </div>
          </div>
        )}

        {activeTab === 'sweep' && (
          <SweepExplorerTab
            params={params}
            results={sweepResults}
            isRunning={sweepRunning}
            progress={sweepProgress}
            elapsedMs={sweepElapsedMs}
            onRunSweep={() => void handleRunSweep()}
            onLoadCase={handleLoadSweepCase}
          />
        )}

        {activeTab === 'validation' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(['H2Air', 'H2O2'] as const).map((cid) => {
                const b = CAMPAIGN_BENCHMARKS[cid];
                return (
                  <div
                    key={cid}
                    className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0b111b]/95 p-5 shadow-xl"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-base font-bold text-slate-100">{b.label}</h3>
                      <span
                        className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold border"
                        style={{
                          color: b.color,
                          borderColor: `${b.color}55`,
                          backgroundColor: `${b.color}18`,
                        }}
                      >
                        Bogoi et al. (2024)
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mb-4 leading-relaxed min-h-[2.5rem]">{b.description}</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">Opt. Length</div>
                        <div className="mt-0.5 font-bold text-slate-100">{b.optimalLengthMm} mm</div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">Shock Speed</div>
                        <div className="mt-0.5 font-bold" style={{ color: b.color }}>
                          ~{b.benchmarkShockSpeedMs} m/s
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">Lean Cutoff</div>
                        <div className="mt-0.5 font-bold text-amber-300">
                          ER {b.leanCutoffEr.toFixed(1)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">Exit Mach</div>
                        <div className="mt-0.5 font-bold text-emerald-300">
                          M {b.benchmarkExitMach.toFixed(2)}
                        </div>
                      </div>
                    </div>
                    <div className="mt-auto pt-4">
                      <button
                        onClick={() => {
                          handleChangeParams({
                            ...params,
                            campaign: cid,
                            exhaustLengthMm: b.optimalLengthMm,
                            sparkFrequencyHz: b.optimalFrequencyHz,
                            pFuelBar: b.optimalPFuelBar,
                            pOxBar: b.optimalPOxBar,
                            equivalenceRatio: 1.0,
                          });
                          setActiveTab('simulator');
                          showToast(`Loaded optimal ${b.shortLabel} benchmark`);
                        }}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors"
                      >
                        Simulate Optimal {b.shortLabel} Configuration
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <BenchmarkCharts
              params={params}
              telemetry={telemetry}
              showBenchmarkOverlay={true}
            />

            <div className="rounded-xl border border-slate-800/90 bg-[#0b111b]/95 p-5 shadow-xl text-xs text-slate-300 leading-relaxed">
              <h3 className="text-sm font-semibold text-slate-100 mb-2">
                Experimental Geometry &amp; Signal Filtering Specification
              </h3>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-2.5 list-disc pl-4 text-slate-400">
                <li>
                  Dual Kulite pressure transducers fixed at <span className="font-mono text-sky-300">36 mm</span> and{' '}
                  <span className="font-mono text-emerald-300">136 mm</span> downstream (run-up distance &lt; 200 mm, Δx = 100 mm).
                </li>
                <li>
                  Synthetic telemetry sampled at <span className="font-mono text-slate-200">20 kHz</span> (50 µs spacing) with realistic spark EMI Dirac artifacts and weak misfire pulses.
                </li>
                <li>
                  <span className="font-mono text-amber-300">1.5 bar minimum threshold</span> removes sub-detonation weak cycles and ignition electromagnetic interference spikes.
                </li>
                <li>
                  <span className="font-mono text-violet-300">±15–25% cycle-period deduplication</span> suppresses secondary acoustic reflections and trailing ring-down spikes.
                </li>
              </ul>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-800/70 bg-[#06090f]/90 px-4 py-3 text-center text-[11px] text-slate-500">
        PulseLab Quasi-1D Euler/ZND Kernel · Reference Rust Crate:{' '}
        <span className="font-mono text-slate-400">solver/Cargo.toml</span> &amp;{' '}
        <span className="font-mono text-slate-400">solver/src/lib.rs</span> · Experimental Benchmark: Bogoi et al. (Aerospace, 2024)
      </footer>

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-emerald-500/40 bg-[#091311]/95 px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-sm">
          {toastMsg}
        </div>
      )}

      {/* Native Rust Export Modal */}
      <RustExportModal
        open={rustModalOpen}
        params={params}
        onClose={() => setRustModalOpen(false)}
      />
    </div>
  );
}
