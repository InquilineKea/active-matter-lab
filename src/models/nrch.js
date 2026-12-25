// Non-reciprocal Cahn-Hilliard (Saha, Agudo-Canalejo & Golestanian 2020; You, Baskaran & Marchetti 2020):
//   d phi_i/dt = lap mu_i,  mu_1 = -phi_1 + phi_1^3 - kappa lap phi_1 + (chi + alpha) phi_2
//                           mu_2 = -phi_2 + phi_2^3 - kappa lap phi_2 + (chi - alpha) phi_1
import { FieldModel } from '../fft.js';
import { RNG } from '../rng.js';

export class NRCH extends FieldModel {
  static id = 'nrch';
  static title = 'Non-reciprocal Cahn–Hilliard';
  static params = {
    n: { label: 'grid', value: 128, options: [64, 128, 256], reinit: true },
    m1: { label: 'mean φ₁', min: -0.8, max: 0.8, step: 0.01, value: 0, reinit: true },
    m2: { label: 'mean φ₂', min: -0.8, max: 0.8, step: 0.01, value: 0, reinit: true },
    chi: { label: 'reciprocal coupling χ', min: -1, max: 1, step: 0.01, value: 0.1 },
    alpha: { label: 'non-reciprocal coupling α', min: 0, max: 2, step: 0.01, value: 0.6 },
    kappa: { label: 'interface stiffness κ', min: 0.25, max: 4, step: 0.05, value: 1 },
    dt: { label: 'time step', min: 0.005, max: 0.05, step: 0.005, value: 0.02 },
  };
  static presets = {
    'Travelling waves (α > χ)': { chi: 0.1, alpha: 0.6, m1: 0, m2: 0 },
    'Static demixing (α = 0)': { chi: 0.3, alpha: 0, m1: 0, m2: 0 },
    'Near exceptional point': { chi: 0.4, alpha: 0.42, m1: 0, m2: 0 },
    'Off-critical droplets chasing': { chi: 0, alpha: 0.4, m1: -0.35, m2: 0.2 },
    'Binary alloy: spinodal decomposition (50:50)': { chi: 0, alpha: 0, m1: 0, m2: 0, dt: 0.05 },
    'Binary alloy: precipitates (30:70, Ostwald ripening)': { chi: 0, alpha: 0, m1: -0.4, m2: 0, dt: 0.05 },
  };
  static views = { phi1: 'φ₁', phi2: 'φ₂' };
  static charts = [
    { title: 'Order parameters', keys: { var1: ['⟨δφ₁²⟩', '#58a6ff'], var2: ['⟨δφ₂²⟩', '#ffb000'] } },
    { title: 'Rotation rate in the (φ₁, φ₂) plane', keys: { omega: ['Ω', '#3ddc84'] } },
    { title: 'Free energy per site (must fall when α = 0)', keys: { F: ['F', '#d2a8ff'] } },
  ];
  constructor(p, seed = 1, empty = false) {
    super();
    this.p = p; this.initGrid(p.n, 1, 2); this.setE();
    if (empty) return;
    const rng = new RNG(seed), g = this.grid, f = [new Float64Array(g.size), new Float64Array(g.size)];
    for (let q = 0; q < g.size; q++) { f[0][q] = 0.02 * rng.normal(); f[1][q] = 0.02 * rng.normal(); }
    this.setReal(f);
    this.u[0][0] = p.m1 * g.size; this.u[1][0] = 0; this.u[2][0] = p.m2 * g.size; this.u[3][0] = 0;
  }
  set(p) { Object.assign(this.p, p); this.setE(); }
  linear(c, q) { const k2 = this.grid.k2[q]; return k2 - this.p.kappa * k2 * k2; }
  nonlinear(u, out) {
    const g = this.grid, m = g.size, [a, b] = this.real, { chi, alpha } = this.p;
    g.inv2(u[0], u[1], u[2], u[3], a, b);
    for (let q = 0; q < m; q++) { a[q] = a[q] * a[q] * a[q]; b[q] = b[q] * b[q] * b[q]; }
    g.fwd2(a, b, out[0], out[1], out[2], out[3]);
    const c12 = chi + alpha, c21 = chi - alpha;
    for (let q = 0; q < m; q++) {
      if (!g.mask[q]) { out[0][q] = out[1][q] = out[2][q] = out[3][q] = 0; continue; }
      const k2 = g.k2[q];
      out[0][q] = -k2 * (out[0][q] + c12 * u[2][q]); out[1][q] = -k2 * (out[1][q] + c12 * u[3][q]);
      out[2][q] = -k2 * (out[2][q] + c21 * u[0][q]); out[3][q] = -k2 * (out[3][q] + c21 * u[1][q]);
    }
  }
  perturb(eps, rng) { super.perturb(eps, rng, true); }
  conserved() { const m = this.grid.size; return { 'mass φ₁': this.u[0][0] / m, 'mass φ₂': this.u[2][0] / m }; }
  stats() {
    const g = this.grid, m = g.size, u = this.u, nn = m * m, d = this.nb;
    this.nonlinear(u, d);
    let v1 = 0, v2 = 0, cur = 0, ks = 0, ps = 0;
    for (let q = 1; q < m; q++) {
      const l = this.linear(0, q);
      const d1r = l * u[0][q] + d[0][q], d1i = l * u[1][q] + d[1][q], d2r = l * u[2][q] + d[2][q], d2i = l * u[3][q] + d[3][q];
      const p1 = u[0][q] * u[0][q] + u[1][q] * u[1][q], p2 = u[2][q] * u[2][q] + u[3][q] * u[3][q];
      v1 += p1; v2 += p2;
      cur += u[0][q] * d2r + u[1][q] * d2i - u[2][q] * d1r - u[3][q] * d1i;
      ks += Math.sqrt(g.k2[q]) * p1; ps += p1;
    }
    // F = sum_i [-phi_i^2/2 + phi_i^4/4 + kappa |grad phi_i|^2 / 2] + chi phi_1 phi_2; a Lyapunov functional only for alpha = 0
    const [a, b] = this.real, { chi, kappa } = this.p; let F = 0, gr = 0;
    g.inv2(u[0], u[1], u[2], u[3], a, b);
    for (let q = 0; q < m; q++) { const x = a[q] * a[q], y = b[q] * b[q]; F += -0.5 * (x + y) + 0.25 * (x * x + y * y) + chi * a[q] * b[q]; }
    for (let q = 1; q < m; q++) gr += g.k2[q] * (u[0][q] * u[0][q] + u[1][q] * u[1][q] + u[2][q] * u[2][q] + u[3][q] * u[3][q]);
    return { F: F / m + (0.5 * kappa * gr) / nn, var1: v1 / nn, var2: v2 / nn, omega: v1 + v2 > 0 ? cur / (v1 + v2) : 0, len: ks > 0 ? (2 * Math.PI * ps) / ks : 0 };
  }
  frame() { return { kind: 'field', n: this.grid.n, fields: { phi1: this.getReal(0), phi2: this.getReal(1) }, maps: { phi1: 'diverging', phi2: 'diverging' }, range: { phi1: [-1.1, 1.1], phi2: [-1.1, 1.1] } }; }
}
