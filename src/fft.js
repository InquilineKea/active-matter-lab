// Radix-2 complex FFT on an n x n periodic grid, plus the wavenumber tables the field models share.
export class Grid {
  constructor(n, dx = 1) {
    if (n & (n - 1)) throw new Error('grid size must be a power of two');
    this.n = n; this.dx = dx; this.L = n * dx; this.size = n * n;
    this.rev = new Uint32Array(n);
    for (let i = 0, bits = Math.log2(n); i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = Math.sin((2 * Math.PI * i) / n); }
    this.tr = new Float64Array(n); this.ti = new Float64Array(n);
    const k1 = new Float64Array(n);
    for (let i = 0; i < n; i++) k1[i] = ((2 * Math.PI) / this.L) * (i < n / 2 ? i : i - n);
    this.k1 = k1;
    this.kx = new Float64Array(this.size); this.ky = new Float64Array(this.size); this.k2 = new Float64Array(this.size);
    this.mask = new Uint8Array(this.size); this.neg = new Int32Array(this.size);
    const cut = n / 3;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i;
      this.kx[q] = k1[i]; this.ky[q] = k1[j]; this.k2[q] = k1[i] * k1[i] + k1[j] * k1[j];
      const mi = i < n / 2 ? i : n - i, mj = j < n / 2 ? j : n - j;
      this.mask[q] = mi < cut && mj < cut ? 1 : 0;
      this.neg[q] = ((n - j) % n) * n + ((n - i) % n);
    }
    this.wr = new Float64Array(this.size); this.wi = new Float64Array(this.size);
  }
  // in-place 1D transform of n samples starting at off with the given stride; sign=-1 forward, +1 inverse (unscaled)
  fft1(re, im, off, stride, sign) {
    const n = this.n, rev = this.rev, tr = this.tr, ti = this.ti, cos = this.cos, sin = this.sin;
    for (let i = 0; i < n; i++) { tr[rev[i]] = re[off + i * stride]; ti[rev[i]] = im[off + i * stride]; }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, st = n / len;
      for (let s = 0; s < n; s += len) for (let k = 0; k < half; k++) {
        const c = cos[k * st], sn = sign * sin[k * st], a = s + k, b = a + half;
        const xr = tr[b] * c - ti[b] * sn, xi = tr[b] * sn + ti[b] * c;
        tr[b] = tr[a] - xr; ti[b] = ti[a] - xi; tr[a] += xr; ti[a] += xi;
      }
    }
    for (let i = 0; i < n; i++) { re[off + i * stride] = tr[i]; im[off + i * stride] = ti[i]; }
  }
  fft(re, im, inverse = false) {
    const n = this.n, sign = inverse ? 1 : -1;
    for (let j = 0; j < n; j++) this.fft1(re, im, j * n, 1, sign);
    for (let i = 0; i < n; i++) this.fft1(re, im, i, n, sign);
    if (inverse) { const s = 1 / this.size; for (let q = 0; q < this.size; q++) { re[q] *= s; im[q] *= s; } }
  }
  // forward transform of two real fields with one complex FFT
  fwd2(a, b, Ar, Ai, Br, Bi) {
    const wr = this.wr, wi = this.wi, neg = this.neg, m = this.size;
    wr.set(a); wi.set(b); this.fft(wr, wi);
    for (let q = 0; q < m; q++) {
      const g = neg[q];
      Ar[q] = 0.5 * (wr[q] + wr[g]); Ai[q] = 0.5 * (wi[q] - wi[g]);
      Br[q] = 0.5 * (wi[q] + wi[g]); Bi[q] = -0.5 * (wr[q] - wr[g]);
    }
  }
  // inverse transform of two Hermitian spectra into two real fields with one complex FFT
  inv2(Ar, Ai, Br, Bi, a, b) {
    const m = this.size;
    for (let q = 0; q < m; q++) { a[q] = Ar[q] - Bi[q]; b[q] = Ai[q] + Br[q]; }
    this.fft(a, b, true);
  }
}

