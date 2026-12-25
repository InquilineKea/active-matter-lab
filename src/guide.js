// Plain-language layer: what each mode shows, why it matters, and experiments that say what to watch for.
const pct = (v) => `${Math.round(100 * v)}%`;

export const INTRO = {
  lead: 'Flocks, living tissue, steel and flashing fireflies have something in common: nobody is in charge. Each unit follows a simple rule about its neighbours, and a large-scale pattern appears anyway. This lab lets you watch four of the best-understood examples happen, change the rules, and see exactly when the pattern appears or breaks.',
  why: 'What makes these four special is that the units burn energy (they swim, push or oscillate), so they do things ordinary materials at rest cannot: clump without attracting, form patterns that never stop moving, stir themselves, and half-synchronise. Understanding when this happens is how people design self-assembling materials and make sense of tissues, bacterial colonies and alloys.',
  how: [
    ['Left', 'Pick an experiment. Each one says what to watch for and reports, live, whether it has happened. The sliders underneath are the rules; change them while it runs.'],
    ['Centre', 'The simulation itself, computed live in your browser.'],
    ['Right', 'Measurements of the pattern over time, each with a line saying what it tells you.'],
  ],
};

export const GUIDE = {
  mips: {
    name: 'Swimmers that clump',
    question: 'Can particles that only push each other away still form clusters?',
    what: 'Each disc swims in its own direction, which slowly wanders. Discs never attract; they only bump. Yet swimmers that collide head-on block each other, more pile in behind before they can turn away, and a dense cluster grows out of a thin gas.',
    why: 'This is how swimming bacteria and light-driven micro-particles gather into "living crystals" without any glue. Stop the swimming and the cluster dissolves, which makes it a material you can switch on and off.',
    experiments: [
      { label: 'Swimmers clump', preset: 'Phase separation (Pe 100, φ 0.55)', watch: 'Within about 10 time units yellow clusters (crowded particles) appear, surrounded by blue gas.' },
      { label: 'Same crowd, swimming off', preset: 'Passive discs (v₀ = 0, thermal)', watch: 'Same number of discs, but they only jiggle. No clusters form: the clumping needs the swimming.' },
      { label: 'Too few swimmers', preset: 'Dilute, high Pe (below binodal)', watch: 'They swim just as fast, but there are too few to trap each other. It stays a gas.' },
      { label: 'Clusters are crystals', preset: 'Phase separation (Pe 100, φ 0.55)', view: 'psi6', watch: 'Colour now shows lattice direction. Each cluster is a patchwork of crystal grains, like a metal.' },
    ],
    verdict: (s, t) => (t < 3 ? 'Just started…' : `${pct(s.dense)} of the discs are in crowded regions. ` + (s.dense > 0.85 ? '<b>Packed throughout</b>: crowded everywhere, with no gas left.' : s.dense > 0.35 ? '<b>Clumped</b> into dense clusters and a gas.' : s.dense < 0.15 ? '<b>No clumping</b>: an even gas.' : 'Partly clustered.')),
    charts: ['Share of discs in crowded regions, and in the single biggest cluster. Rising = clumping.', 'How fast discs actually move compared with their swimming speed. Drops when they are jammed in a cluster.', 'How crystal-like the packing is (1 = perfect triangular lattice).'],
  },
  nrch: {
    name: 'Mixtures that un-mix',
    question: 'What happens when A chases B but B runs away from A?',
    what: 'Two mixed ingredients, shown as orange (more than average) and blue (less). Like oil and water they separate into domains that slowly merge and grow. Add a one-sided interaction, where one ingredient chases the other and the other flees, and the domains never settle: they travel forever.',
    why: 'Without the chase this is how alloys such as stainless steels develop the nanometre-scale structure that hardens and embrittles them. With the chase it is a model for predator–prey-like mixtures of catalytic particles and of proteins that position structures inside cells.',
    experiments: [
      { label: 'Un-mixing, like an alloy', preset: 'Binary alloy: spinodal decomposition (50:50)', watch: 'A fine maze of orange and blue appears, then coarsens: small domains vanish and large ones grow.' },
      { label: 'Droplets instead of a maze', preset: 'Binary alloy: precipitates (30:70, Ostwald ripening)', watch: 'With unequal amounts the minority forms round droplets. Big droplets grow by eating small ones.' },
      { label: 'Add the chase: waves', preset: 'Travelling waves (α > χ)', watch: 'Stripes form and then keep moving. Nothing pushes them; the chase alone drives the motion.' },
      { label: 'Right at the threshold', preset: 'Near exceptional point', watch: 'Chase and attraction almost balance. Watch whether the pattern travels or freezes.' },
    ],
    verdict: (s) => (s.var1 < 0.01 && s.var2 < 0.01 ? 'Still almost evenly mixed; the pattern is growing.' : (Math.abs(s.omega) > 0.05 ? '<b>Un-mixed and travelling.</b> The pattern keeps moving.' : '<b>Un-mixed and static.</b> Domains only grow.') + ` Typical domain size ${s.len ? s.len.toFixed(1) : '–'}.`),
    charts: ['How strongly each ingredient has separated (0 = evenly mixed).', 'How fast the pattern is moving. Zero for an ordinary mixture; non-zero only with the chase.', 'Energy stored in the mixture. An ordinary mixture can only lower it; a chasing one need not.'],
  },
  nematic: {
    name: 'A liquid crystal that stirs itself',
    question: 'What if every rod in a liquid crystal pushed on the fluid around it?',
    what: 'A film of aligned rod-like units, as in a display, where colour shows the direction they point. Here each rod also pushes fluid along its length. A perfectly aligned film is then unstable: it buckles, tears into pairs of defects (the dark points), and the defects move and stir the fluid without end.',
    why: 'This "active turbulence" is seen in films of the protein filaments and motors that move material inside cells, in dense bacteria, and in sheets of skin cells, where defects mark where cells are squeezed out or die.',
    experiments: [
      { label: 'Rods push: turbulence', preset: 'Extensile: bend instability → turbulence', watch: 'The uniform colour ripples, then dark defect points appear in pairs (around t = 10) and wander.' },
      { label: 'See the flow', preset: 'Extensile: bend instability → turbulence', view: 'vort', watch: 'Orange and blue are fluid swirling anticlockwise and clockwise. The rods stir their own fluid.' },
      { label: 'Pushing switched off', preset: 'Passive coarsening (α = 0)', watch: 'Starts disordered. Defects meet, cancel in pairs and the film calms down; nothing flows.' },
      { label: 'Stuck to the surface', preset: 'Friction-screened (stable below threshold)', watch: 'The rods still push, but drag from the surface wins. The film stays aligned and still.' },
    ],
    verdict: (s) => (s.plus + s.minus > 0 ? (s.urms > 1e-3 ? `<b>Self-stirring.</b> ${s.plus + s.minus} defects, fluid moving.` : `${s.plus + s.minus} defects left and no flow: <b>calming down.</b>`) : s.urms > 1e-3 ? 'Aligned but starting to buckle; flow is building.' : '<b>Calm.</b> Aligned, no defects, no flow.'),
    charts: ['How well aligned the rods are (1 = fully), and how fast the fluid moves.', 'Number of defects of each kind. They are always created and destroyed in pairs.', 'Typical distance between defects, compared with the length the theory predicts.', 'Elastic energy stored in bends of the rod pattern.'],
  },
  kuramoto: {
    name: 'Oscillators half in sync',
    question: 'Can identical clocks, wired identically, split into an orderly half and a messy half?',
    what: 'A ring of identical oscillators, each pulled towards the rhythm of its neighbours. You would expect them all to synchronise or all to drift. Instead part of the ring locks together while the rest keeps drifting, indefinitely. That split state is called a chimera.',
    why: 'Partial synchrony like this is seen in chemical oscillators, lasers and coupled metronomes, and is discussed as a picture of sleep in which half the brain stays awake, and of partial blackouts in power grids.',
    experiments: [
      { label: 'Half in sync (chimera)', preset: 'Chimera (Abrams–Strogatz)', watch: 'Top: a smooth arc (in step) next to scattered dots (drifting). Below, the history: smooth band beside speckle.' },
      { label: 'All in sync', preset: 'Full synchrony', watch: 'Change one setting (the delay in the coupling) and every oscillator locks into one rhythm.' },
      { label: 'Start from a random mess', preset: 'Random start', watch: 'No head start this time. See how much of the ring manages to lock together by itself.' },
    ],
    verdict: (s) => `${pct(s.coh)} of the ring is locked in step. ` + (s.coh > 0.95 ? '<b>Fully synchronised.</b>' : s.coh > 0.15 ? '<b>Split:</b> one part in step, the rest drifting.' : '<b>Mostly drifting.</b>'),
    charts: ['How synchronised the whole ring is (1 = perfectly), and the share of oscillators locked in step.', 'How different the oscillators\' speeds are. Zero when all run at one rhythm.'],
  },
};

export const CHARTHELP = {
  lyap: 'Is it chaotic? Above zero means two almost identical starts drift apart, so the detailed motion is unpredictable.',
  hist: 'How crowded the surroundings of each disc are. Two humps = a dense phase and a gas side by side.',
  gr: 'How often two discs sit a given distance apart. Sharp repeated peaks = crystal-like order.',
  sk: 'Which pattern sizes are present; the peak marks the typical domain size. This is what an X-ray or neutron scattering experiment measures.',
  co: 'Domain size against time. A straight line means growth as a power of time, as measured in ageing alloys.',
  disp: 'Theory\'s prediction: which pattern sizes grow (above the dashed line) or die out, starting from the uniform state.',
  ps: 'For specialists: how strongly small disturbances can be amplified before they settle or grow.',
  kdisp: 'How quickly each ripple around perfect synchrony dies away. All below zero = synchrony is stable.',
};
