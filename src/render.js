// WebGL2 renderer for fields (float texture + colour map) and particles (point sprites); Canvas 2D fallback and ring view.
const VS_QUAD = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv = a * 0.5 + 0.5; gl_Position = vec4(a, 0., 1.); }`;
const FS_FIELD = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D f, g; uniform vec2 rng; uniform int map;
vec3 hue(float h){ return clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }
vec3 seq(float t){ return mix(mix(vec3(.05,.03,.2), vec3(.1,.5,.6), smoothstep(0.,.5,t)), vec3(1.,.9,.3), smoothstep(.5,1.,t)); }
void main(){
  float v = texture(f, uv).r, t = clamp((v - rng.x) / (rng.y - rng.x), 0., 1.);
  vec3 c;
  if (map == 0) { float s = 2. * t - 1.; c = s < 0. ? mix(vec3(.07,.08,.1), vec3(.25,.6,1.), -s) : mix(vec3(.07,.08,.1), vec3(1.,.62,.15), s); }
  else if (map == 1) c = seq(t);
  else if (map == 3) c = vec3(t) * vec3(1., .97, .9);
  else c = hue(t) * clamp(texture(g, uv).r, 0., 1.);
  o = vec4(c, 1.);
}`;
const VS_PTS = `#version 300 es
in vec2 p; in vec4 c; out vec4 vc; uniform float size; void main(){ vc = c; gl_Position = vec4(p * 2. - 1., 0., 1.); gl_PointSize = size; }`;
const FS_PTS = `#version 300 es
precision highp float; in vec4 vc; out vec4 o; uniform int map;
vec3 hue(float h){ return clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }
void main(){
  vec2 d = gl_PointCoord - .5; float r = dot(d, d); if (r > .25) discard;
  vec3 c = map == 0 ? mix(mix(vec3(.2,.35,.8), vec3(.2,.8,.7), clamp(vc.x / 3., 0., 1.)), vec3(1.,.8,.2), clamp((vc.x - 3.) / 3., 0., 1.)) : map == 1 ? hue(fract(vc.y / 6.2831853)) : mix(vec3(.16,.19,.24), hue(fract(vc.w / 6.2831853)), smoothstep(.35, .8, vc.z));
  o = vec4(c * (1. - 1.6 * r), 1.);
}`;

