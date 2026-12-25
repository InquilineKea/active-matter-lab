// Verification suite: conservation laws and analytic dispersion relations. Runs in node (npm test) and in the app's worker.
import { Grid } from './fft.js';
import { RNG } from './rng.js';
import { ABP } from './models/abp.js';
import { NRCH } from './models/nrch.js';
import { Nematic } from './models/nematic.js';
import { Kuramoto } from './models/kuramoto.js';
import { defaults } from './models/index.js';
import { Lyapunov } from './lyapunov.js';
import { colloid, alloy, nematicUnits, oscillator } from './units.js';
import { nrchJ, nematicJ, eig2, sigmaMin, kuramotoRates } from './linear.js';

const rel = (got, want) => Math.abs(got - want) / Math.max(Math.abs(want), 1e-300);
const check = (group, name, got, want, tol, kind = 'rel') => ({ group, name, got, want, tol, kind, err: kind === 'rel' ? rel(got, want) : Math.abs(got - want), pass: (kind === 'rel' ? rel(got, want) : Math.abs(got - want)) <= tol });

// complex eigenvector (b, lambda - a) of a real 2x2 for eigenvalue index 0
function eigvec(J) { const e = eig2(J), [a, b] = J; return Math.abs(b) > 1e-14 ? { e, v: [[b, 0], [e.re[0] - a, e.im[0]]] } : { e, v: e.re[0] === a ? [[1, 0], [0, 0]] : [[0, 0], [1, 0]] }; }

// seed one Fourier mode of a two-field model with the eigenvector and measure its complex growth rate
function modeGrowth(model, base, i, j, J, T) {
  const g = model.grid, m = g.size, q = j * g.n + i, qn = g.neg[q], { e, v } = eigvec(J), eps = 1e-7 * m, u = model.u;
  for (const a of u) a.fill(0);
  u[0][0] = base[0] * m; u[2][0] = base[1] * m;
  u[0][q] = eps * v[0][0]; u[1][q] = eps * v[0][1]; u[2][q] = eps * v[1][0]; u[3][q] = eps * v[1][1];
  u[0][qn] = u[0][q]; u[1][qn] = -u[1][q]; u[2][qn] = u[2][q]; u[3][qn] = -u[3][q];
  const c = Math.hypot(v[0][0], v[0][1]) >= Math.hypot(v[1][0], v[1][1]) ? 0 : 2, r0 = u[c][q], i0 = u[c + 1][q];
  model.step(Math.round(T / model.p.dt));
  const r1 = u[c][q], i1 = u[c + 1][q], t = model.t;
  return { re: Math.log(Math.hypot(r1, i1) / Math.hypot(r0, i0)) / t, im: Math.atan2(i1 * r0 - r1 * i0, r1 * r0 + i1 * i0) / t, want: e };
}

