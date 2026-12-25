import { MODELS, defaults } from './models/index.js';
import { Renderer } from './render.js';
import { el, select, slider, check, chartBox, drawChart } from './ui.js';
import { family, summary, pseudospectrum, eig2, nrchJ, nematicJ, kuramotoRates } from './linear.js';

const $ = (id) => document.getElementById(id);
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const renderer = new Renderer($('gl'), $('c2d'));
const CAP = { mips: 0, nrch: 0, nematic: 0, kuramoto: 8 };
const SEED = { mips: 1, nrch: 1, nematic: 1, kuramoto: 2 };
const S = { mode: null, M: null, p: null, view: null, running: true, lyap: true, gen: 0, hist: null, charts: [], prevSpec: null, rates: null, seed: 1, cap: 0, last: null };
window.__lab = S;

const fmt = (v, d = 4) => (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(2) : Number(v.toPrecision(d)).toString());
const legend = (keys) => Object.values(keys).map(([l, c]) => `<i style="background:${c}"></i>${l}`).join('');

function init() {
  S.gen++; S.hist = { t: [], lyap: [], lyapLast: [] }; S.prevSpec = null; S.rates = null; S.last = null; $('err').textContent = '';
  renderer.clearHistory();
  worker.postMessage({ type: 'init', gen: S.gen, mode: S.mode, params: S.p, seed: S.seed, lyap: S.lyap, cap: S.cap });
  worker.postMessage({ type: 'run', on: S.running });
  linearPanels(); if (S.matRefresh) S.matRefresh();
}
function setParam(k, v) {
  S.p[k] = v;
  if (S.M.params[k].reinit) init(); else { worker.postMessage({ type: 'set', params: { [k]: v } }); S.prevSpec = null; linearPanels(); if (S.matRefresh) S.matRefresh(); }
}

