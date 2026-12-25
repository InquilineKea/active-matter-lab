// Conversions between the models' dimensionless units and SI. Each returns L (metres per model length) and T (seconds per model time).
const kB = 1.380649e-23;

// Sphere of diameter d swimming at speed v in a liquid of viscosity eta (default: water at 25 C). Model length = d, model time = d / v.
export function colloid(dUm, vUm, Tk = 298.15, eta = 0.89e-3) {
  const d = dUm * 1e-6, v = vUm * 1e-6, Dr = (kB * Tk) / (Math.PI * eta * d ** 3), Dt = (kB * Tk) / (3 * Math.PI * eta * d);
  return { Dr, Dt, Pe: v / (d * Dr), DtModel: Dt / (d * v), L: d, T: d / v };
}
// Cahn-Hilliard, d c/dt = M lap(f'(c) - kappa lap c): the interface width xi = sqrt(kappa / |f''|) is sqrt(kappa) model lengths,
// so model length = xi / sqrt(kappa); model time = (model length)^2 / D with D = M |f''|
// the magnitude of the (negative) interdiffusion coefficient at the centre of the miscibility gap.
export function alloy(xiNm, D, p) {
  const L = (xiNm * 1e-9) / Math.sqrt(p.kappa), T = (L * L) / D, a = 1 - 3 * p.m1 * p.m1;
  return { L, T, wavelength: a > 0 ? 2 * Math.PI * Math.sqrt((2 * p.kappa) / a) * L : null, efold: a > 0 ? ((4 * p.kappa) / (a * a)) * T : null };
}
// Active nematic: the active length sqrt(K/|alpha|) and the rms flow speed are the two quantities an experiment measures directly.
export function nematicUnits(laUm, vUm, p, urms) {
  const a = Math.abs(p.alpha); if (!(a > 0)) return { L: null, T: null };
  const L = (laUm * 1e-6) / Math.sqrt(p.K / a);
  return { L, T: urms > 0 ? (urms * L) / (vUm * 1e-6) : null };
}
// Phase oscillators of natural period P coupled at rate eps * (2 pi / P): model time = 1 / coupling rate.
export function oscillator(period, eps) { return { L: null, T: period / (2 * Math.PI * eps) }; }

const pick = (x, table) => { for (const [f, u] of table) if (Math.abs(x) >= f) return `${Number((x / f).toPrecision(3))} ${u}`; const [f, u] = table[table.length - 1]; return `${(x / f).toPrecision(2)} ${u}`; };
export const fmtLength = (m) => pick(m, [[1, 'm'], [1e-3, 'mm'], [1e-6, 'µm'], [1e-9, 'nm']]);
export const fmtTime = (s) => pick(s, [[3.15576e7, 'years'], [86400, 'days'], [3600, 'h'], [60, 'min'], [1, 's'], [1e-3, 'ms'], [1e-6, 'µs']]);