export const CHECKS = [
  ['FFT', () => {
    const g = new Grid(32), rng = new RNG(3), a = Float64Array.from({ length: g.size }, () => rng.normal()), b = Float64Array.from({ length: g.size }, () => rng.normal());
    const A = [0, 0, 0, 0].map(() => new Float64Array(g.size)), a2 = new Float64Array(g.size), b2 = new Float64Array(g.size);
    g.fwd2(a, b, ...A); g.inv2(...A, a2, b2);
    let err = 0, e1 = 0, e2 = 0;
    for (let q = 0; q < g.size; q++) { err = Math.max(err, Math.abs(a2[q] - a[q]), Math.abs(b2[q] - b[q])); e1 += a[q] * a[q]; e2 += (A[0][q] ** 2 + A[1][q] ** 2) / g.size; }
    return [check('FFT', 'paired transform round trip (max error)', err, 0, 1e-12, 'abs'), check('FFT', 'Parseval identity', e2, e1, 1e-12)];
  }],
  ['MIPS', () => {
    const out = [];
    let m = new ABP({ ...defaults(ABP), N: 800, phi: 0.7, v0: 0, Dt: 0, k: 40 }, 5), c0 = m.centre(); m.step(400); let c1 = m.centre();
    out.push(check('MIPS', 'centre of mass with pair forces only (drift)', Math.hypot(c1[0] - c0[0], c1[1] - c0[1]), 0, 1e-10, 'abs'));
    { // materials diagnostics: a triangular-lattice patch has psi6 = 1 in its interior; uniform random points have g(r) = 1
      const nx = 12, ny = 12, t = new ABP({ ...defaults(ABP), N: nx * ny, phi: 0.1 }, 1);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { t.x[j * nx + i] = 5 + i + 0.5 * (j % 2); t.y[j * nx + i] = 5 + j * Math.sqrt(3) / 2; }
      const [hr, hi] = t.hexatic(), q = 6 * nx + 6;
      out.push(check('MIPS', 'hexatic order ψ₆ inside a triangular crystal', Math.hypot(hr[q], hi[q]), 1, 1e-12));
      const g = new ABP({ ...defaults(ABP), N: 4000, phi: 0.3 }, 3).gr().g;
      out.push(check('MIPS', 'radial distribution g(r) of uniform random points (mean over r < 4)', g.reduce((x, y) => x + y) / g.length, 1, 0.02));
    }
    out.push(check('MIPS', 'overlaps relax: mean speed falls under repulsion', m.speed < 1 ? 1 : 0, 1, 0));
    const p = { ...defaults(ABP), N: 6000, phi: 0.5, v0: 1, Pe: 1, Dt: 0.1, k: 0, dt: 0.005 };
    m = new ABP(p, 9); const x0 = m.x.slice(), y0 = m.y.slice(); m.step(1000);
    let msd = 0; for (let i = 0; i < m.N; i++) msd += (m.x[i] - x0[i]) ** 2 + (m.y[i] - y0[i]) ** 2;
    const tau = p.Pe / p.v0, t = m.t;
    out.push(check('MIPS', 'free-particle mean squared displacement at t = 5', msd / m.N, 4 * p.Dt * t + 2 * p.v0 ** 2 * tau ** 2 * (t / tau - 1 + Math.exp(-t / tau)), 0.05));
    out.push(check('MIPS', 'particle number', m.frame().pos.length / 2, 6000, 0));
    return out;
  }],
  ['NRCH', () => {
    const out = [], base = { ...defaults(NRCH), n: 64 };
    let m = new NRCH({ ...base, m1: -0.2, m2: 0.1, chi: 0.1, alpha: 0.6 }, 4), c0 = m.conserved(); m.step(1500); let c1 = m.conserved();
    out.push(check('NRCH', 'mass of φ₁ after 1500 steps (drift)', c1['mass φ₁'] - c0['mass φ₁'], 0, 1e-12, 'abs'));
    out.push(check('NRCH', 'mass of φ₂ after 1500 steps (drift)', c1['mass φ₂'] - c0['mass φ₂'], 0, 1e-12, 'abs'));
    out.push(check('NRCH', 'pattern forms (variance of φ₁ > 0.1)', m.stats().var1 > 0.1 ? 1 : 0, 1, 0));
    { // passive limit = Cahn-Hilliard alloy model: free energy never rises, early structure-factor peak near Cahn's fastest mode
      m = new NRCH({ ...base, chi: 0, alpha: 0, dt: 0.05 }, 2); let Fp = Infinity, up = 0, pk = 0;
      for (let i = 0; i < 100; i++) { m.step(50); const F = m.stats().F; if (F > Fp + 1e-12) up++; Fp = F; if (i === 3) { const sp = m.spectrum(0); let b = 1; for (let q = 1; q < sp.length; q++) if (sp[q] > sp[b]) b = q; pk = (b * 2 * Math.PI) / 64; } }
      out.push(check('NRCH', 'binary alloy (α = 0): free-energy increases in 100 samples to t = 250', up, 0, 0, 'abs'));
      out.push(check('NRCH', 'binary alloy: structure-factor peak at t = 10 against Cahn fastest mode 1/√(2κ)', pk, Math.SQRT1_2, 0.15, 'abs'));
    }
    for (const [label, pp, i, j] of [['reciprocal, real', { chi: 0.3, alpha: 0, m1: 0, m2: 0 }, 5, 3], ['non-reciprocal, oscillatory', { chi: 0.1, alpha: 0.7, m1: 0.1, m2: -0.2 }, 6, 0], ['stable off-critical', { chi: 0.2, alpha: 0.5, m1: 0.7, m2: 0.7 }, 4, 4]]) {
      const p = { ...base, ...pp, dt: 0.005 }; m = new NRCH(p, 1, true);
      const k2 = m.grid.k2[j * 64 + i], r = modeGrowth(m, [p.m1, p.m2], i, j, nrchJ(p, k2), 2);
      out.push(check('NRCH', `dispersion (${label}): growth rate at k = ${Math.sqrt(k2).toFixed(3)}`, r.re, r.want.re[0], 2e-3));
      if (r.want.im[0] !== 0) out.push(check('NRCH', `dispersion (${label}): frequency`, r.im, r.want.im[0], 2e-3));
    }
    return out;
  }],
  ['Active nematic', () => {
    const out = [], base = { ...defaults(Nematic), n: 64 }, q0 = Math.sqrt(1 / Nematic.cc);
    for (const [label, pp, i, j] of [['extensile bend, k ∥ director', { alpha: 1.5 }, 4, 0], ['contractile splay, k ⟂ director', { alpha: -1.5, lam: 0.3 }, 0, 4], ['oblique k', { alpha: 1.5 }, 3, 2], ['friction-screened, stable', { alpha: 0.5, mu: 1 }, 5, 0]]) {
      const p = { ...base, ...pp, dt: 0.005 }, m = new Nematic(p, 1, true), g = m.grid, q = j * 64 + i;
      const r = modeGrowth(m, [q0, 0], i, j, nematicJ(p, g.kx[q], g.ky[q]), 1);
      out.push(check('Active nematic', `dispersion (${label}): growth rate`, r.re, r.want.re[0], 2e-3));
      if (r.want.im[0] !== 0) out.push(check('Active nematic', `dispersion (${label}): frequency`, r.im, r.want.im[0], 2e-3));
    }
    const p = { ...base, alpha: 1.5 }, k = 4 * 2 * Math.PI / 64;
    out.push(check('Active nematic', 'bend rate equals closed form α(q₀+λ/2)k²/(μ+ηk²) − ΓKk²', eig2(nematicJ(p, k, 0)).re[0], (p.alpha * (q0 + p.lam / 2) * k * k) / (p.mu + p.eta * k * k) - p.Gam * p.K * k * k, 1e-12));
    let m = new Nematic({ ...base, alpha: 2 }, 7); m.step(3000); const s = m.stats();
    out.push(check('Active nematic', `net topological charge on the torus (with ${s.plus + s.minus} defects present)`, (s.plus - s.minus) / 2, 0, 0, 'abs'));
    out.push(check('Active nematic', 'defects are present in the turbulent state', s.plus > 0 ? 1 : 0, 1, 0));
    m = new Nematic({ ...base, alpha: 0, init: 'random' }, 7); let F = m.stats().F, mono = 1;
    for (let i = 0; i < 40; i++) { m.step(25); const f = m.stats().F; if (f > F + 1e-13) mono = 0; F = f; }
    out.push(check('Active nematic', 'free energy never increases without activity', mono, 1, 0));
    return out;
  }],
  ['Kuramoto', () => {
    const out = [], base = { ...defaults(Kuramoto), N: 128 };
    let m = new Kuramoto({ ...base, beta: Math.PI / 2, init: 'random' }, 3), c0 = Object.values(m.conserved())[0]; m.step(2000);
    out.push(check('Kuramoto', 'mean phase with symmetric coupling, β = π/2 (drift)', Object.values(m.conserved())[0] - c0, 0, 1e-10, 'abs'));
    for (const md of [1, 3]) {
      const p = { ...base, A: 0.8, beta: 0.9, dt: 0.01 }; m = new Kuramoto(p, 1, true);
      for (let i = 0; i < m.N; i++) m.th[i] = 1e-6 * Math.cos(md * m.x[i]);
      const amp = () => { let s = 0; for (let i = 0; i < m.N; i++) s += m.th[i] * Math.cos(md * m.x[i]); return (2 * s) / m.N; };
      const a0 = amp(); m.step(300);
      out.push(check('Kuramoto', `decay rate of mode m = ${md} about synchrony`, Math.log(amp() / a0) / m.t, kuramotoRates(p)[md], 1e-4));
    }
    m = new Kuramoto({ ...base, beta: 1.2, init: 'near sync' }, 2); m.step(4000);
    const ly = new Lyapunov(m); for (let i = 0; i < 400; i++) { m.step(20); ly.advance(m, 20); if (i === 199) ly.reset(); }
    out.push(check('Kuramoto', 'largest Lyapunov exponent of the synchronous state (neutral phase shift)', ly.value, 0, 2e-3, 'abs'));
    m = new Kuramoto({ ...base, N: 256 }, 2); m.step(8000); const s = m.stats();
    out.push(check('Kuramoto', 'chimera: coherent fraction strictly between 0.2 and 0.9 at t = 200', s.coh > 0.2 && s.coh < 0.9 ? 1 : 0, 1, 0));
    return out;
  }],
  ['Pseudospectrum', () => {
    const J = nrchJ({ m1: 0, m2: 0, chi: 0.3, alpha: 0, kappa: 1 }, 0.5), e = eig2(J), z = [0.4, 0.3];
    const dist = Math.min(Math.hypot(z[0] - e.re[0], z[1]), Math.hypot(z[0] - e.re[1], z[1]));
    const Jn = nrchJ({ m1: 0, m2: 0, chi: 0.1, alpha: 0.9, kappa: 1 }, 0.5), en = eig2(Jn);
    const dn = Math.min(Math.hypot(z[0] - en.re[0], z[1] - en.im[0]), Math.hypot(z[0] - en.re[1], z[1] - en.im[1]));
    return [check('Pseudospectrum', 'normal (reciprocal) Jacobian: σ_min(z − J) equals distance to the spectrum', sigmaMin(J, ...z), dist, 1e-12),
      check('Pseudospectrum', 'non-normal Jacobian: σ_min(z − J) is below the distance to the spectrum', sigmaMin(Jn, ...z) < dn ? 1 : 0, 1, 0)];
  }],
  ['Physical units', () => {
    const c = colloid(1, 10), p = { m1: 0.3, kappa: 1.5 }, D = 2.5e-22, u = alloy(0.5, D, p), k = (2 * Math.PI) / u.wavelength;
    // dimensional Cahn growth rate R(k) = D k^2 (1 - 3 c0^2 - kappa xi^2 k^2), against the model Jacobian converted with the same scales
    const model = nrchJ({ ...p, m2: 0, chi: 0, alpha: 0 }, (k * u.L) ** 2)[0] / u.T, cahn = D * k * k * (1 - 3 * p.m1 ** 2 - p.kappa * (u.L * k) ** 2);
    const n = nematicUnits(50, 5, { K: 2, alpha: -0.5 }, 0.3);
    return [check('Physical units', 'Stokes–Einstein D_t of a 1 µm sphere in water at 25 °C (µm²/s)', c.Dt * 1e12, 0.4907, 1e-3),
      check('Physical units', 'Péclet number equals v d / (3 D_t) for a sphere (D_r = 3 D_t / d²)', c.Pe, (10e-6 * 1e-6) / (3 * c.Dt), 1e-12),
      check('Physical units', 'alloy: model growth rate in s⁻¹ equals dimensional Cahn rate at the fastest wavelength', model, cahn, 1e-12),
      check('Physical units', 'alloy: spinodal wavelength 2π ξ √(2/(1 − 3c₀²)) is independent of the model κ (nm)', u.wavelength * 1e9, 2 * Math.PI * 0.5 * Math.sqrt(2 / (1 - 3 * p.m1 ** 2)), 1e-12),
      check('Physical units', 'alloy: e-folding time equals 1 / (fastest Cahn rate)', u.efold, 1 / cahn, 1e-12),
      check('Physical units', 'nematic: model active length maps onto the measured 50 µm', Math.sqrt(2 / 0.5) * n.L * 1e6, 50, 1e-12),
      check('Physical units', 'oscillators: one model time is 1/(2πε) periods', oscillator(2, 0.05).T / 2, 1 / (2 * Math.PI * 0.05), 1e-12)];
  }],
];
export function runAll(onGroup) { const all = []; for (const [name, fn] of CHECKS) { const r = fn(); all.push(...r); if (onGroup) onGroup(name, r); } return all; }