function build(mode) {
  S.matRefresh = null; S.mode = mode; S.M = MODELS[mode]; S.p = defaults(S.M); S.view = Object.keys(S.M.views)[0]; S.cap = CAP[mode]; S.seed = SEED[mode];
  const c = $('controls'); c.innerHTML = '';
  c.append(el('h3', {}, 'Scenario'));
  const names = Object.keys(S.M.presets);
  select(c, 'Preset', Object.fromEntries(names.map((n) => [n, n])), names[0], (n) => { S.p = { ...defaults(S.M), ...S.M.presets[n] }; controls(); init(); });
  c.append(el('div', { id: 'params' }));
  if (mode === 'mips') material(c);
  c.append(el('h3', {}, 'Run'));
  const run = el('button', { class: 'on', onclick: () => { S.running = !S.running; run.textContent = S.running ? 'Pause' : 'Run'; run.classList.toggle('on', S.running); worker.postMessage({ type: 'run', on: S.running }); } }, 'Pause');
  S.running = true;
  c.append(el('div', { class: 'btns' }, run, el('button', { onclick: () => worker.postMessage({ type: 'step', n: mode === 'kuramoto' ? 4 : 1 }) }, 'Step'), el('button', { onclick: init }, 'Reset'), el('button', { onclick: () => { S.seed++; init(); } }, 'New seed')));
  slider(c, 'Steps per frame (0 = as fast as possible)', { min: 0, max: 64, step: 1, value: S.cap }, (v) => { S.cap = v; worker.postMessage({ type: 'cap', cap: v }); });
  if (Object.keys(S.M.views).length > 1) select(c, 'Colour by', S.M.views, S.view, (v) => { S.view = v; $('legend').innerHTML = VIEWNOTE[v]; if (renderer.last) renderer.draw(renderer.last[0], v); });
  check(c, 'Track largest Lyapunov exponent (doubles the cost)', S.lyap, (v) => { S.lyap = v; S.hist.lyap.fill(NaN); S.hist.lyapLast.fill(NaN); worker.postMessage({ type: 'lyap', on: v }); });
  c.append(el('div', { class: 'err', id: 'err' }), el('h3', {}, 'Laboratory systems'), el('div', { class: 'note', id: 'note' }));
  $('note').innerHTML = SYSTEMS[mode];
  controls();
  const r = $('charts'); r.innerHTML = ''; S.charts = [];
  for (const ch of S.M.charts) { const b = chartBox(r, ch.title); b.setNote(legend(ch.keys)); S.charts.push({ ...ch, cv: b.cv }); }
  S.lyapBox = chartBox(r, 'Largest Lyapunov exponent');
  if (mode === 'mips') { S.histBox = chartBox(r, 'Local packing-fraction distribution'); S.grBox = chartBox(r, 'Radial distribution function g(r)'); S.grBox.setNote('peaks at 1, √3, 2 diameters mark triangular packing'); }
  if (mode === 'nrch') { S.skBox = chartBox(r, 'Structure factor S(k) of φ₁ (what small-angle scattering measures)'); S.coBox = chartBox(r, 'Coarsening: domain size 2π/⟨k⟩ against time (log–log)'); }
  if (mode === 'nrch' || mode === 'nematic') {
    S.dispBox = chartBox(r, 'Dispersion relation about the uniform state');
    S.psBox = chartBox(r, 'Pseudospectrum of the linear operator'); S.psBox.cv.classList.add('tall');
  }
  if (mode === 'kuramoto') S.dispBox = chartBox(r, 'Decay rates about synchrony, λₘ');
  $('legend').innerHTML = VIEWNOTE[S.view] || { mips: '<b>Each disc is a self-propelled particle.</b> Yellow: six neighbours (dense phase); blue: none (gas).', nrch: '<b>Field φ₁ or φ₂.</b> Orange positive, blue negative. With α above the exceptional point the pattern travels.', nematic: '<b>Hue is the director angle,</b> brightness the order S. Dark points are ±½ defects.', kuramoto: '<b>Chimera:</b> identical oscillators split into a phase-locked group and a drifting group.' }[mode];
  init();
}
function controls() {
  const box = $('params'); box.innerHTML = ''; box.append(el('h3', {}, 'Parameters'));
  for (const [k, d] of Object.entries(S.M.params)) {
    if (d.options) select(box, d.label, Object.fromEntries(d.options.map((o) => [o, String(o)])), String(S.p[k]), (v) => setParam(k, typeof d.value === 'number' ? Number(v) : v));
    else slider(box, d.label, { min: d.min, max: d.max, step: d.step, value: S.p[k], fmt: (v) => ' ' + v }, (v) => setParam(k, v));
  }
}

