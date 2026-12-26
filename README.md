# Active matter lab

Interactive sandbox for four non-equilibrium systems, each simulated in a Web Worker and drawn with WebGL2
(Canvas 2D fallback), with a HUD, live order parameters, Lyapunov and pseudospectrum read-outs.
Layout and worker protocol follow the earlier "Aging regimes lab".

**Preliminary, AI-assisted work; not peer reviewed.** The simulations, the checks
and this README were written by the Devin coding agent on 2026-12-25; apart from this disclosure, every
commit that carries content is the agent's. The human contribution was the
specification. The verification checks under "Read-outs" are the agent's own.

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

Live at https://inquilinekea.github.io/active-matter-lab/ (rebuilt and deployed from `main` by `.github/workflows/pages.yml`; Pages source must be set to "GitHub Actions").


The app opens on a plain-language "Start here" page. Each mode then has numbered experiments that say what to watch for and report live whether it has happened; the wording lives in `src/guide.js`.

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

## Physical units

Each mode has a material panel that converts the dimensionless model to SI through quantities an experiment measures (`src/units.js`); the HUD then shows time, box size and pattern sizes in those units.

| Mode | Inputs | Mapping |
|---|---|---|
| MIPS | particle diameter, swim speed (water, 25 °C) | Stokes–Einstein gives D_r, D_t, hence Pe; length = diameter, time = diameter / speed |
| Cahn–Hilliard | interface width ξ, interdiffusion coefficient D | length = ξ, time = ξ²/D; reports Cahn's spinodal wavelength and e-folding time |
| Active nematic | active length √(K/\|α\|), rms flow speed | lengths from the active length; time by matching the model's current rms flow speed |
| Kuramoto | oscillator period, coupling rate ÷ frequency | time = 1 / coupling rate |

Only the colloid panel derives model parameters from first principles. The alloy and nematic defaults are order-of-magnitude choices (few-nm Fe–Cr decomposition over hours at 500 °C; flow of a few µm/s in microtubule films), not fitted values.

## References

- Buttinoni et al., Phys. Rev. Lett. 110, 238301 (2013), doi:10.1103/PhysRevLett.110.238301
- Palacci et al., Science 339, 936 (2013), doi:10.1126/science.1230020
- Saha, Agudo-Canalejo, Golestanian, Phys. Rev. X 10, 041009 (2020), doi:10.1103/PhysRevX.10.041009
- You, Baskaran, Marchetti, PNAS 117, 19767 (2020), doi:10.1073/pnas.2010318117
- Lifshitz, Slyozov, J. Phys. Chem. Solids 19, 35 (1961), doi:10.1016/0022-3697(61)90054-3
- Xu et al., Metall. Mater. Trans. A 47, 5942 (2016), doi:10.1007/s11661-016-3800-4 (Fe–Cr aged at 500 °C)
- Sanchez et al., Nature 491, 431 (2012), doi:10.1038/nature11591
- Giomi, Phys. Rev. X 5, 031003 (2015), doi:10.1103/PhysRevX.5.031003
- Abrams, Strogatz, Phys. Rev. Lett. 93, 174102 (2004), doi:10.1103/PhysRevLett.93.174102
- Tinsley et al., Nat. Phys. 8, 662 (2012), doi:10.1038/nphys2371
- Hagerstrom et al., Nat. Phys. 8, 658 (2012), doi:10.1038/nphys2372
- Martens et al., PNAS 110, 10563 (2013), doi:10.1073/pnas.1302880110
