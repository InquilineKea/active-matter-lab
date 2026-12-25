// Linear stability of the homogeneous states: 2x2 Jacobians J(k), their spectra and pseudospectra.
import { Nematic } from './models/nematic.js';

// J = [a, b, c, d] meaning [[a, b], [c, d]]
export function nrchJ(p, k2) {
  const a1 = -1 + 3 * p.m1 * p.m1, a2 = -1 + 3 * p.m2 * p.m2;
  return [-k2 * (a1 + p.kappa * k2), -k2 * (p.chi + p.alpha), -k2 * (p.chi - p.alpha), -k2 * (a2 + p.kappa * k2)];
}
// about the uniformly aligned state q = (q0, 0), director along x
export function nematicJ(p, kx, ky) {
  const k2 = kx * kx + ky * ky, q0 = Math.sqrt(1 / Nematic.cc), D = p.mu + p.eta * k2, c2 = kx * kx - ky * ky, s = kx * ky;
  if (k2 === 0) return [-2 * p.Gam * p.r, 0, 0, 0];
  const g = q0 + (p.lam * c2) / (2 * k2), al = p.alpha / D;
  return [-p.Gam * (2 * p.r + p.K * k2) + (2 * p.lam * al * s * s) / k2, (-p.lam * s * al * c2) / k2, -2 * g * s * al, -p.Gam * p.K * k2 + g * al * c2];
}
export function eig2([a, b, c, d]) {
  const tr = a + d, disc = ((a - d) * (a - d)) / 4 + b * c;
  return disc >= 0 ? { re: [tr / 2 + Math.sqrt(disc), tr / 2 - Math.sqrt(disc)], im: [0, 0] } : { re: [tr / 2, tr / 2], im: [Math.sqrt(-disc), -Math.sqrt(-disc)] };
}
// largest eigenvalue of the symmetric part: the initial growth rate of the worst-case perturbation
export function numericalAbscissa([a, b, c, d]) { const h = (b + c) / 2; return (a + d) / 2 + Math.sqrt(((a - d) * (a - d)) / 4 + h * h); }
// smallest singular value of (z - J) for complex z = x + iy
export function sigmaMin([a, b, c, d], x, y) {
  const f = (x - a) * (x - a) + (x - d) * (x - d) + 2 * y * y + b * b + c * c;
  const dr = (x - a) * (x - d) - y * y - b * c, di = y * (2 * x - a - d), det2 = dr * dr + di * di;
  return Math.sqrt(Math.max(0, (f - Math.sqrt(Math.max(0, f * f - 4 * det2))) / 2));
}
// Jacobians on the lattice wavevectors of an n-grid (dealiased range), one per distinct k for isotropic models
export function family(id, p) {
  const out = [], n = p.n, dk = (2 * Math.PI) / n, cut = Math.floor(n / 3);
  if (id === 'nrch') { const seen = new Set(); for (let i = 0; i < cut; i++) for (let j = 0; j <= i; j++) { const m = i * i + j * j; if (m && !seen.has(m)) { seen.add(m); out.push({ k: Math.sqrt(m) * dk, kx: i * dk, ky: j * dk, J: nrchJ(p, m * dk * dk) }); } } }
  else if (id === 'nematic') { const st = Math.max(1, Math.round(cut / 24)); for (let i = 0; i < cut; i += st) for (let j = -cut + 1; j < cut; j += st) if (i || j > 0) out.push({ k: Math.hypot(i, j) * dk, kx: i * dk, ky: j * dk, J: nematicJ(p, i * dk, j * dk) }); }
  return out;
}
export function summary(fam) {
  let alpha = -Infinity, omega = -Infinity, best = null, complex = 0;
  for (const f of fam) { const e = eig2(f.J); if (e.re[0] > alpha) { alpha = e.re[0]; best = { ...f, e }; } omega = Math.max(omega, numericalAbscissa(f.J)); if (e.im[0] !== 0) complex++; }
  return { spectralAbscissa: alpha, numericalAbscissa: omega, fastest: best, complexFraction: complex / fam.length };
}
// log10 of min over the family of sigma_min(z - J_k) on an nx x ny grid of the complex plane
export function pseudospectrum(fam, box, nx, ny) {
  const out = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = box.x0 + ((box.x1 - box.x0) * i) / (nx - 1), y = box.y0 + ((box.y1 - box.y0) * j) / (ny - 1); let m = Infinity;
    for (const f of fam) { const s = sigmaMin(f.J, x, y); if (s < m) m = s; }
    out[j * nx + i] = Math.log10(Math.max(m, 1e-12));
  }
  return out;
}
// Kuramoto: decay rates of Fourier modes about full synchrony, lambda_m = -sin(beta) (1 - G_m)
export function kuramotoRates(p, mmax = 8) { const c = Math.sin(p.beta); return Array.from({ length: mmax + 1 }, (_, m) => -c * (1 - (m === 0 ? 1 : m === 1 ? p.A / 2 : 0))); }