// analytic linear-stability panels (recomputed when parameters change)
function linearPanels() {
  const p = S.p;
  if (S.mode === 'kuramoto') { S.lin = { rates: kuramotoRates(p) }; S.dispBox.setNote('<i style="background:#58a6ff"></i>analytic, m = 0…8'); return drawDisp(); }
  if (S.mode !== 'nrch' && S.mode !== 'nematic') { S.lin = null; return; }
  const fam = family(S.mode, p), sm = summary(fam), ks = [], dk = (2 * Math.PI) / p.n;
  for (let i = 1; i < p.n / 3; i++) ks.push(i * dk);
  const J = S.mode === 'nrch' ? [(k) => nrchJ(p, k * k)] : [(k) => nematicJ(p, k, 0), (k) => nematicJ(p, 0, k)];
  S.lin = { ks, curves: J.map((f) => ks.map((k) => eig2(f(k)))), sm };
  const ymax = Math.max(0.3, ...fam.map((f) => Math.abs(eig2(f.J).im[0]))) * 1.25, x1 = Math.max(0.3, sm.numericalAbscissa * 1.15, sm.spectralAbscissa + 0.2);
  const box = { x0: -1.2 * x1 - 0.4, x1, y0: -ymax, y1: ymax }, nx = 132, ny = 84;
  drawPseudo(S.psBox.cv, pseudospectrum(fam, box, nx, ny), box, nx, ny, fam);
  S.psBox.setNote(`spectral abscissa <b>${fmt(sm.spectralAbscissa, 3)}</b>, numerical abscissa <b>${fmt(sm.numericalAbscissa, 3)}</b>, ${Math.round(100 * sm.complexFraction)}% of modes oscillatory`);
  S.dispBox.setNote(S.mode === 'nrch' ? '<i style="background:#58a6ff"></i>Re λ <i style="background:#ffb000"></i>|Im λ| <i style="background:#ff5c5c"></i>measured live (matches only while amplitudes are small)' : '<i style="background:#58a6ff"></i>k ∥ director (bend) <i style="background:#3ddc84"></i>k ⟂ director (splay) <i style="background:#ff5c5c"></i>measured, shell average');
  drawDisp();
}
function drawDisp() {
  const L = S.lin; if (!L) return;
  if (S.mode === 'kuramoto') return drawChart(S.dispBox.cv, { series: [{ x: L.rates.map((_, m) => m), y: L.rates, color: '#58a6ff', pts: true }, { x: [0, 8], y: [0, 0], color: '#8b96a5', dash: [3, 3] }], yr: [1.15 * Math.min(-0.01, ...L.rates), 0.1 * Math.max(0.01, -Math.min(...L.rates))], xlabel: 'mode m' });
  const series = [{ x: [L.ks[0], L.ks[L.ks.length - 1]], y: [0, 0], color: '#8b96a5', dash: [3, 3], width: 1 }];
  const top = Math.max(0.05, ...L.curves.flatMap((c) => c.map((e) => e.re[0])));
  L.curves.forEach((c, i) => {
    series.push({ x: L.ks, y: c.map((e) => e.re[0]), color: i ? '#3ddc84' : '#58a6ff' });
    if (S.mode === 'nrch') { series.push({ x: L.ks, y: c.map((e) => e.re[1]), color: '#58a6ff', dash: [4, 3], width: 1 }); series.push({ x: L.ks, y: c.map((e) => Math.abs(e.im[0])), color: '#ffb000', width: 1.2 }); }
  });
  if (S.rates) series.push({ x: S.rates.k, y: S.rates.r, color: '#ff5c5c', pts: true });
  drawChart(S.dispBox.cv, { series, yr: [-1.2 * top, 1.25 * top], xr: [0, L.ks[L.ks.length - 1]], xlabel: 'wavenumber k' });
}
function drawPseudo(cv, data, box, nx, ny, fam) {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext('2d'), img = new ImageData(nx, ny), o = img.data;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = Math.floor(data[(ny - 1 - j) * nx + i] * 2) / 2, t = Math.max(0, Math.min(1, (v + 3) / 3)), k = 4 * (j * nx + i); // bands of half a decade from 1e-3 to 1
    o[k] = 255 * (0.95 - 0.85 * t); o[k + 1] = 255 * (0.75 - 0.62 * t); o[k + 2] = 255 * (0.25 + 0.05 * t); o[k + 3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = nx; tmp.height = ny; tmp.getContext('2d').putImageData(img, 0, 0);
  c.imageSmoothingEnabled = false; c.drawImage(tmp, 0, 0, cv.width, cv.height);
  const px = (x) => ((x - box.x0) / (box.x1 - box.x0)) * cv.width, py = (y) => (1 - (y - box.y0) / (box.y1 - box.y0)) * cv.height;
  c.strokeStyle = '#ffffffaa'; c.lineWidth = dpr; c.setLineDash([4 * dpr, 3 * dpr]); c.beginPath(); c.moveTo(px(0), 0); c.lineTo(px(0), cv.height); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#0b0d10';
  for (const f of fam) { const e = eig2(f.J); for (let s = 0; s < 2; s++) c.fillRect(px(e.re[s]) - dpr, py(e.im[s]) - dpr, 2 * dpr, 2 * dpr); }
  c.fillStyle = '#fff'; c.font = `${10 * dpr}px system-ui`;
  c.fillText(`Re λ: ${fmt(box.x0, 2)} … ${fmt(box.x1, 2)}   Im λ: ±${fmt(box.y1, 2)}`, 6 * dpr, cv.height - 6 * dpr);
  c.fillText('bright: ‖(z − J)⁻¹‖ ≥ 1000   dots: eigenvalues   dashed: Re λ = 0', 6 * dpr, 12 * dpr);
}

function onStats(d) {
  const h = S.hist; h.t.push(d.t);
  for (const [k, v] of Object.entries(d.stats)) if (typeof v === 'number' || v === null) (h[k] ||= []).push(v ?? NaN);
  h.lyap.push(d.lyap ? d.lyap.value : NaN); h.lyapLast.push(d.lyap ? d.lyap.last : NaN);
  if (h.t.length > 3000) for (const a of Object.values(h)) a.splice(0, 1000);
  for (const ch of S.charts) drawChart(ch.cv, { series: Object.entries(ch.keys).map(([k, [, color]]) => ({ x: h.t, y: h[k] || [], color })), yr: ch.yr, xlabel: 'time' });
  drawChart(S.lyapBox.cv, { series: [{ x: h.t, y: h.lyapLast, color: '#39424e', width: 1 }, { x: h.t, y: h.lyap, color: '#ff5c5c' }, { x: [h.t[0], d.t], y: [0, 0], color: '#8b96a5', dash: [3, 3], width: 1 }], xlabel: 'time' });
  S.lyapBox.setNote(d.lyap ? `running mean <b>${fmt(d.lyap.value, 3)}</b> per unit time (grey: instantaneous)` : 'off');
  if (S.histBox && d.stats.hist) drawChart(S.histBox.cv, { series: [{ x: Array.from(d.stats.hist, (_, i) => 0.05 * (i + 0.5)), y: Array.from(d.stats.hist), color: '#58a6ff' }, { x: [S.p.phi, S.p.phi], y: [0, Math.max(...d.stats.hist)], color: '#8b96a5', dash: [3, 3] }], xlabel: 'local packing fraction (dashed: mean)' });
  if (S.grBox && d.stats.gr) drawChart(S.grBox.cv, { series: [{ x: d.stats.gr.r, y: d.stats.gr.g, color: '#58a6ff' }, { x: [0, 4], y: [1, 1], color: '#8b96a5', dash: [3, 3], width: 1 }], xr: [0, d.stats.gr.r[79] + 0.025], xlabel: 'r / particle diameter' });
  if (S.skBox && d.spectrum && S.lin) drawChart(S.skBox.cv, { series: [{ x: S.lin.ks, y: d.spectrum.slice(1, S.lin.ks.length + 1).map((v) => v * S.p.n * S.p.n), color: '#58a6ff' }], vlines: 3 * S.p.m1 * S.p.m1 < 1 ? [{ x: Math.sqrt((1 - 3 * S.p.m1 * S.p.m1) / (2 * S.p.kappa)), color: '#8b96a5', label: S.p.chi || S.p.alpha ? 'fastest mode of φ₁ if uncoupled' : 'Cahn fastest mode' }] : [], xr: [0, 1.6], xlabel: 'wavenumber k' });
  if (S.coBox && h.len) {
    const lt = [], ll = []; for (let i = 0; i < h.t.length; i++) if (h.t[i] > 1 && h.len[i] > 0) { lt.push(Math.log10(h.t[i])); ll.push(Math.log10(h.len[i])); }
    const series = [{ x: lt, y: ll, color: '#d2a8ff' }]; let note = 'exponent estimate appears once t > 60';
    if (d.t > 60) { // least-squares slope over the last factor of 3 in time
      const lo = Math.log10(d.t / 3); let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let i = 0; i < lt.length; i++) if (lt[i] >= lo) { n++; sx += lt[i]; sy += ll[i]; sxx += lt[i] * lt[i]; sxy += lt[i] * ll[i]; }
      const b = (n * sxy - sx * sy) / (n * sxx - sx * sx), xe = lt[lt.length - 1], ye = ll[ll.length - 1];
      series.push({ x: [lo, xe], y: [ye - (xe - lo) / 3, ye], color: '#8b96a5', dash: [4, 3], width: 1 });
      note = `running estimate of the growth exponent over the last factor of 3 in time: <b>${fmt(b, 2)}</b>. Dashed: t^⅓ (Lifshitz–Slyozov), approached only late (t ≳ 1000) and only for α = 0`;
    }
    S.coBox.setNote(note); drawChart(S.coBox.cv, { series, xlabel: 'log₁₀ time' });
  }
  if (d.spectrum && S.lin && S.lin.ks) {
    if (S.prevSpec && d.t > S.prevSpec.t) {
      const dt = d.t - S.prevSpec.t, k = [], r = [];
      for (let b = 1; b < d.spectrum.length && b <= S.lin.ks.length; b++) if (d.spectrum[b] > 0 && S.prevSpec.s[b] > 0) { k.push(S.lin.ks[b - 1]); r.push(Math.log(d.spectrum[b] / S.prevSpec.s[b]) / (2 * dt)); }
      S.rates = { k, r }; drawDisp();
    }
    if (!S.prevSpec || d.t - S.prevSpec.t > 0.5 || d.t < S.prevSpec.t) S.prevSpec = { t: d.t, s: d.spectrum };
  }
  S.last = d; hud();
}
function hud(rate) {
  const d = S.last; if (!d) return;
  if (rate !== undefined) S.rate = rate;
  if (!S.running) S.rate = 0;
  const lines = [`<b>${S.M.title}</b>`, `t ${d.t.toFixed(2)}   step ${d.steps}   ${Math.round(S.rate || 0)} steps/s`];
  const labels = Object.assign({}, ...S.M.charts.map((c) => c.keys));
  const items = Object.entries(d.stats).filter(([k, v]) => typeof v === 'number' && labels[k]).map(([k, v]) => `${labels[k][0]} ${fmt(v, 3)}`);
  for (let i = 0; i < items.length; i += 3) lines.push(items.slice(i, i + 3).join('   '));
  for (const [k, v] of Object.entries(d.conserved)) { const dr = v - d.conserved0[k]; lines.push(`${k} ${fmt(v, 6)}  (drift ${dr === 0 ? '0' : dr.toExponential(1)})`); }
  if (d.lyap) lines.push(`largest Lyapunov exponent ${fmt(d.lyap.value, 3)}  (averaged over t = ${d.lyap.T.toFixed(0)})`);
  if (S.lin && S.lin.sm) lines.push(`linear growth: fastest ${fmt(S.lin.sm.spectralAbscissa, 3)} at k = ${fmt(S.lin.sm.fastest.k, 3)}; transient bound ${fmt(S.lin.sm.numericalAbscissa, 3)}`);
  $('hud').innerHTML = lines.join('\n');
}

