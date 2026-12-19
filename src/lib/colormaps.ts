// Scientific Turbo & Plasma colormap LUTs (256 entries, RGB) for fast Canvas rendering.

export type ColormapName = 'turbo' | 'plasma' | 'viridis';

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

// Mikhailov's Google Turbo polynomial approximation (fast, perceptually rich)
function sampleTurbo(t: number): [number, number, number] {
  const x = clamp01(t);
  const r = 0.13572138 + x * (4.6153926 + x * (-42.66032258 + x * (132.13108234 + x * (-152.94239396 + x * 59.28637943))));
  const g = 0.09140261 + x * (2.19418839 + x * (4.84296658 + x * (-14.18503333 + x * (4.27729857 + x * 2.82956604))));
  const b = 0.1066733 + x * (12.64194608 + x * (-60.58204836 + x * (110.36276771 + x * (-89.90310912 + x * 27.34824973))));
  return [
    Math.round(clamp01(r) * 255),
    Math.round(clamp01(g) * 255),
    Math.round(clamp01(b) * 255),
  ];
}

// Matplotlib Plasma approximation
function samplePlasma(t: number): [number, number, number] {
  const x = clamp01(t);
  const stops: Array<[number, number, number, number]> = [
    [0.0, 13, 8, 135],
    [0.2, 84, 2, 163],
    [0.4, 156, 23, 158],
    [0.6, 212, 72, 114],
    [0.8, 248, 149, 64],
    [1.0, 240, 249, 33],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (x >= a[0] && x <= b[0]) {
      const f = (x - a[0]) / (b[0] - a[0]);
      return [
        Math.round(a[1] + (b[1] - a[1]) * f),
        Math.round(a[2] + (b[2] - a[2]) * f),
        Math.round(a[3] + (b[3] - a[3]) * f),
      ];
    }
  }
  return [240, 249, 33];
}

// Viridis-like cyan-emerald-gold scale for Mach number
function sampleMach(t: number): [number, number, number] {
  const x = clamp01(t);
  const stops: Array<[number, number, number, number]> = [
    [0.0, 16, 24, 52],
    [0.25, 29, 78, 137],
    [0.5, 16, 160, 168],
    [0.75, 52, 211, 153],
    [0.9, 250, 204, 21],
    [1.0, 249, 115, 22],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (x >= a[0] && x <= b[0]) {
      const f = (x - a[0]) / (b[0] - a[0]);
      return [
        Math.round(a[1] + (b[1] - a[1]) * f),
        Math.round(a[2] + (b[2] - a[2]) * f),
        Math.round(a[3] + (b[3] - a[3]) * f),
      ];
    }
  }
  return [249, 115, 22];
}

function buildLut(fn: (t: number) => [number, number, number]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const [r, g, b] = fn(i / 255);
    lut[i * 3] = r;
    lut[i * 3 + 1] = g;
    lut[i * 3 + 2] = b;
  }
  return lut;
}

export const TURBO_LUT = buildLut(sampleTurbo);
export const PLASMA_LUT = buildLut(samplePlasma);
export const MACH_LUT = buildLut(sampleMach);

export function getColormapLut(name: ColormapName): Uint8ClampedArray {
  if (name === 'plasma') return PLASMA_LUT;
  if (name === 'viridis') return MACH_LUT;
  return TURBO_LUT;
}

export function getRgbString(lut: Uint8ClampedArray, t: number): string {
  const idx = Math.max(0, Math.min(255, Math.round(clamp01(t) * 255))) * 3;
  return `rgb(${lut[idx]},${lut[idx + 1]},${lut[idx + 2]})`;
}

export function getCssGradient(name: ColormapName): string {
  const lut = getColormapLut(name);
  const stops: string[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    stops.push(`${getRgbString(lut, t)} ${(t * 100).toFixed(0)}%`);
  }
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
