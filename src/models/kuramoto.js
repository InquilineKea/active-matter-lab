// Ring of identical phase oscillators with nonlocal cosine coupling (Abrams & Strogatz 2004):
//   d theta_i/dt = -(1/N) sum_j [1 + A cos(x_i - x_j)] sin(theta_i - theta_j + alpha),  x in [-pi, pi)
// The cosine kernel lets the sum be done in O(N) through three complex moments.
import { RNG } from '../rng.js';

export class Kuramoto {
  static id = 'kuramoto';
  static title = 'Kuramoto chimera';
  static params = {
    N: { label: 'oscillators', value: 256, options: [128, 256, 512, 1024], reinit: true },
    A: { label: 'kernel modulation A', min: 0, max: 1, step: 0.005, value: 0.995 },
    beta: { label: 'β = π/2 − α (phase lag)', min: 0, max: 1.57, step: 0.005, value: 0.18 },
    dt: { label: 'time step', min: 0.005, max: 0.1, step: 0.005, value: 0.025 },
    init: { label: 'start', value: 'chimera', options: ['chimera', 'random', 'near sync'], reinit: true },
  };
  static presets = {
    'Chimera (Abrams–Strogatz)': { A: 0.995, beta: 0.18, init: 'chimera' },
    'Full synchrony': { A: 0.995, beta: 1.2, init: 'near sync' },
    'Chimera collapses to synchrony (A = 0.6)': { A: 0.6, beta: 0.1, init: 'chimera' },
    'Random start': { A: 0.995, beta: 0.18, init: 'random' },
  };
  static views = { phase: 'phase snapshot + space-time' };
  static charts = [
    { title: 'Global order R and coherent fraction', keys: { R: ['R', '#58a6ff'], coh: ['coherent fraction', '#3ddc84'] }, yr: [0, 1.02] },
    { title: 'Spread of phase velocities', keys: { vspread: ['sd of dθ/dt', '#ffb000'] } },
  ];
  constructor(p, seed = 1, empty = false) {
    this.p = p; const N = (this.N = p.N); this.t = 0; this.steps = 0;
    this.th = new Float64Array(N); this.x = new Float64Array(N); this.cx = new Float64Array(N); this.sx = new Float64Array(N);
    for (let i = 0; i < N; i++) { this.x[i] = -Math.PI + (2 * Math.PI * i) / N; this.cx[i] = Math.cos(this.x[i]); this.sx[i] = Math.sin(this.x[i]); }
    this.k = [0, 1, 2, 3].map(() => new Float64Array(N)); this.tmp = new Float64Array(N);
    if (empty) return;
    const rng = new RNG(seed);
    for (let i = 0; i < N; i++) {
      const r = rng.uniform() - 0.5;
      this.th[i] = p.init === 'chimera' ? 6 * r * Math.exp(-0.76 * this.x[i] * this.x[i]) : p.init === 'random' ? 2 * Math.PI * r : 0.2 * r;
    }
  }
  set(p) { Object.assign(this.p, p); }
  deriv(th, out) {
    const N = this.N, { A } = this.p, al = Math.PI / 2 - this.p.beta, { cx, sx } = this;
    let z0r = 0, z0i = 0, zcr = 0, zci = 0, zsr = 0, zsi = 0;
    for (let j = 0; j < N; j++) { const c = Math.cos(th[j]), s = Math.sin(th[j]); z0r += c; z0i += s; zcr += cx[j] * c; zci += cx[j] * s; zsr += sx[j] * c; zsi += sx[j] * s; }
    for (let i = 0; i < N; i++) {
      const wr = z0r + A * (cx[i] * zcr + sx[i] * zsr), wi = z0i + A * (cx[i] * zci + sx[i] * zsi), f = th[i] + al;
      out[i] = -(Math.sin(f) * wr - Math.cos(f) * wi) / N;
    }
  }
  step(n = 1) {
    const N = this.N, dt = this.p.dt, th = this.th, [k1, k2, k3, k4] = this.k, t = this.tmp;
    for (let s = 0; s < n; s++) {
      this.deriv(th, k1);
      for (let i = 0; i < N; i++) t[i] = th[i] + 0.5 * dt * k1[i];
      this.deriv(t, k2);
      for (let i = 0; i < N; i++) t[i] = th[i] + 0.5 * dt * k2[i];
      this.deriv(t, k3);
      for (let i = 0; i < N; i++) t[i] = th[i] + dt * k3[i];
      this.deriv(t, k4);
      for (let i = 0; i < N; i++) th[i] += (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
      this.t += dt; this.steps++;
    }
  }
  stateVectors() { return [this.th]; }
  clone() { const o = new Kuramoto({ ...this.p }, 1, true); o.th.set(this.th); o.t = this.t; o.steps = this.steps; return o; }
  perturb(eps, rng) { const N = this.N, d = new Float64Array(N); let s = 0; for (let i = 0; i < N; i++) { d[i] = rng.normal(); s += d[i] * d[i]; } for (let i = 0; i < N; i++) this.th[i] += (eps * d[i]) / Math.sqrt(s); }
  conserved() { if (Math.abs(this.p.beta - Math.PI / 2) > 1e-9) return {}; let s = 0; for (let i = 0; i < this.N; i++) s += this.th[i]; return { 'mean phase': s / this.N }; }
  local(w = 4) { // nearest-neighbour local order parameter over a window of +-w oscillators
    const N = this.N, th = this.th, out = new Float32Array(N);
    for (let i = 0; i < N; i++) { let c = 0, s = 0; for (let d = -w; d <= w; d++) { const j = (i + d + N) % N; c += Math.cos(th[j]); s += Math.sin(th[j]); } out[i] = Math.hypot(c, s) / (2 * w + 1); }
    return out;
  }
  stats() {
    const N = this.N, th = this.th, v = this.k[0]; let c = 0, s = 0, coh = 0, m = 0, m2 = 0;
    this.deriv(th, v);
    const loc = this.local();
    for (let i = 0; i < N; i++) { c += Math.cos(th[i]); s += Math.sin(th[i]); if (loc[i] > 0.9) coh++; m += v[i]; m2 += v[i] * v[i]; }
    return { R: Math.hypot(c, s) / N, coh: coh / N, vspread: Math.sqrt(Math.max(0, m2 / N - (m / N) ** 2)) };
  }
  frame() {
    const N = this.N, ph = new Float32Array(N);
    for (let i = 0; i < N; i++) { const a = this.th[i] / (2 * Math.PI); ph[i] = (a - Math.floor(a + 0.5)) * 2 * Math.PI; }
    return { kind: 'ring', N, phase: ph, local: this.local() };
  }
}