worker.onmessage = ({ data: d }) => {
  if (d.type === 'verify' || d.type === 'verifyDone') return onVerify(d);
  if (d.gen !== S.gen) return;
  if (d.type === 'frame') { renderer.draw(d.frame, S.view); hud(d.rate); }
  else if (d.type === 'stats') onStats(d);
  else if (d.type === 'error') $('err').textContent = d.message;
};

// Stokes-Einstein mapping from a real colloid to the model's dimensionless numbers (sphere in water at 25 C)
function material(c) {
  const m = (S.mat = { d: 2, v: 10 }), kT = 1.380649e-23 * 298.15, eta = 0.89e-3;
  c.append(el('h3', {}, 'Material: colloid in water, 25 °C'));
  const out = el('div', { class: 'note' });
  const apply = (push) => {
    const d = m.d * 1e-6, v = m.v * 1e-6, Dr = kT / (Math.PI * eta * d ** 3), Dt = kT / (3 * Math.PI * eta * d);
    const Pe = v / (d * Dr), DtM = Dt / (d * v), PeS = Math.round(Math.min(200, Math.max(1, Pe))), DtS = Math.round(Math.min(0.2, DtM) / 0.005) * 0.005;
    if (push) { Object.assign(S.p, { v0: 1, Pe: PeS, Dt: DtS }); worker.postMessage({ type: 'set', params: { v0: 1, Pe: PeS, Dt: DtS } }); controls(); }
    const on = S.p.v0 === 1 && S.p.Pe === PeS && Math.abs(S.p.Dt - DtS) < 1e-9;
    out.innerHTML = `Stokes–Einstein: D<sub>r</sub> = ${fmt(Dr, 3)} s⁻¹, D<sub>t</sub> = ${fmt(Dt * 1e12, 3)} µm²/s → Pe = <b>${fmt(Pe, 3)}</b>, D<sub>t</sub> = ${fmt(DtM, 2)} in model units. One model time unit = ${fmt(m.d / m.v, 2)} s; box side = ${fmt(Math.sqrt((S.p.N * Math.PI) / (4 * S.p.phi)) * m.d, 3)} µm.` + (Pe > 200 || Pe < 1 || DtM > 0.2 ? ' <b>Outside the slider range; clamped.</b>' : '') + (on ? ' <b>Applied to the simulation.</b>' : ` <b>Not applied:</b> the simulation is running with v₀ = ${S.p.v0}, Pe = ${S.p.Pe}, D<sub>t</sub> = ${S.p.Dt}. Move a slider here to apply this colloid.`);
  };
  S.matRefresh = () => apply(false);
  slider(c, 'particle diameter (µm)', { min: 0.5, max: 5, step: 0.1, value: m.d, fmt: (v) => ' ' + v }, (v) => { m.d = v; apply(true); });
  slider(c, 'swim speed (µm/s)', { min: 1, max: 50, step: 1, value: m.v, fmt: (v) => ' ' + v }, (v) => { m.v = v; apply(true); });
  c.append(out); apply(false);
}
const SYSTEMS = {
  mips: 'Self-propelled Janus colloids: carbon-capped silica in water–lutidine under light (Buttinoni et al., PRL 2013) and light-activated haematite "living crystals" (Palacci et al., Science 2013). The clusters are polycrystalline: colour by ψ₆ to see grains and grain boundaries. The model keeps only propulsion, rotational diffusion and soft repulsion; no hydrodynamic or phoretic interactions.',
  nrch: 'With α = 0 this is the Cahn–Hilliard model of spinodal decomposition in binary alloys (e.g. Fe–Cr), polymer blends and glasses; S(k) is the small-angle scattering ring, and late-stage coarsening follows t^⅓. With α ≠ 0 it describes mixtures whose species chase each other, e.g. catalytically active colloids (Saha et al., PRX 2020; You et al., PNAS 2020). Units are dimensionless: lengths in interface widths.',
  nematic: 'Microtubule–kinesin films at an oil–water interface (Sanchez et al., Nature 2012), bacteria in lyotropic liquid crystals, and epithelial cell layers. K is the Frank elastic constant in the one-constant approximation; the crossed-polariser view shows the schlieren texture a polarising microscope would record, with two dark brushes meeting at each ±½ disclination.',
  kuramoto: 'Chimera states have been observed in coupled Belousov–Zhabotinsky chemical oscillators (Tinsley et al., Nature Physics 2012), optical coupled-map lattices (Hagerstrom et al., 2012) and coupled metronomes (Martens et al., PNAS 2013). The phase model is the weak-coupling limit of such oscillator arrays.',
};
const VIEWNOTE = {
  psi6: '<b>Crystal grains.</b> Hue is the local lattice orientation (argument of ψ₆); grey particles are disordered (gas or grain boundary).',
  nb: '<b>Each disc is a self-propelled particle.</b> Yellow: six neighbours (dense phase); blue: none (gas).',
  theta: '<b>Hue is the swimming direction.</b> Particles at a cluster surface point inward.',
  S: '<b>Scalar order S.</b> Bright: ordered (S ≈ 1); dark spots are defect cores.',
  vort: '<b>Flow vorticity.</b> Orange anticlockwise, blue clockwise.',
  phi1: '<b>Field φ₁.</b> Orange positive, blue negative. With α above the exceptional point the pattern travels.',
  phi2: '<b>Field φ₂.</b> Orange positive, blue negative. With α above the exceptional point the pattern travels.',
  pol: '<b>Crossed polarisers.</b> Bright where the director is at 45° to the polarisers; two dark brushes meet at each ±½ defect.',
  angle: '<b>Hue is the director angle,</b> brightness the order S. Dark points are ±½ defects.',
};

