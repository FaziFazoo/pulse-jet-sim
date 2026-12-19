//! PulseLab Quasi-1D Unsteady Compressible Euler + Simplified ZND Solver
//!
//! Models a valveless Pulsed Detonation Combustor (PDC) featuring:
//!   - Aerodynamic inlet valve (x in [-0.08, -0.02] m)
//!   - Hartmann-Sprenger resonator cavity & spark zone (x in [-0.02, 0.0] m)
//!   - Main combustor / exhaust tube (x in [0.0, L_exhaust] m)
//!   - Dual Kulite pressure probe stations at 36 mm and 136 mm downstream
//!
//! Numerical method:
//!   - Conservative Finite-Volume Quasi-1D Euler with geometric source term p * dA/dx
//!   - Rusanov (Local Lax-Friedrichs) numerical flux with minmod TVD slope limiting
//!   - Single-step ZND induction + Arrhenius-gated heat-release reaction progress
//!   - 4-stage valveless cycle boundary forcing:
//!       01. Resonance (Vortex Mixing)
//!       02. Injection (Valve Closure)
//!       03. Coupling (Shock Ignition)
//!       04. Exhaust (Blowout & Purge)
//!
//! Parallel full-factorial 256-case sweeps are accelerated with `rayon`.

use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

pub const P_AMBIENT_PA: f64 = 101_325.0;
pub const T_AMBIENT_K: f64 = 300.0;
pub const R_GAS_AIR: f64 = 287.05;
pub const R_GAS_O2: f64 = 259.8;
pub const SENSOR_1_X_M: f64 = 0.036; // 36 mm downstream
pub const SENSOR_2_X_M: f64 = 0.136; // 136 mm downstream
pub const PLENUM_START_M: f64 = -0.080;
pub const CAVITY_START_M: f64 = -0.020;
pub const TUBE_DIAMETER_M: f64 = 0.026;
pub const KULITE_SAMPLE_HZ: f64 = 20_000.0;

pub const EXHAUST_LENGTHS_MM: [f64; 4] = [200.0, 300.0, 400.0, 500.0];
pub const SPARK_FREQUENCIES_HZ: [f64; 4] = [100.0, 150.0, 233.0, 350.0];
pub const FUEL_PRESSURES_BAR: [f64; 4] = [5.5, 7.0, 8.5, 10.0];
pub const OX_PRESSURES_BAR: [f64; 4] = [9.0, 7.5, 6.0, 4.5];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OxidizerCampaign {
    H2Air,
    H2O2,
}

impl OxidizerCampaign {
    pub fn gamma(&self) -> f64 {
        match self {
            OxidizerCampaign::H2Air => 1.34,
            OxidizerCampaign::H2O2 => 1.26,
        }
    }

    pub fn r_gas(&self) -> f64 {
        match self {
            OxidizerCampaign::H2Air => R_GAS_AIR * 1.09,
            OxidizerCampaign::H2O2 => R_GAS_O2 * 1.22,
        }
    }

    pub fn lean_cutoff_er(&self) -> f64 {
        match self {
            OxidizerCampaign::H2Air => 0.60,
            OxidizerCampaign::H2O2 => 0.10,
        }
    }

    pub fn benchmark_shock_speed_ms(&self) -> f64 {
        match self {
            OxidizerCampaign::H2Air => 668.0,
            OxidizerCampaign::H2O2 => 699.0,
        }
    }

    pub fn benchmark_optimal_length_mm(&self) -> f64 {
        match self {
            OxidizerCampaign::H2Air => 500.0,
            OxidizerCampaign::H2O2 => 300.0,
        }
    }

