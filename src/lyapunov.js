// Largest Lyapunov exponent by the two-trajectory (Benettin) method: a shadow copy is kept a distance d0
// from the model, both advance by the same steps (and the same noise), and the shadow is rescaled back.
import { RNG } from './rng.js';

export class Lyapunov {
  constructor(model, d0 = 1e-7, seed = 12345) {
    this.d0 = d0; this.sum = 0; this.T = 0; this.last = 0;
    this.shadow = model.clone(); this.shadow.perturb(d0, new RNG(seed));
  }
  // call after model.step(n); advances the shadow by the same n steps
  advance(model, n) {
    const t0 = this.shadow.t; this.shadow.step(n);
    const a = model.stateVectors(), b = this.shadow.stateVectors(); let s = 0;
    for (let c = 0; c < a.length; c++) { const x = a[c], y = b[c]; for (let i = 0; i < x.length; i++) { const d = y[i] - x[i]; s += d * d; } }
    const d = Math.sqrt(s), dT = this.shadow.t - t0;
    if (!(d > 0) || !Number.isFinite(d)) return this.value;
    const f = this.d0 / d;
    for (let c = 0; c < a.length; c++) { const x = a[c], y = b[c]; for (let i = 0; i < x.length; i++) y[i] = x[i] + f * (y[i] - x[i]); }
    this.last = Math.log(d / this.d0) / dT; this.sum += Math.log(d / this.d0); this.T += dT;
    return this.value;
  }
  reset() { this.sum = 0; this.T = 0; } // drop the transient while the perturbation aligns with the leading direction
  get value() { return this.T > 0 ? this.sum / this.T : 0; }
}
