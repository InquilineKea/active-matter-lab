// Simulation worker: owns the model, steps it in time-boxed batches, and posts frames and statistics.
import { MODELS } from './models/index.js';
import { Lyapunov } from './lyapunov.js';
import { runAll } from './verify.js';

let model = null, mode = null, ly = null, running = false, cap = Infinity, gen = 0;
let lastFrame = 0, lastStats = 0, rate = 0, c0 = null;
const CHUNK = { mips: 2, nrch: 1, nematic: 1, kuramoto: 4 };

function postFrame() {
  const f = model.frame(), tr = [];
  if (f.fields) for (const a of Object.values(f.fields)) tr.push(a.buffer);
  for (const k of ['pos', 'col', 'phase', 'local']) if (f[k]) tr.push(f[k].buffer);
  self.postMessage({ type: 'frame', gen, frame: f, t: model.t, steps: model.steps, rate }, tr);
  lastFrame = performance.now();
}
function postStats() {
  const stats = model.stats(), conserved = model.conserved();
  if (!c0) c0 = conserved;
  for (const v of Object.values(stats)) if (typeof v === 'number' && !Number.isFinite(v)) { running = false; self.postMessage({ type: 'error', gen, message: 'The simulation diverged. Lower the time step and reset.' }); return; }
  const spectrum = model.spectrum ? Array.from(model.spectrum(mode === 'nematic' ? 1 : 0)) : null;
  self.postMessage({ type: 'stats', gen, t: model.t, steps: model.steps, stats, conserved, conserved0: c0, spectrum, lyap: ly ? { value: ly.value, last: ly.last, T: ly.T } : null });
  lastStats = performance.now();
}
const BURN = { mips: 2, nrch: 20, nematic: 10, kuramoto: 50 }; // model time before the Lyapunov average starts
function advance(n) { model.step(n); if (ly) { ly.advance(model, n); if (!ly.burned && ly.T >= BURN[mode]) { ly.reset(); ly.burned = true; } } }
function tick(g) {
  if (!running || g !== gen) return;
  const t0 = performance.now(), ch = CHUNK[mode]; let n = 0;
  try {
    do { advance(ch); n += ch; } while (performance.now() - t0 < 14 && n < cap);
  } catch (e) { running = false; self.postMessage({ type: 'error', gen, message: String(e.message || e) }); return; }
  const el = performance.now() - t0; rate = 0.8 * rate + 0.2 * ((n / Math.max(el, 16)) * 1000);
  if (t0 - lastFrame > 30) postFrame();
  if (t0 - lastStats > 120) postStats();
  setTimeout(() => tick(g), Math.max(0, 16 - el));
}

self.onmessage = ({ data }) => {
  const d = data;
  try {
    if (d.type === 'init') {
      gen = d.gen; mode = d.mode; model = new MODELS[mode]({ ...d.params }, d.seed); cap = d.cap || Infinity; c0 = null; rate = 0;
      ly = d.lyap ? new Lyapunov(model) : null;
      model.stats(); postFrame(); postStats();
      if (running) tick(gen);
    } else if (d.type === 'set') { model.set(d.params); if (ly) ly.shadow.set(d.params); }
    else if (d.type === 'cap') cap = d.cap || Infinity;
    else if (d.type === 'run') { const was = running; running = d.on; if (running && !was) tick(gen); else if (was && !running && model) { postFrame(); postStats(); } } // show the state the model actually stopped in
    else if (d.type === 'step') { advance(d.n); postFrame(); postStats(); }
    else if (d.type === 'lyap') { ly = d.on ? new Lyapunov(model) : null; }
    else if (d.type === 'verify') { runAll((group, results) => self.postMessage({ type: 'verify', group, results })); self.postMessage({ type: 'verifyDone' }); }
  } catch (e) { running = false; self.postMessage({ type: 'error', gen, message: String(e.message || e) }); }
};