// verification tab
let vbody = null;
function buildVerify() {
  const v = $('verify'); v.innerHTML = '';
  const btn = el('button', { onclick: () => { vbody.innerHTML = ''; btn.disabled = true; $('vstat').textContent = 'Running… (about 20 s; the simulation pauses meanwhile)'; worker.postMessage({ type: 'verify' }); } }, 'Run all checks');
  vbody = el('tbody');
  v.append(el('h2', {}, 'Verification'), el('p', {}, 'Conservation laws and analytic dispersion relations, computed by the same model code that drives the simulations. The same suite runs headlessly with npm test.'),
    el('div', { class: 'btns' }, btn, el('span', { id: 'vstat', class: 'note' })),
    el('table', {}, el('thead', {}, el('tr', {}, ...['Model', 'Check', 'Measured', 'Expected', 'Error', 'Tolerance', 'Result'].map((t) => el('th', {}, t)))), vbody));
  S.vbtn = btn;
}
function onVerify(d) {
  if (d.type === 'verifyDone') { S.vbtn.disabled = false; const rows = [...vbody.querySelectorAll('tr')], bad = rows.filter((r) => r.querySelector('.no')).length; $('vstat').textContent = `${rows.length - bad} of ${rows.length} checks passed`; return; }
  for (const c of d.results) vbody.append(el('tr', {}, el('td', {}, c.group), el('td', {}, c.name), el('td', { class: 'num' }, fmt(c.got, 6)), el('td', { class: 'num' }, fmt(c.want, 6)), el('td', { class: 'num' }, c.err.toExponential(1) + (c.kind === 'rel' ? ' rel' : ' abs')), el('td', { class: 'num' }, String(c.tol)), el('td', { class: c.pass ? 'ok' : 'no' }, c.pass ? 'pass' : 'FAIL')));
}

function show(tab) {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('tab-sim').classList.toggle('on', tab !== 'verify'); $('tab-verify').classList.toggle('on', tab === 'verify');
  if (tab === 'verify') { if (S.running) worker.postMessage({ type: 'run', on: false }); return; }
  build(tab); layout();
}
function layout() { const v = $('view'); renderer.resize(v.clientWidth, v.clientHeight); if (renderer.last) renderer.draw(...renderer.last); }
for (const [id, M] of Object.entries(MODELS)) $('nav').append(el('button', { 'data-tab': id, onclick: () => show(id) }, M.title));
$('nav').append(el('button', { 'data-tab': 'verify', onclick: () => show('verify') }, 'Verification'));
buildVerify();
window.addEventListener('resize', layout);
show(new URLSearchParams(location.search).get('tab') || 'mips');