// Base for pseudo-spectral models du/dt = L u + N(u), stepped by integrating-factor Heun (second order).
// State: nc complex spectra held as [re0, im0, re1, im1, ...].
export class FieldModel {
  initGrid(n, dx, nc) {
    this.grid = new Grid(n, dx); this.nc = nc; this.t = 0; this.steps = 0;
    const mk = () => Array.from({ length: 2 * nc }, () => new Float64Array(n * n));
    this.u = mk(); this.u1 = mk(); this.na = mk(); this.nb = mk();
    this.real = Array.from({ length: 12 }, () => new Float64Array(n * n));
    this.E = Array.from({ length: nc }, () => new Float64Array(n * n));
  }
  setE() {
    const g = this.grid, dt = this.p.dt;
    for (let c = 0; c < this.nc; c++) for (let q = 0; q < g.size; q++) this.E[c][q] = g.mask[q] ? Math.exp(this.linear(c, q) * dt) : 0;
  }
  step(nsteps = 1) {
    const dt = this.p.dt, m = this.grid.size, { u, u1, na, nb, E } = this;
    for (let s = 0; s < nsteps; s++) {
      this.nonlinear(u, na);
      for (let c = 0; c < 2 * this.nc; c++) { const e = E[c >> 1], x = u[c], a = na[c], y = u1[c]; for (let q = 0; q < m; q++) y[q] = e[q] * (x[q] + dt * a[q]); }
      this.nonlinear(u1, nb);
      for (let c = 0; c < 2 * this.nc; c++) { const e = E[c >> 1], x = u[c], a = na[c], b = nb[c]; for (let q = 0; q < m; q++) x[q] = e[q] * (x[q] + 0.5 * dt * a[q]) + 0.5 * dt * b[q]; }
      this.t += dt; this.steps++;
    }
  }
  setReal(fields) { // fields: nc real arrays -> spectra (dealiased)
    const g = this.grid, z = this.real[11];
    for (let c = 0; c < this.nc; c += 2) {
      const b = c + 1 < this.nc ? fields[c + 1] : z.fill(0);
      const Br = c + 1 < this.nc ? this.u[2 * c + 2] : this.real[9], Bi = c + 1 < this.nc ? this.u[2 * c + 3] : this.real[10];
      g.fwd2(fields[c], b, this.u[2 * c], this.u[2 * c + 1], Br, Bi);
    }
    for (const a of this.u) for (let q = 0; q < g.size; q++) if (!g.mask[q]) a[q] = 0;
  }
  getReal(c) { // returns a fresh Float32Array of component c
    const g = this.grid, a = this.real[9], b = this.real[10];
    g.inv2(this.u[2 * c], this.u[2 * c + 1], this.real[11].fill(0), this.real[11], a, b);
    return Float32Array.from(a);
  }
  stateVectors() { return this.u; }
  clone() {
    const o = new this.constructor({ ...this.p }, 1, true);
    for (let c = 0; c < this.u.length; c++) o.u[c].set(this.u[c]);
    o.t = this.t; o.steps = this.steps; return o;
  }
  perturb(eps, rng, keepMean = false) {
    const g = this.grid, f = Array.from({ length: this.nc }, () => new Float64Array(g.size));
    for (const a of f) for (let q = 0; q < g.size; q++) a[q] = rng.normal();
    const tmp = new this.constructor({ ...this.p }, 1, true); tmp.setReal(f);
    if (keepMean) for (const a of tmp.u) a[0] = 0;
    let s = 0; for (const a of tmp.u) for (let q = 0; q < g.size; q++) s += a[q] * a[q];
    const sc = eps / Math.sqrt(s);
    for (let c = 0; c < this.u.length; c++) for (let q = 0; q < g.size; q++) this.u[c][q] += sc * tmp.u[c][q];
  }
  // shell-averaged power of component c, bins of width 2*pi/L
  spectrum(c) {
    const g = this.grid, nb = g.n / 3 | 0, P = new Float64Array(nb), cnt = new Float64Array(nb), dk = (2 * Math.PI) / g.L;
    const r = this.u[2 * c], i = this.u[2 * c + 1], nn = g.size * g.size;
    for (let q = 1; q < g.size; q++) { const b = Math.round(Math.sqrt(g.k2[q]) / dk); if (b < nb) { P[b] += (r[q] * r[q] + i[q] * i[q]) / nn; cnt[b]++; } }
    for (let b = 0; b < nb; b++) if (cnt[b]) P[b] /= cnt[b];
    return P;
  }
}