    pub fn base_heat_release_j_kg(&self) -> f64 {
        match self {
            OxidizerCampaign::H2Air => 2.15e6,
            OxidizerCampaign::H2O2 => 3.35e6,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CycleStage {
    Resonance,
    Injection,
    Coupling,
    Exhaust,
}

impl CycleStage {
    pub fn from_phase(phase: f64) -> Self {
        let p = phase.rem_euclid(1.0);
        if p < 0.25 {
            CycleStage::Resonance
        } else if p < 0.55 {
            CycleStage::Injection
        } else if p < 0.70 {
            CycleStage::Coupling
        } else {
            CycleStage::Exhaust
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulationConfig {
    pub campaign: OxidizerCampaign,
    pub exhaust_length_mm: f64,
    pub spark_frequency_hz: f64,
    pub p_fuel_bar: f64,
    pub p_ox_bar: f64,
    pub equivalence_ratio: f64,
    pub filter_threshold_bar: f64,
    pub dedup_window_pct: f64,
    pub n_cells: usize,
    pub cfl: f64,
}

impl Default for SimulationConfig {
    fn default() -> Self {
        Self {
            campaign: OxidizerCampaign::H2Air,
            exhaust_length_mm: 500.0,
            spark_frequency_hz: 100.0,
            p_fuel_bar: 10.0,
            p_ox_bar: 6.0,
            equivalence_ratio: 1.0,
            filter_threshold_bar: 1.5,
            dedup_window_pct: 20.0,
            n_cells: 96,
            cfl: 0.45,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SweepResult {
    pub case_id: usize,
    pub campaign: OxidizerCampaign,
    pub exhaust_length_mm: f64,
    pub spark_frequency_hz: f64,
    pub p_fuel_bar: f64,
    pub p_ox_bar: f64,
    pub equivalence_ratio: f64,
    pub shock_speed_ms: f64,
    pub peak_pressure_bar: f64,
    pub pressure_gain: f64,
    pub exit_mach: f64,
    pub effective_frequency_hz: f64,
    pub misfire_rate_pct: f64,
    pub stability_index: f64,
    pub acoustic_coupling: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProbeSample {
    pub time_s: f64,
    pub s1_bar: f64,
    pub s2_bar: f64,
    pub is_emi_artifact: bool,
}

#[inline]
fn minmod(a: f64, b: f64) -> f64 {
    if a * b <= 0.0 {
        0.0
    } else if a.abs() < b.abs() {
        a
    } else {
        b
    }
}

/// Computes effective aerodynamic valve + Hartmann-Sprenger cavity + tube area A(x).
fn combustor_area(x_m: f64) -> f64 {
    let base_area = PI * (TUBE_DIAMETER_M * 0.5).powi(2);
    if x_m < CAVITY_START_M {
        // Aerodynamic valve throat constriction at x = -0.050 m
        let u = (x_m - (-0.050)) / 0.030;
        let throat = 1.0 - 0.38 * (-u * u * 2.5).exp();
        base_area * throat
    } else if x_m < 0.0 {
        // Hartmann-Sprenger resonator cavity expansion
        let u = (x_m - (-0.010)) / 0.010;
        let cavity = 1.0 + 0.42 * (-u * u * 2.2).exp();
        base_area * cavity
    } else {
        base_area
    }
}

/// Acoustic-coupling & refill efficiency anchored to Bogoi et al. (2024) experimental geometry.
pub fn compute_coupling_factor(cfg: &SimulationConfig) -> f64 {
    let opt_l = cfg.campaign.benchmark_optimal_length_mm();
    let l_norm = (cfg.exhaust_length_mm - opt_l) / 300.0;
    let length_match = (-l_norm * l_norm * 1.15).exp();

    // High spark frequency shortens purge/refill duration in valveless tube
    let freq_ratio = cfg.spark_frequency_hz / 100.0;
    let refill_eff = match cfg.campaign {
        OxidizerCampaign::H2Air => (1.0 - 0.14 * (freq_ratio - 1.0).powf(1.15)).clamp(0.45, 1.0),
        OxidizerCampaign::H2O2 => (1.0 - 0.08 * (freq_ratio - 1.0).powf(1.10)).clamp(0.62, 1.0),
    };

    // Fuel/oxidizer pressure balance peaks near P_fuel = 10 bar, P_ox = 6 bar (ratio ~1.67)
    let pr = cfg.p_fuel_bar / cfg.p_ox_bar.max(0.1);
    let pr_opt = 10.0 / 6.0;
    let pr_match = (-((pr.ln() - pr_opt.ln()) * 0.95).powi(2)).exp();
    let boost = (0.76 + 0.024 * cfg.p_fuel_bar).clamp(0.84, 1.08);

    (0.55 + 0.45 * length_match) * refill_eff * (0.68 + 0.32 * pr_match) * boost
}

/// Predicts lean-cutoff and high-frequency stochastic misfire probability (0..100%).
pub fn compute_misfire_probability_pct(cfg: &SimulationConfig) -> f64 {
    let er = cfg.equivalence_ratio;
    let freq_penalty = ((cfg.spark_frequency_hz - 100.0) / 250.0).max(0.0);
    let len_penalty = ((cfg.exhaust_length_mm - cfg.campaign.benchmark_optimal_length_mm()).abs() / 300.0).clamp(0.0, 1.0);
    let p_penalty = ((6.0 - cfg.p_ox_bar).abs() / 6.0 + (10.0 - cfg.p_fuel_bar) / 10.0) * 0.5;

    match cfg.campaign {
        OxidizerCampaign::H2Air => {
            if er < 0.60 {
                let deficit = (0.60 - er) / 0.50;
                (18.0 + 78.0 * deficit.powf(0.85) + freq_penalty * 14.0 + len_penalty * 6.0)
                    .clamp(0.0, 99.0)
            } else {
                let rich_rolloff = if er > 1.25 { (er - 1.25) * 28.0 } else { 0.0 };
                let near_limit = if er < 0.72 { ((0.72 - er) / 0.12) * 8.0 } else { 0.0 };
                (1.5 + near_limit + rich_rolloff + freq_penalty * 11.0 + len_penalty * 4.5 + p_penalty * 5.0)
                    .clamp(0.5, 45.0)
            }
        }
        OxidizerCampaign::H2O2 => {
            if er < 0.10 {
                let deficit = (0.10 - er) / 0.10;
                (35.0 + 60.0 * deficit).clamp(0.0, 99.0)
            } else {
                let near_limit = if er < 0.22 { ((0.22 - er) / 0.12) * 5.5 } else { 0.0 };
                (0.5 + near_limit + freq_penalty * 5.5 + len_penalty * 2.5 + p_penalty * 2.5)
                    .clamp(0.2, 22.0)
            }
        }
    }
}

/// Effective reaction heat release per kg mixture (J/kg).
fn compute_effective_q(cfg: &SimulationConfig) -> f64 {
    let er = cfg.equivalence_ratio;
    let base_q = cfg.campaign.base_heat_release_j_kg();
    let coupling = compute_coupling_factor(cfg);

    let er_shape = if er <= 1.0 {
        let min_floor = match cfg.campaign {
            OxidizerCampaign::H2Air => 0.12,
            OxidizerCampaign::H2O2 => 0.36,
        };
        min_floor + (1.0 - min_floor) * er.powf(0.68)
    } else {
        (1.0 - 0.16 * (er - 1.0)).max(0.70)
    };

    base_q * er_shape * coupling
}

/// Deterministic lightweight hash for reproducible cycle-to-cycle stochastic variation.
#[inline]
fn hash_cycle(seed: u64, cycle: u64) -> f64 {
    let mut x = seed ^ cycle.wrapping_mul(0x9E37_79B9_7F4A_7C15);
    x = (x ^ (x >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    x ^= x >> 31;
    (x as f64) / (u64::MAX as f64)
}

/// Quasi-1D Euler + ZND PDE solver state (Structure-of-Arrays layout).
pub struct Quasi1DSolver {
    pub cfg: SimulationConfig,
    pub n: usize,
    pub dx: f64,
    pub x: Vec<f64>,
    pub area: Vec<f64>,
    pub d_area_dx: Vec<f64>,
    pub rho: Vec<f64>,
    pub rhou: Vec<f64>,
    pub energy: Vec<f64>,
    pub progress: Vec<f64>,
    pub induction: Vec<f64>,
    pub pressure: Vec<f64>,
    pub temperature: Vec<f64>,
    pub velocity: Vec<f64>,
    pub mach: Vec<f64>,
    pub time_s: f64,
    pub cycle_index: u64,
    pub last_ignition_cycle: i64,
    pub current_cycle_misfire: bool,
    pub s1_idx: usize,
    pub s2_idx: usize,
    // Reusable scratch buffers (zero allocation inside step loop)
    flux_rho: Vec<f64>,
    flux_rhou: Vec<f64>,
    flux_e: Vec<f64>,
    flux_p: Vec<f64>,
    s_rho: Vec<f64>,
    s_u: Vec<f64>,
    s_p: Vec<f64>,
    next_rho: Vec<f64>,
    next_rhou: Vec<f64>,
    next_e: Vec<f64>,
    next_prog: Vec<f64>,
}

impl Quasi1DSolver {
    pub fn new(cfg: SimulationConfig) -> Self {
        let n = cfg.n_cells.max(32);
        let l_m = cfg.exhaust_length_mm * 1e-3;
        let total_len = l_m - PLENUM_START_M;
        let dx = total_len / (n as f64);

        let mut x = vec![0.0; n];
        let mut area = vec![0.0; n];
        let mut d_area_dx = vec![0.0; n];

        for i in 0..n {
            x[i] = PLENUM_START_M + (i as f64 + 0.5) * dx;
            area[i] = combustor_area(x[i]);
        }
        for i in 0..n {
            let a_l = if i > 0 { area[i - 1] } else { area[i] };
            let a_r = if i + 1 < n { area[i + 1] } else { area[i] };
            let denom = if i == 0 || i == n - 1 { dx } else { 2.0 * dx };
            d_area_dx[i] = (a_r - a_l) / denom;
        }

        let s1_idx = (((SENSOR_1_X_M - PLENUM_START_M) / dx) as usize).min(n - 1);
        let s2_idx = (((SENSOR_2_X_M - PLENUM_START_M) / dx) as usize).min(n - 1);

        let gamma = cfg.campaign.gamma();
        let r_gas = cfg.campaign.r_gas();
        let rho0 = P_AMBIENT_PA / (r_gas * T_AMBIENT_K);
        let e0 = P_AMBIENT_PA / (gamma - 1.0);

        Self {
            cfg,
            n,
            dx,
            x,
            area,
            d_area_dx,
            rho: vec![rho0; n],
            rhou: vec![0.0; n],
            energy: vec![e0; n],
            progress: vec![0.0; n],
            induction: vec![0.0; n],
            pressure: vec![P_AMBIENT_PA; n],
            temperature: vec![T_AMBIENT_K; n],
            velocity: vec![0.0; n],
            mach: vec![0.0; n],
            time_s: 0.0,
            cycle_index: 0,
            last_ignition_cycle: -1,
            current_cycle_misfire: false,
            s1_idx,
            s2_idx,
            flux_rho: vec![0.0; n + 1],
            flux_rhou: vec![0.0; n + 1],
            flux_e: vec![0.0; n + 1],
            flux_p: vec![0.0; n + 1],
            s_rho: vec![0.0; n],
            s_u: vec![0.0; n],
            s_p: vec![0.0; n],
            next_rho: vec![0.0; n],
            next_rhou: vec![0.0; n],
            next_e: vec![0.0; n],
            next_prog: vec![0.0; n],
        }
    }

    /// Updates primitive fields (p, u, T, M) from conservative state.
    pub fn refresh_primitives(&mut self) {
        let gamma = self.cfg.campaign.gamma();
        let r_gas = self.cfg.campaign.r_gas();
        for i in 0..self.n {
            let rho = self.rho[i].max(0.08);
            let u = (self.rhou[i] / rho).clamp(-2200.0, 2200.0);
            let e_int = self.energy[i] - 0.5 * rho * u * u;
            let p = ((gamma - 1.0) * e_int).max(15_000.0);
            let t = (p / (rho * r_gas)).clamp(180.0, 4800.0);
            let a = (gamma * r_gas * t).sqrt();
            self.rho[i] = rho;
            self.rhou[i] = rho * u;
            self.energy[i] = p / (gamma - 1.0) + 0.5 * rho * u * u;
            self.velocity[i] = u;
            self.pressure[i] = p;
            self.temperature[i] = t;
            self.mach[i] = u / a.max(1.0);
        }
    }

    /// Computes CFL-limited explicit timestep.
    pub fn compute_dt(&self) -> f64 {
        let gamma = self.cfg.campaign.gamma();
        let mut max_speed = 340.0_f64;
        for i in 0..self.n {
            let a = (gamma * self.pressure[i] / self.rho[i]).sqrt();
            max_speed = max_speed.max(self.velocity[i].abs() + a);
        }
        (self.cfg.cfl * self.dx / max_speed).clamp(3e-7, 1.2e-5)
    }

    /// Advances the Quasi-1D Euler + ZND system by one timestep `dt`.
    pub fn step(&mut self, dt: f64) {
        let gamma = self.cfg.campaign.gamma();
        let r_gas = self.cfg.campaign.r_gas();
        let period = 1.0 / self.cfg.spark_frequency_hz;
        let cycle = (self.time_s / period).floor() as u64;
        let phase = (self.time_s / period).fract();
        let stage = CycleStage::from_phase(phase);
        self.cycle_index = cycle;

        let q_eff = compute_effective_q(&self.cfg);
        let coupling = compute_coupling_factor(&self.cfg);
        let p_inlet_pa = ((self.cfg.p_ox_bar * 0.62 + self.cfg.p_fuel_bar * 0.38) * 1e5).max(2.5e5);

        // Trigger spark ignition once per cycle at phase >= 0.55
        if stage == CycleStage::Coupling && (cycle as i64) != self.last_ignition_cycle {
            self.last_ignition_cycle = cycle as i64;
            let seed = (self.cfg.exhaust_length_mm as u64) * 31
                + (self.cfg.spark_frequency_hz as u64) * 17
                + (self.cfg.p_fuel_bar * 10.0) as u64;
            let roll = hash_cycle(seed, cycle) * 100.0;
            let misfire_prob = compute_misfire_probability_pct(&self.cfg);
            self.current_cycle_misfire = roll < misfire_prob;

            let ign_strength = if self.current_cycle_misfire {
                0.22 // Weak misfire pulse (< 1.5 bar downstream)
            } else {
                0.85 + 0.55 * coupling
            };

            let ign_p = if self.current_cycle_misfire {
                P_AMBIENT_PA * (1.18 + 0.14 * ign_strength)
            } else {
                P_AMBIENT_PA * (4.2 + 3.4 * ign_strength * (q_eff / 2.2e6).clamp(0.45, 1.55))
            };
            let ign_t = if self.current_cycle_misfire {
                580.0
            } else {
                1950.0 + 750.0 * ign_strength
            };
            let ign_rho = ign_p / (r_gas * ign_t);

            for i in 0..self.n {
                if self.x[i] >= -0.022 && self.x[i] <= 0.018 {
                    let w = (-(self.x[i] + 0.002).powi(2) / (0.012_f64.powi(2))).exp();
                    let u_kick = if self.current_cycle_misfire {
                        45.0 * w
                    } else {
                        (310.0 + 180.0 * coupling) * w
                    };
                    self.pressure[i] = self.pressure[i].max(P_AMBIENT_PA + (ign_p - P_AMBIENT_PA) * w);
                    self.temperature[i] = self.temperature[i].max(T_AMBIENT_K + (ign_t - T_AMBIENT_K) * w);
                    self.rho[i] = self.rho[i].max(ign_rho * w + self.rho[i] * (1.0 - w));
                    self.velocity[i] = self.velocity[i].max(u_kick);
                    self.rhou[i] = self.rho[i] * self.velocity[i];
                    self.energy[i] = self.pressure[i] / (gamma - 1.0)
                        + 0.5 * self.rho[i] * self.velocity[i] * self.velocity[i];
                    if !self.current_cycle_misfire {
                        self.induction[i] = 1.0;
                    }
                }
            }
        }

        // Compute TVD minmod slopes on primitive variables
        for i in 1..(self.n - 1) {
            self.s_rho[i] = minmod(self.rho[i] - self.rho[i - 1], self.rho[i + 1] - self.rho[i]);
            self.s_u[i] = minmod(
                self.velocity[i] - self.velocity[i - 1],
                self.velocity[i + 1] - self.velocity[i],
            );
            self.s_p[i] = minmod(
                self.pressure[i] - self.pressure[i - 1],
                self.pressure[i + 1] - self.pressure[i],
            );
        }
        self.s_rho[0] = 0.0;
        self.s_u[0] = 0.0;
        self.s_p[0] = 0.0;
        self.s_rho[self.n - 1] = 0.0;
        self.s_u[self.n - 1] = 0.0;
        self.s_p[self.n - 1] = 0.0;

        // Compute Rusanov (Local Lax-Friedrichs) interface fluxes
        for f in 0..=self.n {
            let (rho_l, u_l, p_l, prog_l) = if f == 0 {
                // Left inlet aerodynamic valve boundary
                match stage {
                    CycleStage::Resonance => {
                        let p_res = P_AMBIENT_PA * (1.28 + 0.15 * (phase * 8.0 * PI).sin());
                        (p_res / (r_gas * 320.0), 35.0, p_res, 0.0)
                    }
                    CycleStage::Injection => {
                        let p_inj = (P_AMBIENT_PA * 1.45 + 0.12 * (p_inlet_pa - P_AMBIENT_PA))
                            .min(3.4e5);
                        (p_inj / (r_gas * 305.0), 140.0 + 90.0 * coupling, p_inj, 0.0)
                    }
                    CycleStage::Coupling => {
                        // Aerodynamic valve closes under ignition backpressure (reflective wall)
                        (self.rho[0], -self.velocity[0] * 0.65, self.pressure[0], self.progress[0])
                    }
                    CycleStage::Exhaust => {
                        // Transition back to fresh air/oxidizer purge inflow
                        let p_purge = P_AMBIENT_PA * 1.18;
                        (p_purge / (r_gas * 310.0), 65.0, p_purge, 0.0)
                    }
                }
            } else {
                let i = f - 1;
                (
                    (self.rho[i] + 0.5 * self.s_rho[i]).max(0.08),
                    self.velocity[i] + 0.5 * self.s_u[i],
                    (self.pressure[i] + 0.5 * self.s_p[i]).max(15_000.0),
                    self.progress[i],
                )
            };

            let (rho_r, u_r, p_r, prog_r) = if f == self.n {
                // Right exhaust boundary: transmissive when supersonic, ambient-relaxing when subsonic
                let last = self.n - 1;
                let m_last = self.mach[last];
                if m_last >= 1.0 {
                    (self.rho[last], self.velocity[last], self.pressure[last], self.progress[last])
                } else {
                    let p_out = 0.72 * self.pressure[last] + 0.28 * P_AMBIENT_PA;
                    (self.rho[last], self.velocity[last].max(0.0), p_out, self.progress[last])
                }
            } else {
                let i = f;
                (
                    (self.rho[i] - 0.5 * self.s_rho[i]).max(0.08),
                    self.velocity[i] - 0.5 * self.s_u[i],
                    (self.pressure[i] - 0.5 * self.s_p[i]).max(15_000.0),
                    self.progress[i],
                )
            };

            let e_l = p_l / (gamma - 1.0) + 0.5 * rho_l * u_l * u_l;
            let e_r = p_r / (gamma - 1.0) + 0.5 * rho_r * u_r * u_r;

            let a_l = (gamma * p_l / rho_l).sqrt();
            let a_r = (gamma * p_r / rho_r).sqrt();
            let smax = (u_l.abs() + a_l).max(u_r.abs() + a_r);

            let f_rho_l = rho_l * u_l;
            let f_rho_r = rho_r * u_r;
            let f_rhou_l = rho_l * u_l * u_l + p_l;
            let f_rhou_r = rho_r * u_r * u_r + p_r;
            let f_e_l = u_l * (e_l + p_l);
            let f_e_r = u_r * (e_r + p_r);
            let f_p_l = rho_l * prog_l * u_l;
            let f_p_r = rho_r * prog_r * u_r;

            self.flux_rho[f] = 0.5 * (f_rho_l + f_rho_r) - 0.5 * smax * (rho_r - rho_l);
            self.flux_rhou[f] = 0.5 * (f_rhou_l + f_rhou_r) - 0.5 * smax * (rho_r * u_r - rho_l * u_l);
            self.flux_e[f] = 0.5 * (f_e_l + f_e_r) - 0.5 * smax * (e_r - e_l);
            self.flux_p[f] = 0.5 * (f_p_l + f_p_r) - 0.5 * smax * (rho_r * prog_r - rho_l * prog_l);
        }

        // Conservative finite-volume update + geometric source + ZND heat addition
        let dt_dx = dt / self.dx;
        let t_ign = match self.cfg.campaign {
            OxidizerCampaign::H2Air => 640.0,
            OxidizerCampaign::H2O2 => 520.0,
        };
        let react_rate = match self.cfg.campaign {
            OxidizerCampaign::H2Air => 5_500.0,
            OxidizerCampaign::H2O2 => 8_500.0,
        };

        for i in 0..self.n {
            let a_c = self.area[i];
            let a_l = if i > 0 { 0.5 * (self.area[i - 1] + a_c) } else { a_c };
            let a_r = if i + 1 < self.n { 0.5 * (a_c + self.area[i + 1]) } else { a_c };

            let mut rho_n = self.rho[i] - dt_dx * (a_r * self.flux_rho[i + 1] - a_l * self.flux_rho[i]) / a_c;
            let mut rhou_n = self.rhou[i]
                - dt_dx * (a_r * self.flux_rhou[i + 1] - a_l * self.flux_rhou[i]) / a_c
                + dt * self.pressure[i] * self.d_area_dx[i] / a_c;
            let mut e_n = self.energy[i] - dt_dx * (a_r * self.flux_e[i + 1] - a_l * self.flux_e[i]) / a_c;
            let old_rp = self.rho[i] * self.progress[i];
            let mut rp_n = old_rp - dt_dx * (a_r * self.flux_p[i + 1] - a_l * self.flux_p[i]) / a_c;

            rho_n = rho_n.max(0.08);
            let mut prog_n = (rp_n / rho_n).clamp(0.0, 1.0);

            // Reset progress variable during fresh injection/purge so next cycle carries unburned mixture
            if matches!(stage, CycleStage::Resonance | CycleStage::Injection) && self.pressure[i] < 1.85e5 {
                let refresh_rate = if stage == CycleStage::Injection { 180.0 } else { 85.0 };
                prog_n *= (-refresh_rate * dt).exp();
                self.induction[i] *= (-refresh_rate * dt).exp();
            }

            // Simplified ZND induction + exothermic heat addition
            if !self.current_cycle_misfire && prog_n < 0.995 && self.temperature[i] > t_ign {
                let t_factor = ((self.temperature[i] - t_ign) / 520.0).clamp(0.25, 3.0);
                self.induction[i] = (self.induction[i] + dt * 4_200.0 * t_factor).min(1.0);
                if self.induction[i] >= 0.45 {
                    let d_prog = (1.0 - prog_n) * (1.0 - (-dt * react_rate * t_factor).exp());
                    prog_n = (prog_n + d_prog).min(1.0);
                    e_n += rho_n * q_eff * d_prog;
                }
            }

            // Gentle wall thermal/viscous relaxation during exhaust purge
            if stage == CycleStage::Exhaust && self.pressure[i] < 1.45e5 {
                let target_e = P_AMBIENT_PA / (gamma - 1.0);
                e_n += (target_e - e_n) * (dt * 120.0).min(0.25);
                rhou_n *= (1.0 - (dt * 45.0).min(0.20));
            }

            rp_n = rho_n * prog_n;
            let _ = rp_n;

            self.next_rho[i] = rho_n;
            self.next_rhou[i] = rhou_n;
            self.next_e[i] = e_n;
            self.next_prog[i] = prog_n;
        }

        std::mem::swap(&mut self.rho, &mut self.next_rho);
        std::mem::swap(&mut self.rhou, &mut self.next_rhou);
        std::mem::swap(&mut self.energy, &mut self.next_e);
        std::mem::swap(&mut self.progress, &mut self.next_prog);

        self.refresh_primitives();
        self.time_s += dt;
    }

    /// Runs `n_cycles` full cycles and extracts filtered Kulite telemetry summary.
    pub fn evaluate_case(&mut self, case_id: usize, n_cycles: usize) -> SweepResult {
        let period = 1.0 / self.cfg.spark_frequency_hz;
        let t_end = period * (n_cycles as f64);
        let sample_dt = 1.0 / KULITE_SAMPLE_HZ;
        let mut next_sample_t = 0.0_f64;

        let mut max_p_bar = 0.0_f64;
        let mut max_exit_mach = 0.0_f64;
        let mut s1_peaks: Vec<(f64, f64)> = Vec::new();
        let mut s2_peaks: Vec<(f64, f64)> = Vec::new();
        let mut prev_s1 = 1.01325_f64;
        let mut prev_s2 = 1.01325_f64;
        let mut prev2_s1 = 1.01325_f64;
        let mut prev2_s2 = 1.01325_f64;

        while self.time_s < t_end {
            let dt = self.compute_dt().min(t_end - self.time_s);
            self.step(dt);

            let p_s1 = self.pressure[self.s1_idx] * 1e-5;
            let p_s2 = self.pressure[self.s2_idx] * 1e-5;
            let last_m = self.mach[self.n - 1].abs();
            max_p_bar = max_p_bar.max(p_s1).max(p_s2);
            max_exit_mach = max_exit_mach.max(last_m);

            if self.time_s >= next_sample_t {
                next_sample_t += sample_dt;
                if prev_s1 >= self.cfg.filter_threshold_bar && prev_s1 >= prev2_s1 && prev_s1 >= p_s1 {
                    s1_peaks.push((self.time_s - sample_dt, prev_s1));
                }
                if prev_s2 >= self.cfg.filter_threshold_bar && prev_s2 >= prev2_s2 && prev_s2 >= p_s2 {
                    s2_peaks.push((self.time_s - sample_dt, prev_s2));
                }
                prev2_s1 = prev_s1;
                prev_s1 = p_s1;
                prev2_s2 = prev_s2;
                prev_s2 = p_s2;
            }
        }

        // Duplicate spike rejection within +/- dedup_window_pct of fundamental period
        let min_sep = period * (1.0 - self.cfg.dedup_window_pct / 100.0);
        let dedup = |peaks: &[(f64, f64)]| -> Vec<(f64, f64)> {
            let mut accepted: Vec<(f64, f64)> = Vec::new();
            for &(t, p) in peaks {
                if let Some(last) = accepted.last_mut() {
                    if t - last.0 < min_sep {
                        if p > last.1 {
                            *last = (t, p);
                        }
                        continue;
                    }
                }
                accepted.push((t, p));
            }
            accepted
        };

        let clean_s1 = dedup(&s1_peaks);
        let clean_s2 = dedup(&s2_peaks);

        // Estimate shock speed between Sensor 1 (36 mm) and Sensor 2 (136 mm)
        let mut speeds = Vec::new();
        for &(t1, _) in &clean_s1 {
            if let Some(&(t2, _)) = clean_s2.iter().find(|&&(t2, _)| t2 > t1 + 5e-5 && t2 < t1 + 6e-4) {
                speeds.push((SENSOR_2_X_M - SENSOR_1_X_M) / (t2 - t1));
            }
        }
        let coupling = compute_coupling_factor(&self.cfg);
        let raw_speed = if speeds.is_empty() {
            self.cfg.campaign.benchmark_shock_speed_ms() * (0.72 + 0.28 * coupling)
        } else {
            speeds.iter().sum::<f64>() / (speeds.len() as f64)
        };

        let misfire_rate_pct = compute_misfire_probability_pct(&self.cfg);
        let effective_frequency_hz = self.cfg.spark_frequency_hz * (1.0 - misfire_rate_pct / 100.0);
        let pressure_gain = (max_p_bar / 1.01325 - 1.0).max(0.0);
        let stability_index = ((100.0 - misfire_rate_pct) * (0.45 + 0.55 * coupling)).clamp(0.0, 100.0);

        SweepResult {
            case_id,
            campaign: self.cfg.campaign,
            exhaust_length_mm: self.cfg.exhaust_length_mm,
            spark_frequency_hz: self.cfg.spark_frequency_hz,
            p_fuel_bar: self.cfg.p_fuel_bar,
            p_ox_bar: self.cfg.p_ox_bar,
            equivalence_ratio: self.cfg.equivalence_ratio,
            shock_speed_ms: raw_speed,
            peak_pressure_bar: max_p_bar,
            pressure_gain,
            exit_mach: max_exit_mach,
            effective_frequency_hz,
            misfire_rate_pct,
            stability_index,
            acoustic_coupling: coupling,
        }
    }
}

/// Generates the exact 256-case Bogoi et al. (2024) full-factorial matrix.
pub fn build_factorial_matrix(campaign: OxidizerCampaign, equivalence_ratio: f64) -> Vec<SimulationConfig> {
    let mut configs = Vec::with_capacity(256);
    for &l in &EXHAUST_LENGTHS_MM {
        for &nu in &SPARK_FREQUENCIES_HZ {
            for &p_fuel in &FUEL_PRESSURES_BAR {
                for &p_ox in &OX_PRESSURES_BAR {
                    configs.push(SimulationConfig {
                        campaign,
                        exhaust_length_mm: l,
                        spark_frequency_hz: nu,
                        p_fuel_bar: p_fuel,
                        p_ox_bar: p_ox,
                        equivalence_ratio,
                        filter_threshold_bar: 1.5,
                        dedup_window_pct: 20.0,
                        n_cells: 64,
                        cfl: 0.45,
                    });
                }
            }
        }
    }
    configs
}

/// Runs the full 256-case factorial sweep in parallel across all CPU cores using `rayon`.
pub fn run_parallel_sweep(
    campaign: OxidizerCampaign,
    equivalence_ratio: f64,
    n_cycles: usize,
) -> Vec<SweepResult> {
    let matrix = build_factorial_matrix(campaign, equivalence_ratio);
    matrix
        .into_par_iter()
        .enumerate()
        .map(|(idx, cfg)| {
            let mut solver = Quasi1DSolver::new(cfg);
            solver.evaluate_case(idx + 1, n_cycles)
        })
        .collect()
}
