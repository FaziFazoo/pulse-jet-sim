use pulselab_solver::{run_parallel_sweep, OxidizerCampaign, Quasi1DSolver, SimulationConfig};
use std::time::Instant;

fn main() {
    let cfg = SimulationConfig {
        campaign: OxidizerCampaign::H2Air,
        exhaust_length_mm: 500.0,
        spark_frequency_hz: 100.0,
        p_fuel_bar: 10.0,
        p_ox_bar: 6.0,
        equivalence_ratio: 1.0,
        ..SimulationConfig::default()
    };

    let t0 = Instant::now();
    let mut single = Quasi1DSolver::new(cfg.clone());
    let single_res = single.evaluate_case(1, 4);
    println!(
        "Single case ({:?}, L={} mm, nu={} Hz): shock={:.1} m/s, P_peak={:.2} bar, M_exit={:.2}, misfire={:.1}% [{:.2} ms]",
        single_res.campaign,
        single_res.exhaust_length_mm,
        single_res.spark_frequency_hz,
        single_res.shock_speed_ms,
        single_res.peak_pressure_bar,
        single_res.exit_mach,
        single_res.misfire_rate_pct,
        t0.elapsed().as_secs_f64() * 1e3
    );

    let t1 = Instant::now();
    let sweep = run_parallel_sweep(cfg.campaign, cfg.equivalence_ratio, 3);
    let best = sweep
        .iter()
        .max_by(|a, b| a.pressure_gain.partial_cmp(&b.pressure_gain).unwrap())
        .unwrap();
    println!(
        "Completed {}-case rayon sweep in {:.2} ms | Best: Case #{} (L={} mm, nu={} Hz, Pf={} bar, Pox={} bar, PG={:.2})",
        sweep.len(),
        t1.elapsed().as_secs_f64() * 1e3,
        best.case_id,
        best.exhaust_length_mm,
        best.spark_frequency_hz,
        best.p_fuel_bar,
        best.p_ox_bar,
        best.pressure_gain
    );
}
