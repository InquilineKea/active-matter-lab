# Active matter lab

Interactive sandbox for four non-equilibrium systems, each simulated in a Web Worker and drawn with WebGL2
(Canvas 2D fallback), with a HUD, live order parameters, Lyapunov and pseudospectrum read-outs.
Layout and worker protocol follow the earlier "Aging regimes lab".

    npm install
    npm run dev     # http://127.0.0.1:5174   (?tab=mips|nrch|nematic|kuramoto)
    npm test        # conservation and dispersion-relation checks (about 20 s)

| Mode | Model | Read-outs |
|---|---|---|
| MIPS | Active Brownian discs, harmonic repulsion, cell lists | dense fraction, largest cluster, speed/v0, local density histogram |
| Non-reciprocal Cahn–Hilliard | two conserved fields, couplings chi ± alpha, pseudo-spectral | variances, rotation rate, domain size, dispersion, pseudospectrum |
| Active nematic | 2D Q-tensor, overdamped incompressible flow with friction, pseudo-spectral | order, flow speed, ±1/2 defect counts, free energy, dispersion, pseudospectrum |
| Kuramoto chimera | ring with cosine kernel (Abrams–Strogatz), RK4 | global order, coherent fraction, phase-velocity spread, decay rates |

Field models use integrating-factor Heun steps with 2/3 dealiasing. Equations are at the top of each file in `src/models/`.

## Materials-science content

- **Binary alloy (Cahn–Hilliard) presets** in the NRCH mode (alpha = 0): spinodal decomposition and off-critical precipitates,
  with the structure factor S(k), free energy, and a live coarsening exponent against the Lifshitz–Slyozov t^(1/3) law.
  On a 64² grid to t = 1000 the measured exponent was 0.24–0.32 depending on seed.
- **Crystallinity of MIPS clusters**: hexatic order psi6 per particle (view "crystal grains" colours lattice orientation,
  so grain boundaries are visible), and the radial distribution function g(r).
- **Stokes–Einstein panel** (MIPS): choose particle diameter and swim speed for a sphere in water at 25 °C; the Péclet
  number and translational diffusion follow, and model time and box size are reported in seconds and micrometres.
- **Crossed-polariser view** (nematic): intensity sin²(2θ)·S², the schlieren texture of a polarising microscope, plus
  defect spacing in units of the active length sqrt(K/|alpha|).
- **Laboratory systems** note in each mode naming experimental realisations. Parameters are not fitted to any of them.

## Read-outs

- **Largest Lyapunov exponent** (all modes): a shadow copy at distance 1e-7 is advanced with the same steps and the
  same noise and rescaled each batch (`src/lyapunov.js`). For the particle model this is the exponent at fixed noise realisation.
- **Pseudospectrum** (NRCH, nematic): min over lattice wavevectors of sigma_min(z − J(k)) for the 2×2 Jacobians of the
  uniform state (`src/linear.js`), with the spectral abscissa (asymptotic growth) and numerical abscissa (largest
  instantaneous growth). They differ when the operator is non-normal, as it is with non-reciprocal coupling.
- **Dispersion**: analytic curves with live growth rates from the shell-averaged spectrum; these agree only in the linear stage.

## Verification (`src/verify.js`, also the app's Verification tab)

- Conservation: mass of both NRCH fields; centre of mass of discs under pair forces; particle number; mean phase for
  symmetric Kuramoto coupling; zero net defect charge on the torus; free energy never increases without activity.
- Analytic: NRCH growth rate and frequency (real, oscillatory and stable cases); nematic bend, splay, oblique and
  friction-screened growth rates and the closed-form bend rate; Kuramoto decay rates about synchrony; free active
  particle mean squared displacement; sigma_min equals distance to the spectrum for a normal Jacobian.

## Simplifications

- Nematic flow alignment enters as lam × strain rate (not scaled by order), single elastic constant, no inertia.
- Discs are soft (harmonic), so dense-phase densities exceed hard-disc values.
- The pseudospectrum is of the linearisation about the uniform state, not of the evolving pattern.
- The Kuramoto chimera depends on the initial condition; some seeds fall into full synchrony.
