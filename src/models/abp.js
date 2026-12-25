// Active Brownian particles in a periodic box (motility-induced phase separation).
//   dr/dt = v0 e(theta) + F + sqrt(2 Dt) xi,   d theta/dt = sqrt(2 Dr) eta,   mobility 1, diameter 1
//   F: harmonic repulsion k (1 - r) for r < 1 (Fily & Marchetti 2012).  Pe = v0 / Dr.
import { RNG } from '../rng.js';

export class ABP {
  static id = 'mips';
  static title = 'MIPS (active Brownian particles)';
  static params = {
    N: { label: 'particles', value: 4000, options: [1000, 2000, 4000, 8000, 16000], reinit: true },
    phi: { label: 'packing fraction φ', min: 0.1, max: 0.9, step: 0.01, value: 0.55, reinit: true },
    Pe: { label: 'Péclet number v₀/Dr', min: 1, max: 200, step: 1, value: 100 },
    v0: { label: 'self-propulsion speed v₀', min: 0, max: 2, step: 0.05, value: 1 },
    Dt: { label: 'translational diffusion Dt', min: 0, max: 0.2, step: 0.005, value: 0 },
    k: { label: 'repulsion stiffness k', min: 0, max: 60, step: 1, value: 40 },
    dt: { label: 'time step', min: 0.001, max: 0.01, step: 0.001, value: 0.004 },
  };
  static presets = {
    'Phase separation (Pe 100, φ 0.55)': { Pe: 100, phi: 0.55, v0: 1 },
    'Homogeneous active gas (Pe 8)': { Pe: 8, phi: 0.55, v0: 1 },
    'Dilute, high Pe (below binodal)': { Pe: 100, phi: 0.2, v0: 1 },
    'Passive discs (v₀ = 0, thermal)': { v0: 0, Dt: 0.05, phi: 0.55 },
  };
  static views = { nb: 'neighbour count', psi6: 'crystal grains (hexatic order ψ₆)', theta: 'orientation' };
  static charts = [
    { title: 'Dense-phase and largest-cluster fraction', keys: { dense: ['dense fraction', '#58a6ff'], cluster: ['largest cluster', '#ffb000'] }, yr: [0, 1.02] },
    { title: 'Mean speed / v₀ and polar order', keys: { speed: ['⟨|v|⟩/v₀', '#3ddc84'], polar: ['|⟨e⟩|', '#d2a8ff'] }, yr: [0, 1.02] },
    { title: 'Crystalline (hexatic) order', keys: { psi6: ['⟨|ψ₆|⟩ local', '#ff5c5c'], psi6g: ['|⟨ψ₆⟩| global', '#8b96a5'] }, yr: [0, 1.02] },
  ];
  static rc = 1.15; // neighbour-count range
  constructor(p, seed = 1, empty = false) {
    this.p = p; const N = (this.N = p.N); this.t = 0; this.steps = 0;
    this.L = Math.sqrt((N * Math.PI) / (4 * p.phi));
    this.x = new Float64Array(N); this.y = new Float64Array(N); this.th = new Float64Array(N);
    this.fx = new Float64Array(N); this.fy = new Float64Array(N); this.nbr = new Uint8Array(N);
    this.nc = Math.max(3, Math.floor(this.L / ABP.rc)); this.head = new Int32Array(this.nc * this.nc); this.next = new Int32Array(N);
    this.rng = new RNG(seed); this.speed = 0;
    if (empty) return;
    for (let i = 0; i < N; i++) { this.x[i] = this.rng.uniform() * this.L; this.y[i] = this.rng.uniform() * this.L; this.th[i] = 2 * Math.PI * this.rng.uniform(); }
  }
  set(p) { Object.assign(this.p, p); }
  // calls fn(i, j, dx, dy, r2) once for every pair closer than rc (dx = xj - xi, minimum image)
  pairs(fn) {
    const { N, L, nc, head, next, x, y } = this, cs = L / nc, rc2 = ABP.rc * ABP.rc;
    head.fill(-1);
    for (let i = 0; i < N; i++) {
      const cx = Math.floor((x[i] - L * Math.floor(x[i] / L)) / cs) % nc, cy = Math.floor((y[i] - L * Math.floor(y[i] / L)) / cs) % nc, c = cy * nc + cx;
      next[i] = head[c]; head[c] = i;
    }
    const ox = [1, -1, 0, 1], oy = [0, 1, 1, 1];
    for (let cy = 0; cy < nc; cy++) for (let cx = 0; cx < nc; cx++) {
      const c = cy * nc + cx;
      for (let i = head[c]; i >= 0; i = next[i]) {
        for (let j = next[i]; j >= 0; j = next[j]) {
          let dx = x[j] - x[i], dy = y[j] - y[i]; dx -= L * Math.round(dx / L); dy -= L * Math.round(dy / L);
          const r2 = dx * dx + dy * dy; if (r2 < rc2) fn(i, j, dx, dy, r2);
        }
        for (let s = 0; s < 4; s++) {
          const c2 = ((cy + oy[s] + nc) % nc) * nc + ((cx + ox[s] + nc) % nc);
          for (let j = head[c2]; j >= 0; j = next[j]) {
            let dx = x[j] - x[i], dy = y[j] - y[i]; dx -= L * Math.round(dx / L); dy -= L * Math.round(dy / L);
            const r2 = dx * dx + dy * dy; if (r2 < rc2) fn(i, j, dx, dy, r2);
          }
        }
      }
    }
  }
  step(n = 1) {
    const { N, x, y, th, fx, fy, nbr, rng } = this;
    for (let s = 0; s < n; s++) {
      const { v0, k, dt, Dt } = this.p, Dr = v0 > 0 ? v0 / this.p.Pe : 0, sr = Math.sqrt(2 * Dr * dt), st = Math.sqrt(2 * Dt * dt);
      fx.fill(0); fy.fill(0); nbr.fill(0);
      this.pairs((i, j, dx, dy, r2) => {
        nbr[i]++; nbr[j]++;
        if (r2 < 1 && r2 > 1e-24) { const r = Math.sqrt(r2), f = (k * (1 - r)) / r; fx[i] -= f * dx; fy[i] -= f * dy; fx[j] += f * dx; fy[j] += f * dy; }
      });
      let sp = 0;
      for (let i = 0; i < N; i++) {
        const vx = v0 * Math.cos(th[i]) + fx[i], vy = v0 * Math.sin(th[i]) + fy[i];
        sp += Math.sqrt(vx * vx + vy * vy);
        x[i] += dt * vx; y[i] += dt * vy;
        if (st > 0) { x[i] += st * rng.normal(); y[i] += st * rng.normal(); }
        if (sr > 0) th[i] += sr * rng.normal();
      }
      this.speed = sp / N; this.t += dt; this.steps++;
    }
  }
  stateVectors() { return [this.x, this.y, this.th]; }
  clone() {
    const o = new ABP({ ...this.p }, 1, true);
    o.x.set(this.x); o.y.set(this.y); o.th.set(this.th); o.rng = this.rng.copy(); o.t = this.t; o.steps = this.steps; return o;
  }
  perturb(eps, rng) {
    const v = this.stateVectors(), d = v.map((a) => Float64Array.from(a, () => rng.normal())); let s = 0;
    for (const a of d) for (const z of a) s += z * z;
    v.forEach((a, c) => { for (let i = 0; i < a.length; i++) a[i] += (eps * d[c][i]) / Math.sqrt(s); });
  }
  centre() { let sx = 0, sy = 0; for (let i = 0; i < this.N; i++) { sx += this.x[i]; sy += this.y[i]; } return [sx / this.N, sy / this.N]; }
  conserved() { let sx = 0, sy = 0; for (let i = 0; i < this.N; i++) { sx += this.fx[i]; sy += this.fy[i]; } return { 'particle number': this.N, 'net pair force x': sx, 'net pair force y': sy }; }
  // psi6_i = (1/n_i) sum_j exp(6 i angle_ij) over neighbours within rc: 1 on a perfect triangular lattice
  hexatic() {
    const N = this.N, re = (this.h6r ||= new Float64Array(N)), im = (this.h6i ||= new Float64Array(N)), cnt = (this.h6n ||= new Uint8Array(N));
    re.fill(0); im.fill(0); cnt.fill(0);
    this.pairs((i, j, dx, dy, r2) => {
      const c = dx / Math.sqrt(r2), c2 = c * c, c6 = 32 * c2 * c2 * c2 - 48 * c2 * c2 + 18 * c2 - 1; // cos 6a
      const s = dy / Math.sqrt(r2), s6 = s * c * (32 * c2 * c2 - 32 * c2 + 6); // sin 6a
      re[i] += c6; im[i] += s6; re[j] += c6; im[j] += s6; cnt[i]++; cnt[j]++; // 6a is the same seen from either end
    });
    for (let i = 0; i < N; i++) if (cnt[i] > 1) { re[i] /= cnt[i]; im[i] /= cnt[i]; } else re[i] = im[i] = 0;
    return [re, im];
  }
  // radial distribution function out to r = 4 diameters, 80 bins
  gr() {
    const { N, L, nc, head, next, x, y } = this, cs = L / nc, R = Math.min(Math.ceil(4 / cs), (nc - 1) >> 1), rm = Math.min(4, R * cs), nb = 80, h = new Float64Array(nb), rm2 = rm * rm;
    this.pairs(() => {}); // refresh the cell lists
    for (let cy = 0; cy < nc; cy++) for (let cx = 0; cx < nc; cx++) for (let i = head[cy * nc + cx]; i >= 0; i = next[i])
      for (let oy = -R; oy <= R; oy++) for (let ox = -R; ox <= R; ox++) for (let j = head[((cy + oy + nc) % nc) * nc + ((cx + ox + nc) % nc)]; j >= 0; j = next[j]) {
        if (j <= i) continue;
        let dx = x[j] - x[i], dy = y[j] - y[i]; dx -= L * Math.round(dx / L); dy -= L * Math.round(dy / L);
        const r2 = dx * dx + dy * dy; if (r2 < rm2) h[Math.floor((Math.sqrt(r2) / rm) * nb)] += 2;
      }
    const rho = N / (L * L), dr = rm / nb;
    return { r: Array.from(h, (_, b) => (b + 0.5) * dr), g: Array.from(h, (v, b) => v / (N * rho * 2 * Math.PI * (b + 0.5) * dr * dr)) };
  }
  histogram() { // local packing fraction on a coarse grid
    const { N, L, x, y } = this, m = Math.max(4, Math.round(L / 5)), cnt = new Float64Array(m * m), bins = new Float64Array(24), a = (L / m) ** 2;
    for (let i = 0; i < N; i++) cnt[(Math.floor(((y[i] / L) - Math.floor(y[i] / L)) * m) % m) * m + (Math.floor(((x[i] / L) - Math.floor(x[i] / L)) * m) % m)]++;
    for (const c of cnt) bins[Math.min(23, Math.floor(((c * Math.PI) / (4 * a)) / 0.05))] += 1 / cnt.length;
    return bins;
  }
  stats() {
    const { N, th, nbr } = this, par = new Int32Array(N), size = new Int32Array(N).fill(1);
    for (let i = 0; i < N; i++) par[i] = i;
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    this.pairs((i, j, dx, dy, r2) => { if (r2 < 1.1) { const a = find(i), b = find(j); if (a !== b) { par[a] = b; size[b] += size[a]; } } });
    let big = 0, dense = 0, cx = 0, cy = 0;
    for (let i = 0; i < N; i++) { if (par[i] === i && size[i] > big) big = size[i]; if (nbr[i] >= 4) dense++; cx += Math.cos(th[i]); cy += Math.sin(th[i]); }
    const [hr, hi] = this.hexatic(); let ha = 0, gr = 0, gi = 0;
    for (let i = 0; i < N; i++) { ha += Math.hypot(hr[i], hi[i]); gr += hr[i]; gi += hi[i]; }
    return { psi6: ha / N, psi6g: Math.hypot(gr, gi) / N, gr: this.gr(), dense: dense / N, cluster: big / N, speed: this.p.v0 > 0 ? this.speed / this.p.v0 : 0, polar: Math.hypot(cx, cy) / N, hist: this.histogram() };
  }
  frame() {
    const { N, L, x, y, th, nbr } = this, pos = new Float32Array(2 * N), col = new Float32Array(4 * N), [hr, hi] = this.hexatic();
    for (let i = 0; i < N; i++) { pos[2 * i] = x[i] / L - Math.floor(x[i] / L); pos[2 * i + 1] = y[i] / L - Math.floor(y[i] / L); col[4 * i] = nbr[i]; col[4 * i + 1] = th[i]; col[4 * i + 2] = Math.hypot(hr[i], hi[i]); col[4 * i + 3] = Math.atan2(hi[i], hr[i]); }
    return { kind: 'particles', N, L, pos, col };
  }
}
