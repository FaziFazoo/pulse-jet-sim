export type OxidizerCampaign = 'H2Air' | 'H2O2';

export type ExhaustLengthMm = 200 | 300 | 400 | 500;
export type SparkFrequencyHz = 100 | 150 | 233 | 350;
export type FuelPressureBar = 5.5 | 7.0 | 8.5 | 10.0;
export type OxPressureBar = 9.0 | 7.5 | 6.0 | 4.5;

export const EXHAUST_LENGTHS_MM: readonly ExhaustLengthMm[] = [200, 300, 400, 500];
export const SPARK_FREQUENCIES_HZ: readonly SparkFrequencyHz[] = [100, 150, 233, 350];
export const FUEL_PRESSURES_BAR: readonly FuelPressureBar[] = [5.5, 7.0, 8.5, 10.0];
export const OX_PRESSURES_BAR: readonly OxPressureBar[] = [9.0, 7.5, 6.0, 4.5];

export const SENSOR_1_MM = 36;
export const SENSOR_2_MM = 136;
export const SENSOR_SPACING_M = (SENSOR_2_MM - SENSOR_1_MM) * 1e-3; // 0.100 m
export const KULITE_SAMPLE_HZ = 20_000;
export const P_AMBIENT_BAR = 1.01325;
export const T_AMBIENT_K = 300.0;

export interface SimulationParams {
  campaign: OxidizerCampaign;
  exhaustLengthMm: ExhaustLengthMm;
  sparkFrequencyHz: SparkFrequencyHz;
  pFuelBar: FuelPressureBar;
  pOxBar: OxPressureBar;
  equivalenceRatio: number;
  filterEnabled: boolean;
  filterThresholdBar: number;
  dedupWindowPct: number; // 15..25%
}

export interface CampaignBenchmark {
  id: OxidizerCampaign;
  label: string;
  shortLabel: string;
  oxidizerLabel: string;
  optimalLengthMm: ExhaustLengthMm;
  optimalFrequencyHz: SparkFrequencyHz;
  optimalPFuelBar: FuelPressureBar;
  optimalPOxBar: OxPressureBar;
  leanCutoffEr: number;
  benchmarkShockSpeedMs: number;
  benchmarkExitMach: number;
  gamma: number;
  rGas: number;
  baseHeatReleaseJKg: number;
  color: string;
  description: string;
  lengthBenchmarks: Array<{ lengthMm: number; shockSpeedMs: number; pressureGain: number; exitMach: number }>;
  erStabilityCurve: Array<{ er: number; misfirePct: number; shockSpeedMs: number }>;
}

export const CAMPAIGN_BENCHMARKS: Record<OxidizerCampaign, CampaignBenchmark> = {
  H2Air: {
    id: 'H2Air',
    label: 'H₂/Air Campaign',
    shortLabel: 'H₂/Air',
    oxidizerLabel: 'Compressed Air',
    optimalLengthMm: 500,
    optimalFrequencyHz: 100,
    optimalPFuelBar: 10.0,
    optimalPOxBar: 6.0,
    leanCutoffEr: 0.6,
    benchmarkShockSpeedMs: 668,
    benchmarkExitMach: 1.08,
    gamma: 1.34,
    rGas: 312.88,
    baseHeatReleaseJKg: 2.15e6,
    color: '#38bdf8',
    description:
      'Optimal 500 mm tube at 6 bar Air / 10 bar H₂ (100 Hz). Leading shock ~668 m/s. Lean cutoff ER < 0.6 triggers rising misfire rate.',
    lengthBenchmarks: [
      { lengthMm: 200, shockSpeedMs: 542, pressureGain: 2.3, exitMach: 0.91 },
      { lengthMm: 300, shockSpeedMs: 598, pressureGain: 3.1, exitMach: 0.98 },
      { lengthMm: 400, shockSpeedMs: 641, pressureGain: 3.9, exitMach: 1.04 },
      { lengthMm: 500, shockSpeedMs: 668, pressureGain: 4.6, exitMach: 1.08 },
    ],
    erStabilityCurve: [
      { er: 0.1, misfirePct: 96, shockSpeedMs: 360 },
      { er: 0.2, misfirePct: 86, shockSpeedMs: 395 },
      { er: 0.3, misfirePct: 72, shockSpeedMs: 430 },
      { er: 0.4, misfirePct: 54, shockSpeedMs: 485 },
      { er: 0.5, misfirePct: 34, shockSpeedMs: 540 },
      { er: 0.6, misfirePct: 12, shockSpeedMs: 604 },
      { er: 0.8, misfirePct: 4.2, shockSpeedMs: 648 },
      { er: 1.0, misfirePct: 1.8, shockSpeedMs: 668 },
      { er: 1.2, misfirePct: 2.4, shockSpeedMs: 660 },
      { er: 1.4, misfirePct: 6.5, shockSpeedMs: 632 },
      { er: 1.5, misfirePct: 9.2, shockSpeedMs: 618 },
    ],
  },
  H2O2: {
    id: 'H2O2',
    label: 'H₂/O₂ Campaign',
    shortLabel: 'H₂/O₂',
    oxidizerLabel: 'Pure Oxygen',
    optimalLengthMm: 300,
    optimalFrequencyHz: 100,
    optimalPFuelBar: 10.0,
    optimalPOxBar: 6.0,
    leanCutoffEr: 0.1,
    benchmarkShockSpeedMs: 699,
    benchmarkExitMach: 1.3,
    gamma: 1.26,
    rGas: 316.96,
    baseHeatReleaseJKg: 3.35e6,
    color: '#10b981',
    description:
      'Optimal 300 mm tube at 6 bar O₂ / 10 bar H₂ (100 Hz). Leading shock ~699 m/s, peak exhaust Mach disk ~Mach 1.3, detonates down to ER 0.1.',
    lengthBenchmarks: [
      { lengthMm: 200, shockSpeedMs: 635, pressureGain: 5.2, exitMach: 1.18 },
      { lengthMm: 300, shockSpeedMs: 699, pressureGain: 6.8, exitMach: 1.30 },
      { lengthMm: 400, shockSpeedMs: 678, pressureGain: 6.1, exitMach: 1.24 },
      { lengthMm: 500, shockSpeedMs: 656, pressureGain: 5.5, exitMach: 1.19 },
    ],
    erStabilityCurve: [
      { er: 0.1, misfirePct: 5.8, shockSpeedMs: 562 },
      { er: 0.2, misfirePct: 2.1, shockSpeedMs: 612 },
      { er: 0.3, misfirePct: 1.2, shockSpeedMs: 641 },
      { er: 0.4, misfirePct: 0.9, shockSpeedMs: 660 },
      { er: 0.5, misfirePct: 0.7, shockSpeedMs: 674 },
      { er: 0.6, misfirePct: 0.6, shockSpeedMs: 682 },
      { er: 0.8, misfirePct: 0.5, shockSpeedMs: 693 },
      { er: 1.0, misfirePct: 0.4, shockSpeedMs: 699 },
      { er: 1.2, misfirePct: 0.6, shockSpeedMs: 691 },
      { er: 1.4, misfirePct: 1.3, shockSpeedMs: 672 },
      { er: 1.5, misfirePct: 1.8, shockSpeedMs: 660 },
    ],
  },
};

