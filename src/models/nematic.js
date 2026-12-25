// Minimal 2D active nematic. Q = [[q1, q2], [q2, -q1]], scalar order S = 2|q|.
//   dq/dt + u.grad q = (co-rotation with vorticity w) + lam E + Gam [ (r - c|q|^2) q + K lap q ]
//   co-rotation: dq1 = -w q2, dq2 = +w q1;  E = strain rate (E_xx, E_xy)
//   flow, overdamped and incompressible: (mu - eta lap) u = -grad p + div(-alpha Q); alpha > 0 extensile
import { FieldModel } from '../fft.js';
import { RNG } from '../rng.js';

export class Nematic extends FieldModel {
  static id = 'nematic';
  static title = 'Active nematic';
  static params = {
    n: { label: 'grid', value: 128, options: [64, 128, 256], reinit: true },
    alpha: { label: 'activity α (>0 extensile)', min: -3, max: 3, step: 0.05, value: 1.5 },
    eta: { label: 'viscosity η', min: 0.2, max: 5, step: 0.1, value: 1 },
    mu: { label: 'substrate friction μ', min: 0, max: 1, step: 0.01, value: 0.02 },
    lam: { label: 'flow alignment λ', min: 0, max: 1.5, step: 0.05, value: 0.7 },
    K: { label: 'elastic constant K', min: 0.25, max: 4, step: 0.05, value: 1 },
    r: { label: 'ordering strength r', min: 0.1, max: 2, step: 0.05, value: 0.5 },
    Gam: { label: 'rotational mobility Γ', min: 0.2, max: 2, step: 0.05, value: 1 },
    dt: { label: 'time step', min: 0.005, max: 0.1, step: 0.005, value: 0.04 },
    init: { label: 'start', value: 'aligned', options: ['aligned', 'random'], reinit: true },
  };
  static presets = {
    'Extensile: bend instability → turbulence': { alpha: 1.5, mu: 0.02, init: 'aligned' },
    'Contractile: splay instability': { alpha: -1.5, lam: 0.3, mu: 0.02, init: 'aligned' },
    'Passive coarsening (α = 0)': { alpha: 0, init: 'random' },
    'Friction-screened (stable below threshold)': { alpha: 0.5, mu: 1, init: 'aligned' },
  };
  static views = { angle: 'director angle × order', pol: 'crossed polarisers (schlieren texture)', S: 'order S', vort: 'vorticity' };
  static charts = [
    { title: 'Mean order S and rms flow speed', keys: { S: ['⟨S⟩', '#58a6ff'], urms: ['u rms', '#ffb000'] } },
    { title: 'Defects (+½ and −½)', keys: { plus: ['+½', '#ff5c5c'], minus: ['−½', '#3ddc84'] } },
    { title: 'Defect spacing in units of the active length √(K/|α|)', keys: { spacing: ['spacing / √(K/|α|)', '#ff5c5c'] } },
    { title: 'Free energy per site', keys: { F: ['F', '#d2a8ff'] } },
  ];
  static cc = 4; // quartic coefficient c = cc * r, so the ordered state has |q| = 1/2 (S = 1)
  constructor(p, seed = 1, empty = false) {
    super();
    this.p = p; this.initGrid(p.n, 1, 2); this.setE();
    if (empty) return;
    const rng = new RNG(seed), g = this.grid, f = [new Float64Array(g.size), new Float64Array(g.size)];
    for (let q = 0; q < g.size; q++) {
      if (p.init === 'random') { f[0][q] = 0.05 * rng.normal(); f[1][q] = 0.05 * rng.normal(); }
      else { f[0][q] = 0.5 + 0.005 * rng.normal(); f[1][q] = 0.005 * rng.normal(); }
    }
    this.setReal(f);
  }
  set(p) { Object.assign(this.p, p); this.setE(); }
  linear(c, q) { return this.p.Gam * (this.p.r - this.p.K * this.grid.k2[q]); }
  // stream function spectrum into real[2], real[3]
  stream(u) {
    const g = this.grid, m = g.size, { alpha, mu, eta } = this.p, pr = this.real[2], pi = this.real[3];
    pr[0] = pi[0] = 0;
    for (let q = 1; q < m; q++) {
      const kx = g.kx[q], ky = g.ky[q], k2 = g.k2[q], c2 = kx * kx - ky * ky, s2 = 2 * kx * ky, f = alpha / ((mu + eta * k2) * k2);
      pr[q] = f * (c2 * u[2][q] - s2 * u[0][q]); pi[q] = f * (c2 * u[3][q] - s2 * u[1][q]);
    }
    return [pr, pi];
  }
  nonlinear(u, out) {
    const g = this.grid, m = g.size, R = this.real, { lam, Gam, r } = this.p, c = Nematic.cc * r;
    const [pr, pi] = this.stream(u);
    const q1 = R[0], q2 = R[1], ar = R[4], ai = R[5], br = R[6], bi = R[7], ux = R[8], uy = R[9], w = R[10], t = R[11];
    const n1 = out[0], n2 = out[2]; // used as real work arrays until the final transform
    g.inv2(u[0], u[1], u[2], u[3], q1, q2);
    for (let q = 0; q < m; q++) { ar[q] = -g.ky[q] * pi[q]; ai[q] = g.ky[q] * pr[q]; br[q] = g.kx[q] * pi[q]; bi[q] = -g.kx[q] * pr[q]; }
    g.inv2(ar, ai, br, bi, ux, uy);
    // (vorticity, d/dx q1)
    for (let q = 0; q < m; q++) { ar[q] = g.k2[q] * pr[q]; ai[q] = g.k2[q] * pi[q]; br[q] = -g.kx[q] * u[1][q]; bi[q] = g.kx[q] * u[0][q]; }
    g.inv2(ar, ai, br, bi, w, t);
    for (let q = 0; q < m; q++) { n1[q] = -ux[q] * t[q] - w[q] * q2[q]; n2[q] = w[q] * q1[q]; }
    // (d/dy q1, d/dx q2)
    for (let q = 0; q < m; q++) { ar[q] = -g.ky[q] * u[1][q]; ai[q] = g.ky[q] * u[0][q]; br[q] = -g.kx[q] * u[3][q]; bi[q] = g.kx[q] * u[2][q]; }
    g.inv2(ar, ai, br, bi, w, t);
    for (let q = 0; q < m; q++) { n1[q] -= uy[q] * w[q]; n2[q] -= ux[q] * t[q]; }
    // (d/dy q2, E_xx)
    for (let q = 0; q < m; q++) { const s = g.kx[q] * g.ky[q]; ar[q] = -g.ky[q] * u[3][q]; ai[q] = g.ky[q] * u[2][q]; br[q] = -s * pr[q]; bi[q] = -s * pi[q]; }
    g.inv2(ar, ai, br, bi, w, t);
    for (let q = 0; q < m; q++) { n2[q] -= uy[q] * w[q]; n1[q] += lam * t[q]; }
    // E_xy
    for (let q = 0; q < m; q++) { const c2 = 0.5 * (g.kx[q] * g.kx[q] - g.ky[q] * g.ky[q]); ar[q] = c2 * pr[q]; ai[q] = c2 * pi[q]; br[q] = 0; bi[q] = 0; }
    g.inv2(ar, ai, br, bi, w, t);
    for (let q = 0; q < m; q++) {
      const a2 = Gam * c * (q1[q] * q1[q] + q2[q] * q2[q]);
      n1[q] -= a2 * q1[q]; n2[q] += lam * w[q] - a2 * q2[q];
    }
    ux.set(n1); uy.set(n2);
    g.fwd2(ux, uy, out[0], out[1], out[2], out[3]);
    for (let q = 0; q < m; q++) if (!g.mask[q]) out[0][q] = out[1][q] = out[2][q] = out[3][q] = 0;
  }
  realFields() {
    const g = this.grid, q1 = new Float64Array(g.size), q2 = new Float64Array(g.size);
    g.inv2(this.u[0], this.u[1], this.u[2], this.u[3], q1, q2);
    return [q1, q2];
  }
  defects(q1, q2) {
    const n = this.grid.n, th = this.real[8]; let plus = 0, minus = 0;
    for (let q = 0; q < n * n; q++) th[q] = Math.atan2(q2[q], q1[q]);
    const wrap = (d) => d - 2 * Math.PI * Math.round(d / (2 * Math.PI));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const i1 = (i + 1) % n, j1 = (j + 1) % n, a = th[j * n + i], b = th[j * n + i1], c = th[j1 * n + i1], d = th[j1 * n + i];
      const wnd = Math.round((wrap(b - a) + wrap(c - b) + wrap(d - c) + wrap(a - d)) / (2 * Math.PI));
      if (wnd > 0) plus += wnd; else if (wnd < 0) minus -= wnd;
    }
    return { plus, minus };
  }
  conserved() { const [q1, q2] = this.realFields(), d = this.defects(q1, q2); return { 'net defect charge': (d.plus - d.minus) / 2 }; }
  stats() {
    const g = this.grid, m = g.size, { r, K } = this.p, c = Nematic.cc * r, [q1, q2] = this.realFields();
    let S = 0, F = 0, grad = 0, u2 = 0;
    for (let q = 0; q < m; q++) { const a = q1[q] * q1[q] + q2[q] * q2[q]; S += 2 * Math.sqrt(a); F += -r * a + 0.5 * c * a * a; }
    const [pr, pi] = this.stream(this.u), u = this.u;
    for (let q = 1; q < m; q++) {
      grad += g.k2[q] * (u[0][q] * u[0][q] + u[1][q] * u[1][q] + u[2][q] * u[2][q] + u[3][q] * u[3][q]);
      u2 += g.k2[q] * (pr[q] * pr[q] + pi[q] * pi[q]);
    }
    return { S: S / m, F: (F + (K * grad) / m) / m, urms: Math.sqrt(u2) / m, ...(() => { const d = this.defects(q1, q2), nd = d.plus + d.minus, a = Math.abs(this.p.alpha); return { ...d, spacing: nd && a > 0 ? g.n / Math.sqrt(nd) / Math.sqrt(K / a) : null }; })() };
  }
  frame() {
    const g = this.grid, m = g.size, [q1, q2] = this.realFields(), [pr, pi] = this.stream(this.u);
    const angle = new Float32Array(m), S = new Float32Array(m), pol = new Float32Array(m), a = this.real[4], b = this.real[5], w = new Float64Array(m), z = new Float64Array(m);
    for (let q = 0; q < m; q++) { angle[q] = 0.5 * Math.atan2(q2[q], q1[q]); S[q] = 2 * Math.hypot(q1[q], q2[q]); pol[q] = 4 * q2[q] * q2[q]; /* transmitted intensity sin^2(2 theta) S^2 between crossed polarisers along x and y */ a[q] = g.k2[q] * pr[q]; b[q] = g.k2[q] * pi[q]; }
    g.inv2(a, b, z, z.slice(), w, new Float64Array(m));
    let wm = 1e-9; for (let q = 0; q < m; q++) wm = Math.max(wm, Math.abs(w[q]));
    return { kind: 'field', n: g.n, fields: { angle, S, pol, vort: Float32Array.from(w) }, maps: { angle: 'director', S: 'sequential', pol: 'grey', vort: 'diverging' }, range: { angle: [-Math.PI / 2, Math.PI / 2], S: [0, 1.2], pol: [0, 1.1], vort: [-wm, wm] }, aux: { angle: 'S' } };
  }
}