export class Renderer {
  constructor(glCanvas, cv2d) {
    this.glc = glCanvas; this.c2 = cv2d; this.ctx = cv2d.getContext('2d');
    const gl = (this.gl = glCanvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true }));
    this.webgl = !!gl; this.hist = null;
    if (!gl) return;
    const prog = (vs, fs) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); }
      gl.linkProgram(p); return p;
    };
    this.pf = prog(VS_QUAD, FS_FIELD); this.pp = prog(VS_PTS, FS_PTS);
    this.linear = !!gl.getExtension('OES_texture_float_linear');
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.tex = [gl.createTexture(), gl.createTexture()]; this.bp = gl.createBuffer(); this.bc = gl.createBuffer();
    for (const t of this.tex) { gl.bindTexture(gl.TEXTURE_2D, t); const f = this.linear ? gl.LINEAR : gl.NEAREST; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); }
  }
  resize(w, h) {
    const s = Math.max(64, Math.floor(Math.min(w, h))), dpr = window.devicePixelRatio || 1;
    for (const c of [this.glc, this.c2]) { c.style.width = c.style.height = s + 'px'; c.style.left = Math.floor((w - s) / 2) + 'px'; c.style.top = Math.floor((h - s) / 2) + 'px'; if (c.width !== s * dpr) { c.width = c.height = s * dpr; } }
    this.px = s * dpr;
  }
  draw(frame, view) {
    this.last = [frame, view];
    const use2d = frame.kind === 'ring' || !this.webgl;
    this.glc.style.display = use2d ? 'none' : 'block'; this.c2.style.display = use2d ? 'block' : 'none';
    if (frame.kind === 'ring') return this.ring(frame);
    if (!this.webgl) return frame.kind === 'field' ? this.field2d(frame, view) : this.pts2d(frame, view);
    const gl = this.gl; gl.viewport(0, 0, this.px, this.px); gl.clearColor(0.055, 0.067, 0.086, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (frame.kind === 'field') {
      const up = (unit, data) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.tex[unit]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, frame.n, frame.n, 0, gl.RED, gl.FLOAT, data); };
      up(0, frame.fields[view]); up(1, frame.fields[(frame.aux || {})[view] || view]);
      { const fl = this.linear && frame.maps[view] !== 'director' ? gl.LINEAR : gl.NEAREST; gl.activeTexture(gl.TEXTURE0); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fl); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fl); } // an angle cannot be interpolated across its wrap
      gl.useProgram(this.pf);
      gl.uniform1i(gl.getUniformLocation(this.pf, 'f'), 0); gl.uniform1i(gl.getUniformLocation(this.pf, 'g'), 1);
      gl.uniform2fv(gl.getUniformLocation(this.pf, 'rng'), frame.range[view]);
      gl.uniform1i(gl.getUniformLocation(this.pf, 'map'), { diverging: 0, sequential: 1, director: 2, grey: 3 }[frame.maps[view]]);
      const a = gl.getAttribLocation(this.pf, 'a'); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      gl.useProgram(this.pp);
      const bind = (buf, name, data, sz = 2) => { const l = gl.getAttribLocation(this.pp, name); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 0, 0); };
      bind(this.bp, 'p', frame.pos); bind(this.bc, 'c', frame.col, 4);
      gl.uniform1f(gl.getUniformLocation(this.pp, 'size'), Math.max(1.5, this.px / frame.L)); gl.uniform1i(gl.getUniformLocation(this.pp, 'map'), { nb: 0, theta: 1, psi6: 2 }[view]);
      gl.drawArrays(gl.POINTS, 0, frame.N);
    }
  }
  field2d(frame, view) {
    const n = frame.n, d = frame.fields[view], [lo, hi] = frame.range[view], img = new ImageData(n, n), o = img.data, map = frame.maps[view];
    if (map !== 'diverging') { // grey ramp for intensities; hue for the director angle
      const aux = map === 'director' && frame.aux && frame.fields[frame.aux[view]];
      for (let q = 0; q < n * n; q++) { const t = Math.max(0, Math.min(1, (d[q] - lo) / (hi - lo))), k = 4 * ((n - 1 - ((q / n) | 0)) * n + (q % n)), br = aux ? Math.max(0, Math.min(1, aux[q])) : 1; for (let ch = 0; ch < 3; ch++) o[k + ch] = map === 'director' ? 255 * br * Math.min(1, Math.max(0, Math.abs(((t * 6 + [0, 4, 2][ch]) % 6) - 3) - 1)) : 255 * t; o[k + 3] = 255; }
    } else
    for (let q = 0; q < n * n; q++) { const s = Math.max(-1, Math.min(1, (2 * (d[q] - lo)) / (hi - lo) - 1)), j = n - 1 - ((q / n) | 0), k = 4 * (j * n + (q % n)); o[k] = s > 0 ? 18 + 237 * s : 18 + 46 * -s; o[k + 1] = s > 0 ? 20 + 138 * s : 20 + 133 * -s; o[k + 2] = s > 0 ? 26 + 12 * s : 26 + 229 * -s; o[k + 3] = 255; }
    const t = (this.tmp ||= document.createElement('canvas')); t.width = t.height = n; t.getContext('2d').putImageData(img, 0, 0);
    this.ctx.imageSmoothingEnabled = false; this.ctx.drawImage(t, 0, 0, this.px, this.px);
  }
  pts2d(frame, view) {
    const c = this.ctx, s = this.px, r = Math.max(1, s / frame.L / 2); c.fillStyle = '#0e1116'; c.fillRect(0, 0, s, s);
    for (let i = 0; i < frame.N; i++) { c.fillStyle = view === 'theta' ? `hsl(${(frame.col[4 * i + 1] * 57.29578) % 360},90%,55%)` : view === 'psi6' ? (frame.col[4 * i + 2] > 0.55 ? `hsl(${((frame.col[4 * i + 3] * 57.29578) + 360) % 360},90%,55%)` : '#3a424e') : frame.col[4 * i] >= 4 ? '#ffcc33' : '#3a6fd8'; c.fillRect(frame.pos[2 * i] * s - r, (1 - frame.pos[2 * i + 1]) * s - r, 2 * r, 2 * r); }
  }
  // top: phase against position; bottom: space-time raster, newest row at the bottom
  ring(frame) {
    const c = this.ctx, s = this.px, N = frame.N, H = 360, y0 = Math.round(s * 0.16), top = Math.round(s * 0.3), dpr = window.devicePixelRatio || 1;
    if (!this.hist || this.hist.width !== N) { this.hist = document.createElement('canvas'); this.hist.width = N; this.hist.height = H; const h = this.hist.getContext('2d'); h.fillStyle = '#0e1116'; h.fillRect(0, 0, N, H); this.row = h.createImageData(N, 1); }
    const h = this.hist.getContext('2d'); h.drawImage(this.hist, 0, -1);
    const o = this.row.data;
    for (let i = 0; i < N; i++) { const t = frame.phase[i] / (2 * Math.PI) + 0.5, k = 4 * i; for (let ch = 0; ch < 3; ch++) o[k + ch] = 255 * Math.min(1, Math.max(0, Math.abs(((t * 6 + [0, 4, 2][ch]) % 6) - 3) - 1)); o[k + 3] = 255; }
    h.putImageData(this.row, 0, H - 1);
    c.fillStyle = '#0e1116'; c.fillRect(0, 0, s, s);
    c.strokeStyle = '#2a313c'; c.lineWidth = dpr; c.strokeRect(0.5, y0 + 0.5, s - 1, top - 1);
    for (let i = 0; i < N; i++) { c.fillStyle = frame.local[i] > 0.9 ? '#3ddc84' : '#ffb000'; c.fillRect(((i + 0.5) / N) * s - dpr, y0 + top * (0.5 - 0.46 * (frame.phase[i] / Math.PI)) - dpr, 2 * dpr, 2 * dpr); }
    c.fillStyle = '#8b96a5'; c.font = `${11 * dpr}px system-ui`; c.fillText('phase θ(x), −π … π    green: locally coherent, amber: incoherent', 8 * dpr, y0 + 14 * dpr);
    c.imageSmoothingEnabled = false; c.drawImage(this.hist, 0, 0, N, H, 0, y0 + top + 24 * dpr, s, s - y0 - top - 24 * dpr);
    c.fillText('space-time plot (colour = phase), time runs downward', 8 * dpr, y0 + top + 16 * dpr);
  }
  clearHistory() { this.hist = null; }
}