export interface FactorialCaseSpec {
  caseId: number; // 1..256
  exhaustLengthMm: ExhaustLengthMm;
  sparkFrequencyHz: SparkFrequencyHz;
  pFuelBar: FuelPressureBar;
  pOxBar: OxPressureBar;
  pressureRatio: number;
}

/** Exact 256-case full-factorial matrix from Bogoi et al. (Aerospace 2024). */
export const FACTORIAL_MATRIX_256: readonly FactorialCaseSpec[] = (() => {
  const list: FactorialCaseSpec[] = [];
  let caseId = 1;
  for (const exhaustLengthMm of EXHAUST_LENGTHS_MM) {
    for (const sparkFrequencyHz of SPARK_FREQUENCIES_HZ) {
      for (const pFuelBar of FUEL_PRESSURES_BAR) {
        for (const pOxBar of OX_PRESSURES_BAR) {
          list.push({
            caseId,
            exhaustLengthMm,
            sparkFrequencyHz,
            pFuelBar,
            pOxBar,
            pressureRatio: Number((pFuelBar / pOxBar).toFixed(3)),
          });
          caseId += 1;
        }
      }
    }
  }
  return list;
})();

export function getCaseId(
  exhaustLengthMm: ExhaustLengthMm,
  sparkFrequencyHz: SparkFrequencyHz,
  pFuelBar: FuelPressureBar,
  pOxBar: OxPressureBar
): number {
  const li = EXHAUST_LENGTHS_MM.indexOf(exhaustLengthMm);
  const fi = SPARK_FREQUENCIES_HZ.indexOf(sparkFrequencyHz);
  const pi = FUEL_PRESSURES_BAR.indexOf(pFuelBar);
  const oi = OX_PRESSURES_BAR.indexOf(pOxBar);
  if (li < 0 || fi < 0 || pi < 0 || oi < 0) return 1;
  return li * 64 + fi * 16 + pi * 4 + oi + 1;
}

/** Estimate nominal equivalence ratio from manifold pressure ratio for helper suggestion. */
export function estimateErFromPressures(
  campaign: OxidizerCampaign,
  pFuelBar: number,
  pOxBar: number
): number {
  const ratio = pFuelBar / Math.max(pOxBar, 0.1);
  // Anchor optimal 10 / 6 = 1.667 -> ER ~ 1.0
  const scaled = campaign === 'H2Air' ? ratio * 0.6 : ratio * 0.6;
  return Math.round(Math.max(0.1, Math.min(1.5, scaled)) * 50) / 50;
}

export const DEFAULT_PARAMS: SimulationParams = {
  campaign: 'H2Air',
  exhaustLengthMm: 500,
  sparkFrequencyHz: 100,
  pFuelBar: 10.0,
  pOxBar: 6.0,
  equivalenceRatio: 1.0,
  filterEnabled: true,
  filterThresholdBar: 1.5,
  dedupWindowPct: 20,
};

export const OPTIMAL_PRESETS: Record<OxidizerCampaign, SimulationParams> = {
  H2Air: {
    campaign: 'H2Air',
    exhaustLengthMm: 500,
    sparkFrequencyHz: 100,
    pFuelBar: 10.0,
    pOxBar: 6.0,
    equivalenceRatio: 1.0,
    filterEnabled: true,
    filterThresholdBar: 1.5,
    dedupWindowPct: 20,
  },
  H2O2: {
    campaign: 'H2O2',
    exhaustLengthMm: 300,
    sparkFrequencyHz: 100,
    pFuelBar: 10.0,
    pOxBar: 6.0,
    equivalenceRatio: 1.0,
    filterEnabled: true,
    filterThresholdBar: 1.5,
    dedupWindowPct: 20,
  },
};
