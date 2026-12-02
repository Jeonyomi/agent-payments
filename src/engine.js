/* ===================================================================
   Particle engine: one WebGL point cloud that re-forms into a new
   shape on every slide. CPU spring simulation, GPU draw.
   Coordinates are stage pixels (1920x1080), origin at stage centre,
   y up, z toward the viewer.
   =================================================================== */
const Engine = (() => {
  'use strict';
  const TAU = Math.PI * 2, F = 2400;
  const N = (() => {
    const c = navigator.hardwareConcurrency || 4;
    const small = Math.min(window.screen.width, window.screen.height) < 700;
    return (small || c <= 4) ? 15000 : 26000;
  })();

  const PAL = {
    white: [0.95, 0.94, 0.90], lime: [0.78, 1.0, 0.24], ember: [1.0, 0.36, 0.14],
    ice: [0.50, 0.86, 1.0], gold: [1.0, 0.80, 0.36], dim: [0.40, 0.44, 0.50], deep: [0.20, 0.30, 0.10]
  };

  let gl = null, canvas = null, prog = null, ok = false;
  let bufPos, bufCol, bufSeed, U = {};
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), tgt = new Float32Array(N * 3), pend = new Float32Array(N * 3);
  const size = new Float32Array(N), sizeT = new Float32Array(N);
  const col = new Float32Array(N * 4), colT = new Float32Array(N * 4);
  const seed = new Float32Array(N * 4), delay = new Float32Array(N), sw = new Uint8Array(N);
  const stiff = new Float32Array(N), dampc = new Float32Array(N);
  const gpuPos = new Float32Array(N * 4);
  const view = { W: 1, H: 1, s: 1, ox: 0, oy: 0, dpr: 1 };

  const cur = { pitch: 0, roll: 0, ox: 0, oy: 0, oz: 0, sx: 0, sy: 0, scale: 1, alpha: 0, size: 1, dof: 0, focus: 0, shimmer: 2, spin: 0, sway: 0, cull: 0 };
  const goal = Object.assign({}, cur, { alpha: 1 });
  let yaw = 0, yawHome = 0;
  const P = {}, Pg = {};                 // eased behaviour params + their goals
  let shape = null, shapeKey = '', def = null, sceneName = '';
  let energy = 0, pending = false, tStart = 0, time = 0, last = 0, colorDirty = 0;
  let drawN = N, slowFrames = 0, running = true;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const M = new Float32Array(9);
  const frameCbs = [];
  const cache = {};

  /* ---------- utilities ---------- */
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function gaussOf(rng) { return function () { let u = 0, v = 0; while (u === 0) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); }; }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function alloc() { return { p: new Float32Array(N * 3), s: new Float32Array(N), c: new Float32Array(N * 4), update: null, apply: null, anchors: null }; }
  function put(o, i, x, y, z, sz, c, a) { const j = i * 3, k = i * 4; o.p[j] = x; o.p[j + 1] = y; o.p[j + 2] = z; o.s[i] = sz; o.c[k] = c[0]; o.c[k + 1] = c[1]; o.c[k + 2] = c[2]; o.c[k + 3] = a; }
  function dust(o, i, rng, a, spread) { const sp = spread || 1; put(o, i, (rng() * 2 - 1) * 1700 * sp, (rng() * 2 - 1) * 1000 * sp, 500 - rng() * 2600, 1.6 + rng() * 2.2, rng() < 0.12 ? PAL.lime : PAL.dim, (a == null ? 0.3 : a) * (0.5 + rng() * 0.5)); }
  function bokeh(o, i, rng, spread) { const sp = spread || 1; const c = rng() < 0.8 ? PAL.lime : PAL.gold; put(o, i, (rng() * 2 - 1) * 1100 * sp, (rng() * 2 - 1) * 640 * sp, (rng() * 2 - 1) * 700, 26 + rng() * 40, c, 0.018 + rng() * 0.026); }

  /* ---------- shapes ---------- */
  const SH = {};

  SH.dust = (rng) => { const o = alloc(); for (let i = 0; i < N; i++) { if (rng() < 0.004) bokeh(o, i, rng, 1.2); else dust(o, i, rng, 0.42); } return o; };

  SH.galaxy = (rng) => {
    const o = alloc(), g = gaussOf(rng), arms = 3;
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng, 1.1); continue; }
      if (u < 0.17) {                       // bulge
        const r = Math.abs(g()) * 62, th = rng() * TAU, y = g() * 34 * Math.exp(-r / 110);
        put(o, i, Math.cos(th) * r, y, Math.sin(th) * r, 2.2 + rng() * 2.6, mix3(PAL.gold, PAL.white, rng()), 0.75);
      } else if (u < 0.86) {                // arms
        const t = Math.pow(rng(), 0.72), r = 50 + t * 560, arm = Math.floor(rng() * arms);
        const th = arm * TAU / arms + r * 0.0098 + g() * (0.17 + 0.16 * (1 - t));
        const y = g() * (9 + 16 * (1 - t));
        const c = rng() < 0.07 ? PAL.ember : mix3(PAL.lime, rng() < 0.3 ? PAL.ice : PAL.white, t * 0.75 + rng() * 0.25);
        put(o, i, Math.cos(th) * r, y, Math.sin(th) * r, 1.8 + rng() * 2.4, c, 0.46 + 0.34 * (1 - t));
      } else if (u < 0.93) {                // scattered halo in the disc
        const r = 120 + rng() * 680, th = rng() * TAU;
        put(o, i, Math.cos(th) * r, g() * 60, Math.sin(th) * r, 1.4 + rng() * 1.8, PAL.dim, 0.3);
      } else dust(o, i, rng, 0.3, 1.3);
    }
    return o;
  };

  function sampleText(str, font, W, H, opts) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = font;
    try { if (opts.stretch) c.fontStretch = opts.stretch; if (opts.ls) c.letterSpacing = opts.ls; } catch (e) { }
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const m = c.measureText(str);
    const asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
    c.fillText(str, W / 2, H / 2 + (asc - desc) / 2);
    const d = c.getImageData(0, 0, W, H).data, fill = [], edge = [];
    const on = (x, y) => d[(y * W + x) * 4] > 128;
    for (let y = 3; y < H - 3; y += 2) for (let x = 3; x < W - 3; x += 2) {
      if (!on(x, y)) continue;
      if (!on(x - 3, y) || !on(x + 3, y) || !on(x, y - 3) || !on(x, y + 3)) edge.push(x, y); else fill.push(x, y);
    }
    return { fill, edge, W, H };
  }
  SH.text = (rng, a) => {
    const o = alloc(), g = gaussOf(rng);
    const W = a.w || 1500, H = a.h || 640, k = a.k || 1;
    const s = sampleText(a.str, a.font, W, H, a);
    const ne = s.edge.length / 2, nf = s.fill.length / 2;
    const cA = PAL[a.colA || 'lime'], cB = PAL[a.colB || 'white'];
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.36 && ne) {
        const q = Math.floor(rng() * ne) * 2;
        put(o, i, (s.edge[q] - W / 2 + rng() * 2) * k, -(s.edge[q + 1] - H / 2 + rng() * 2) * k, g() * 7, 2.0 + rng() * 1.8, cA, 0.9);
      } else if (u < 0.9 && nf) {
        const q = Math.floor(rng() * nf) * 2;
        const dz = g() * (a.depth || 26);
        put(o, i, (s.fill[q] - W / 2 + rng() * 2) * k, -(s.fill[q + 1] - H / 2 + rng() * 2) * k, dz, 1.6 + rng() * 1.8, rng() < 0.08 ? PAL.white : mix3(cB, cA, rng() * 0.6), 0.36);
      } else dust(o, i, rng, 0.3, 1.2);
    }
    return o;
  };

  let LAND = null;
  function isLand(lat, lon) {
    if (!LAND) return false;
    const c = Math.min(LAND.w - 1, Math.max(0, Math.floor((lon + 180) / 360 * LAND.w)));
    const r = Math.min(LAND.h - 1, Math.max(0, Math.floor((90 - lat) / 180 * LAND.h)));
    const i = r * LAND.w + c; return (LAND.bits[i >> 3] >> (i & 7)) & 1;
  }
  function ll(lat, lon, R) { const p = lat * Math.PI / 180, l = lon * Math.PI / 180; return [R * Math.cos(p) * Math.sin(l), R * Math.sin(p), R * Math.cos(p) * Math.cos(l)]; }
  SH.globe = (rng) => {
    const o = alloc(), g = gaussOf(rng), R = 340;
    const cities = { dc: [38.9, -77.0], bru: [50.85, 4.35], hk: [22.3, 114.2], tyo: [35.68, 139.7], sel: [37.57, 126.98] };
    o.anchors = {}; for (const k in cities) o.anchors[k] = ll(cities[k][0], cities[k][1], R * 1.012);
    const arcs = [['dc', 'bru'], ['bru', 'hk'], ['hk', 'tyo'], ['tyo', 'dc'], ['sel', 'hk'], ['dc', 'sel']];
    const land = [];
    const Mc = 90000, ga = Math.PI * (3 - Math.sqrt(5));
    for (let q = 0; q < Mc; q++) {
      const y = 1 - (q + 0.5) / Mc * 2, r = Math.sqrt(1 - y * y), th = q * ga;
      const lat = Math.asin(y) * 180 / Math.PI, lon = ((th * 180 / Math.PI) % 360 + 540) % 360 - 180;
      if (isLand(lat, lon)) land.push(lat, lon);
    }
    const nl = land.length / 2;
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.66 && nl) {
        const q = Math.floor(rng() * nl) * 2, v = ll(land[q] + g() * 0.25, land[q + 1] + g() * 0.25, R + rng() * 3);
        put(o, i, v[0], v[1], v[2], 1.9 + rng() * 1.5, mix3(PAL.lime, PAL.white, rng() * 0.55), 0.62);
      } else if (u < 0.80) {               // ocean lattice, faint
        const y = rng() * 2 - 1, r = Math.sqrt(1 - y * y), th = rng() * TAU;
        put(o, i, R * r * Math.sin(th), R * y, R * r * Math.cos(th), 1.3, PAL.dim, 0.2);
      } else if (u < 0.875) {              // dollar arcs
        const a = arcs[Math.floor(rng() * arcs.length)], A = o.anchors[a[0]], B = o.anchors[a[1]], t = rng();
        let x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, z = A[2] + (B[2] - A[2]) * t;
        const len = Math.hypot(x, y, z), lift = R * (1.0 + 0.30 * Math.sin(Math.PI * t)) / len;
        put(o, i, x * lift + g() * 1.2, y * lift + g() * 1.2, z * lift + g() * 1.2, 2.1, PAL.gold, 0.6);
      } else if (u < 0.905) {              // city flares
        const ks = Object.keys(cities), A = o.anchors[ks[Math.floor(rng() * ks.length)]];
        put(o, i, A[0] + g() * 5, A[1] + g() * 5, A[2] + g() * 5, 3.0 + rng() * 3, PAL.ember, 0.85);
      } else if (u < 0.945) {              // orbit ring
        const th = rng() * TAU, rr = R * 1.42 + g() * 3;
        put(o, i, Math.cos(th) * rr, g() * 2.5, Math.sin(th) * rr, 1.5, PAL.ice, 0.4);
      } else dust(o, i, rng, 0.28, 1.2);
    }
    return o;
  };

  SH.ring = (rng) => {
    const o = alloc(), g = gaussOf(rng), R = 330;
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.62) {                        // main torus
        const th = rng() * TAU, rr = R + g() * 20, comet = (Math.sin(th * 3) > 0.95);
        put(o, i, Math.cos(th) * rr, g() * 15, Math.sin(th) * rr, comet ? 2.2 + rng() * 2 : 1.7 + rng() * 2, comet ? mix3(PAL.lime, PAL.white, 0.7) : mix3(PAL.lime, PAL.white, rng() * 0.4), comet ? 0.7 : 0.5);
      } else if (u < 0.80) {                 // inner fast ring
        const th = rng() * TAU, rr = R * 0.56 + g() * 9;
        put(o, i, Math.cos(th) * rr, g() * 7, Math.sin(th) * rr, 1.7 + rng(), Math.sin(th * 5) > 0.8 ? PAL.ember : PAL.gold, 0.5);
      } else if (u < 0.92) {                 // outer faint ring
        const th = rng() * TAU, rr = R * 1.5 + g() * 34;
        put(o, i, Math.cos(th) * rr, g() * 20, Math.sin(th) * rr, 1.4 + rng(), PAL.dim, 0.3);
      } else dust(o, i, rng, 0.26, 1.2);
    }
    return o;
  };

  SH.streams = (rng) => {
    const o = alloc(), g = gaussOf(rng), L = 1650, lanes = 16;
    const X0 = new Float32Array(N), SP = new Float32Array(N), LY = new Float32Array(N), LZ = new Float32Array(N), AM = new Float32Array(N), FR = new Float32Array(N), PH = new Float32Array(N), K = new Uint8Array(N);
    const lane = [];
    for (let l = 0; l < lanes; l++) lane.push({ y: (l / (lanes - 1) - 0.5) * 900 + g() * 16, z: -700 + rng() * 800, amp: 12 + rng() * 44, fr: 0.0016 + rng() * 0.0022, ph: rng() * TAU, sp: 70 + rng() * 240, pk: Array.from({ length: 5 }, () => (rng() * 2 - 1) * L) });
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.93) {
        const l = lane[Math.floor(rng() * lanes)], packet = rng() < 0.42;
        let x = (rng() * 2 - 1) * L; if (packet) x = l.pk[Math.floor(rng() * l.pk.length)] + g() * 34;
        K[i] = 1; X0[i] = x; SP[i] = l.sp; LY[i] = l.y + g() * (packet ? 2.5 : 4.5); LZ[i] = l.z + g() * 5; AM[i] = l.amp; FR[i] = l.fr; PH[i] = l.ph;
        put(o, i, x, LY[i], LZ[i], packet ? 2.3 + rng() * 2.3 : 1.5 + rng(), packet ? (rng() < 0.14 ? PAL.ember : PAL.lime) : PAL.dim, packet ? 0.8 : 0.28);
      } else dust(o, i, rng, 0.22, 1.2);
    }
    let phase = 0;
    o.update = (dt, P, E) => {
      phase += dt * (P.speed == null ? 1 : P.speed);
      const pd = E.pend, ps = E.pos, s = E.sw;
      for (let i = 0; i < N; i++) {
        if (!K[i]) continue;
        const j = i * 3; let x = X0[i] + SP[i] * phase; x = ((x + L) % (2 * L) + 2 * L) % (2 * L) - L;
        const d = x - pd[j]; if (s[i] && (d > L || d < -L)) ps[j] += d;
        pd[j] = x; pd[j + 1] = LY[i] + AM[i] * Math.sin(x * FR[i] + PH[i] + phase * 0.25); pd[j + 2] = LZ[i];
      }
    };
    return o;
  };

  SH.wave = (rng) => {
    const o = alloc(), g = gaussOf(rng);
    const GX = new Float32Array(N), GZ = new Float32Array(N), K = new Uint8Array(N);
    const nz = 96, nx = Math.floor(N * 0.94 / nz);
    let i = 0;
    for (let a = 0; a < nz && i < N; a++) for (let b = 0; b < nx && i < N; b++, i++) {
      const x = (b / (nx - 1) - 0.5) * 3300, z = 320 - Math.pow(a / (nz - 1), 1.25) * 3000;
      K[i] = 1; GX[i] = x; GZ[i] = z;
      const far = a / nz;
      put(o, i, x, 0, z, 1.9 + (1 - far) * 1.6, rng() < 0.05 ? PAL.lime : mix3(PAL.white, PAL.dim, 0.35 + far * 0.5), 0.42 - far * 0.2);
    }
    for (; i < N; i++) { if (rng() < 0.03) bokeh(o, i, rng); else dust(o, i, rng, 0.22, 1.2); }
    let ph = 0, amp = 0;
    o.update = (dt, P, E) => {
      ph += dt * (P.speed == null ? 0.5 : P.speed); amp += ((P.amp == null ? 30 : P.amp) - amp) * Math.min(1, dt * 1.5);
      const pd = E.pend;
      for (let q = 0; q < N; q++) {
        if (!K[q]) continue; const j = q * 3, x = GX[q], z = GZ[q];
        pd[j + 1] = amp * (Math.sin(x * 0.0042 + ph) * Math.cos(z * 0.0036 + ph * 0.7) + 0.5 * Math.sin(x * 0.0105 - ph * 1.3 + z * 0.006));
      }
    };
    return o;
  };

  SH.roads = (rng) => {
    const o = alloc(), g = gaussOf(rng);
    const zMin = -3000, zMax = 520, xs = [], zs = [];
    for (let k = -8; k <= 8; k++) xs.push(k * 190);
    for (let z = zMin; z <= zMax; z += 220) zs.push(z);
    const K = new Uint8Array(N), Z0 = new Float32Array(N), SP = new Float32Array(N), LX = new Float32Array(N);
    const nPk = Math.floor(N * 0.30);
    for (let i = 0; i < N; i++) {
      if (i < nPk) {                         // packets: ordered so `traffic` reveals the first share
        const lx = xs[Math.floor(rng() * xs.length)], dir = rng() < 0.72 ? 1 : -1;
        K[i] = 1; LX[i] = lx + g() * 2.2 + (dir > 0 ? 7 : -7); Z0[i] = zMin + rng() * (zMax - zMin); SP[i] = dir * (240 + rng() * 620);
        put(o, i, LX[i], 5, Z0[i], 2.6 + rng() * 2.6, rng() < 0.12 ? PAL.ember : PAL.lime, 0.9);
        continue;
      }
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.58) { const lx = xs[Math.floor(rng() * xs.length)], z = zMin + rng() * (zMax - zMin); put(o, i, lx + g() * 1.1, 0, z, 2.0, PAL.dim, 0.62); }
      else if (u < 0.92) { const z = zs[Math.floor(rng() * zs.length)], x = (rng() * 2 - 1) * 1520; put(o, i, x, 0, z + g() * 1.1, 1.8, PAL.dim, 0.46); }
      else dust(o, i, rng, 0.2, 1.2);
    }
    let phase = 0; const span = zMax - zMin;
    o.apply = (Pg, cT) => { const tr = Pg.traffic == null ? 1 : Pg.traffic; for (let i = 0; i < nPk; i++) cT[i * 4 + 3] = (i / nPk) < tr ? 0.9 : 0.0; };
    o.update = (dt, P, E) => {
      phase += dt * (P.speed == null ? 1 : P.speed);
      const pd = E.pend, ps = E.pos, s = E.sw;
      for (let i = 0; i < nPk; i++) {
        const j = i * 3; let z = Z0[i] + SP[i] * phase; z = (((z - zMin) % span) + span) % span + zMin;
        const d = z - pd[j + 2]; if (s[i] && (d > span * 0.5 || d < -span * 0.5)) ps[j + 2] += d;
        pd[j] = LX[i]; pd[j + 1] = 5; pd[j + 2] = z;
      }
    };
    return o;
  };

  SH.network = (rng) => {
    const o = alloc(), g = gaussOf(rng), nodes = [], edges = [];
    const nN = 54;
    for (let k = 0; k < nN; k++) {
      const y = 1 - (k + 0.5) / nN * 2, r = Math.sqrt(1 - y * y), th = k * Math.PI * (3 - Math.sqrt(5));
      const rad = 0.55 + rng() * 0.5;
      nodes.push([Math.cos(th) * r * 620 * rad, y * 370 * rad, Math.sin(th) * r * 420 * rad, 0.5 + rng()]);
    }
    for (let a = 0; a < nN; a++) {
      const d = nodes.map((n, b) => [Math.hypot(n[0] - nodes[a][0], n[1] - nodes[a][1], n[2] - nodes[a][2]), b]).sort((p, q) => p[0] - q[0]);
      for (let k = 1; k <= 3; k++) if (d[k][1] > a || rng() < 0.3) edges.push([a, d[k][1]]);
    }
    const K = new Uint8Array(N), EA = new Uint16Array(N), EB = new Uint16Array(N), PH = new Float32Array(N), SP = new Float32Array(N), JX = new Float32Array(N), JY = new Float32Array(N), JZ = new Float32Array(N), LF = new Float32Array(N);
    const nPk = Math.floor(N * 0.34);
    for (let i = 0; i < N; i++) {
      if (i < nPk) {
        const e = edges[Math.floor(rng() * edges.length)], fwd = rng() < 0.5;
        K[i] = 1; EA[i] = fwd ? e[0] : e[1]; EB[i] = fwd ? e[1] : e[0]; PH[i] = Math.floor(rng() * 4) / 4 + g() * 0.012; SP[i] = 0.16 + rng() * 0.3;
        JX[i] = g() * 2.2; JY[i] = g() * 2.2; JZ[i] = g() * 2.2;
        const A = nodes[EA[i]]; put(o, i, A[0], A[1], A[2], 2.2 + rng() * 2.2, rng() < 0.16 ? PAL.ember : PAL.lime, 0.85);
        continue;
      }
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.42) { const n = nodes[Math.floor(rng() * nN)], rr = 13 * n[3]; put(o, i, n[0] + g() * rr, n[1] + g() * rr, n[2] + g() * rr, 1.9 + rng() * 2, mix3(PAL.white, PAL.ice, rng() * 0.6), 0.62); }
      else if (u < 0.86) { const e = edges[Math.floor(rng() * edges.length)], A = nodes[e[0]], B = nodes[e[1]], t = rng(); put(o, i, A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, 1.3, PAL.dim, 0.26); }
      else dust(o, i, rng, 0.2, 1.2);
    }
    let phase = 0;
    o.apply = (Pg, cT) => { const tr = Pg.traffic == null ? 1 : Pg.traffic; for (let i = 0; i < nPk; i++) cT[i * 4 + 3] = (i / nPk) < tr ? 0.85 : 0.0; };
    o.update = (dt, P, E) => {
      phase += dt * (P.speed == null ? 1 : P.speed);
      const pd = E.pend, ps = E.pos, vl = E.vel, s = E.sw;
      for (let i = 0; i < nPk; i++) {
        const j = i * 3; let f = PH[i] + phase * SP[i]; f -= Math.floor(f);
        const A = nodes[EA[i]], B = nodes[EB[i]], e = f * f * (3 - 2 * f);
        pd[j] = A[0] + (B[0] - A[0]) * e + JX[i]; pd[j + 1] = A[1] + (B[1] - A[1]) * e + JY[i]; pd[j + 2] = A[2] + (B[2] - A[2]) * e + JZ[i];
        if (f < LF[i] && s[i]) { ps[j] = pd[j]; ps[j + 1] = pd[j + 1]; ps[j + 2] = pd[j + 2]; vl[j] = vl[j + 1] = vl[j + 2] = 0; }
        LF[i] = f;
      }
    };
    return o;
  };

  SH.planes = (rng) => {
    const o = alloc(), g = gaussOf(rng);
    const cols = [PAL.ice, PAL.lime, PAL.white, PAL.gold, PAL.ember], gap = 118, half = 300;
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.80) {
        const L = Math.floor(rng() * 5), y = (L - 2) * gap;
        let x, z;
        if (rng() < 0.42) { const e = Math.floor(rng() * 4), t = (rng() * 2 - 1) * half; x = e < 2 ? t : (e === 2 ? -half : half); z = e < 2 ? (e === 0 ? -half : half) : t; }
        else { x = Math.round((rng() * 2 - 1) * 12) / 12 * half; z = Math.round((rng() * 2 - 1) * 12) / 12 * half; if (rng() < 0.5) x = (rng() * 2 - 1) * half; else z = (rng() * 2 - 1) * half; }
        put(o, i, x, y + g() * 0.8, z, 1.8 + rng() * 1.2, mix3(cols[L], PAL.white, rng() * 0.2), 0.5);
      } else if (u < 0.90) {                 // vertical risers between layers
        const k = Math.floor(rng() * 9), x = ((k % 3) - 1) * half * 0.8, z = (Math.floor(k / 3) - 1) * half * 0.8;
        put(o, i, x + g(), (rng() * 4 - 2) * gap, z + g(), 1.8, PAL.lime, 0.5);
      } else dust(o, i, rng, 0.22, 1.2);
    }
    return o;
  };

  SH.warp = (rng) => {
    const o = alloc(), g = gaussOf(rng), zMin = -4600, zMax = 1500, span = zMax - zMin;
    const Z0 = new Float32Array(N), SP = new Float32Array(N);
    const groups = Math.floor(N / 7);
    for (let q = 0; q < groups; q++) {
      const th = rng() * TAU, r = 110 + Math.pow(rng(), 0.7) * 1000, z0 = zMin + rng() * span, sp = 900 + rng() * 1500;
      const c = rng() < 0.2 ? PAL.ember : (rng() < 0.45 ? PAL.lime : PAL.white);
      for (let k = 0; k < 7; k++) { const i = q * 7 + k; Z0[i] = z0 - k * 44; SP[i] = sp; put(o, i, Math.cos(th) * r, Math.sin(th) * r, Z0[i], 3.6 - k * 0.3, c, 0.95 - k * 0.11); }
    }
    for (let i = groups * 7; i < N; i++) { Z0[i] = zMin + rng() * span; SP[i] = 800; put(o, i, (rng() * 2 - 1) * 900, (rng() * 2 - 1) * 600, Z0[i], 1.6, PAL.dim, 0.3); }
    let phase = 0;
    o.update = (dt, P, E) => {
      phase += dt * (P.speed == null ? 1 : P.speed);
      const pd = E.pend, ps = E.pos, s = E.sw;
      for (let i = 0; i < N; i++) {
        const j = i * 3 + 2; let z = Z0[i] + SP[i] * phase; z = (((z - zMin) % span) + span) % span + zMin;
        const d = z - pd[j]; if (s[i] && (d > span * 0.5 || d < -span * 0.5)) ps[j] += d;
        pd[j] = z;
      }
    };
    return o;
  };

  SH.curve = (rng) => {
    const o = alloc(), g = gaussOf(rng);
    const f = (x) => -330 + 640 * (Math.exp((x + 860) / 1720 * 4.2) - 1) / (Math.exp(4.2) - 1);
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.40) { const t = Math.pow(rng(), 0.8), x = -860 + t * 1720, y = f(x); put(o, i, x + g() * 2, y + g() * (2 + t * 5), g() * 12, 1.9 + rng() * 2.2 + t * 1.5, mix3(PAL.lime, PAL.ember, Math.pow(t, 3)), 0.8); }
      else if (u < 0.74) { const t = rng(), x = -860 + t * 1720, y = -330 + rng() * (f(x) + 330); put(o, i, Math.round(x / 22) * 22 + g() * 0.8, y, g() * 6, 1.4, mix3(PAL.deep, PAL.lime, t * t * 0.8), 0.16 + 0.34 * t * t); }
      else if (u < 0.80) { put(o, i, -860 + rng() * 1720, -330 + g() * 0.8, g() * 6, 1.5, PAL.dim, 0.5); }
      else if (u < 0.92) { const a = -0.25 + rng() * 1.2, rr = Math.pow(rng(), 0.5) * 280; put(o, i, 860 + Math.cos(a) * rr * 0.75, f(860) + Math.sin(a) * rr, g() * 50, 1.6 + rng() * 2.8, rng() < 0.5 ? PAL.ember : PAL.gold, 0.58 * (1 - rr / 300)); }
      else dust(o, i, rng, 0.2, 1.2);
    }
    return o;
  };

  SH.burst = (rng) => {
    const o = alloc(), g = gaussOf(rng);
    const rays = Array.from({ length: 90 }, () => { const y = rng() * 2 - 1, r = Math.sqrt(1 - y * y), th = rng() * TAU; return [r * Math.cos(th), y, r * Math.sin(th), 0.5 + rng()]; });
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.004) { bokeh(o, i, rng, 1.2); continue; }
      if (u < 0.44) { const ry = rays[Math.floor(rng() * rays.length)], d = 60 + Math.pow(rng(), 0.6) * 760 * ry[3]; put(o, i, ry[0] * d + g() * 3, ry[1] * d + g() * 3, ry[2] * d + g() * 3, 1.8 + rng() * 2.4, mix3(PAL.white, rng() < 0.5 ? PAL.lime : PAL.ember, Math.min(1, d / 520)), 0.95 * (1 - d / 1100)); }
      else if (u < 0.80) { const y = rng() * 2 - 1, r = Math.sqrt(1 - y * y), th = rng() * TAU, d = 380 + g() * 30; put(o, i, r * Math.cos(th) * d, y * d, r * Math.sin(th) * d, 1.8 + rng() * 2.2, rng() < 0.2 ? PAL.gold : PAL.lime, 0.66); }
      else if (u < 0.88) { const d = Math.abs(g()) * 36; const y = rng() * 2 - 1, r = Math.sqrt(1 - y * y), th = rng() * TAU; put(o, i, r * Math.cos(th) * d, y * d, r * Math.sin(th) * d, 2.5 + rng() * 3, PAL.white, 0.9); }
      else dust(o, i, rng, 0.3, 1.4);
    }
    return o;
  };

  SH.shards = (rng) => {
    const o = alloc(), g = gaussOf(rng), R = 330;
    const plates = Array.from({ length: 26 }, () => { const y = rng() * 2 - 1, r = Math.sqrt(1 - y * y), th = rng() * TAU; return [r * Math.cos(th), y, r * Math.sin(th), rng() < 0.45 ? 30 + rng() * 150 : 0, rng()]; });
    for (let i = 0; i < N; i++) {
      const u = rng();
      if (u < 0.003) { bokeh(o, i, rng); continue; }
      if (u < 0.86) {
        const y = rng() * 2 - 1, r = Math.sqrt(1 - y * y), th = rng() * TAU, v = [r * Math.cos(th), y, r * Math.sin(th)];
        let best = 0, bd = -2, second = -2; for (let k = 0; k < plates.length; k++) { const d = v[0] * plates[k][0] + v[1] * plates[k][1] + v[2] * plates[k][2]; if (d > bd) { second = bd; bd = d; best = k; } else if (d > second) second = d; }
        const p = plates[best], edge = (bd - second) < 0.035, rr = R + p[3];
        put(o, i, v[0] * rr + p[0] * p[3] * 0.25, v[1] * rr + p[1] * p[3] * 0.25, v[2] * rr + p[2] * p[3] * 0.25, edge ? 2.6 : 1.8, edge ? PAL.ember : (p[3] > 0 ? mix3(PAL.ember, PAL.gold, p[4]) : PAL.dim), edge ? 0.95 : (p[3] > 0 ? 0.6 : 0.42));
      } else dust(o, i, rng, 0.24, 1.2);
    }
    return o;
  };

  /* ---------- scene table ---------- */
  const SCENES = {
    galaxy:  { shape: 'galaxy', rot: { pitch: 0.62, roll: -0.30, spin: 0.055 }, off: [470, 40, -250], scale: 1.12, alpha: 1.0, dof: 0.0011 },
    t402:    { shape: 'text', args: { str: '402', font: '900 560px Archivo', w: 1500, h: 640, k: 1.0, depth: 30, colA: 'ember', colB: 'gold' }, rot: { sway: 0.16 }, off: [430, 170, -160], scale: 0.92, alpha: 1.0, dof: 0.001 },
    calm:    { shape: 'wave', rot: { pitch: 0.2 }, off: [0, -470, 0], params: { amp: 5, speed: 0.22 }, alpha: 0.85, dof: 0.0006, focus: -300 },
    swell:   { shape: 'wave', rot: { pitch: 0.2 }, off: [0, -470, 0], params: { amp: 46, speed: 0.6 }, alpha: 0.8, dof: 0.0006, focus: -300 },
    ring:    { shape: 'ring', rot: { pitch: 0.56, roll: 0.2, spin: 0.38 }, off: [560, 150, -120], scale: 1.0, alpha: 1.0, dof: 0.0012 },
    globe:   { shape: 'globe', rot: { pitch: 0.22, roll: -0.2, spin: 0.14 }, off: [480, 56, -80], scale: 0.96, alpha: 1.0, dof: 0.0009, cull: 1 },
    pipes:   { shape: 'streams', rot: { sway: 0.05 }, off: [0, -40, -200], params: { speed: 1 }, alpha: 0.5, dof: 0.0007 },
    wire:    { shape: 'streams', rot: { sway: 0.05 }, off: [0, -40, -520], params: { speed: 0.45 }, alpha: 0.3, dof: 0.0007 },
    swarm:   { shape: 'network', rot: { pitch: 0.14, spin: 0.07 }, off: [400, -70, -460], scale: 1.0, params: { speed: 1, traffic: 0.55 }, alpha: 0.62, dof: 0.001 },
    swarmHot:{ shape: 'network', rot: { pitch: 0.14, spin: 0.09 }, off: [0, -20, -620], scale: 1.25, params: { speed: 1, traffic: 0.3 }, alpha: 0.5, dof: 0.001 },
    stack:   { shape: 'planes', rot: { pitch: 0.46, yaw: 0.72, sway: 0.2 }, off: [-610, -60, -200], scale: 0.8, alpha: 0.95, dof: 0.0009 },
    roadsThin:{ shape: 'roads', rot: { pitch: 0.21 }, off: [0, -500, 0], params: { speed: 1, traffic: 0.012 }, alpha: 0.9, dof: 0.0005, focus: -400 },
    roadsBusy:{ shape: 'roads', rot: { pitch: 0.21 }, off: [0, -500, 0], params: { speed: 1.5, traffic: 1 }, alpha: 0.9, dof: 0.0005, focus: -400 },
    warp:    { shape: 'warp', rot: { sway: 0.05 }, off: [0, 0, 0], params: { speed: 1.25 }, alpha: 1.0, dof: 0.0002, focus: -400, energy: 1.6 },
    haze:    { shape: 'galaxy', rot: { pitch: 1.3, roll: 0.2, spin: 0.03 }, off: [640, 300, -900], scale: 1.9, alpha: 0.3, dof: 0.0012 },
    curve:   { shape: 'curve', rot: { sway: 0.05 }, off: [0, -60, -260], scale: 1.0, alpha: 0.85, dof: 0.0008 },
    shards:  { shape: 'shards', rot: { pitch: 0.2, spin: 0.09 }, off: [640, -20, -200], scale: 1.06, alpha: 1.0, dof: 0.001, cull: 0.85 },
    table:   { shape: 'planes', rot: { pitch: 1.22, yaw: 0.4, spin: 0.05 }, off: [0, -330, -520], scale: 2.5, alpha: 0.42, dof: 0.0008 },
    nova:    { shape: 'burst', rot: { pitch: 0.2, spin: 0.08 }, off: [0, -60, -380], scale: 1.4, alpha: 0.95, dof: 0.0007, kick: 1800, energy: 1.8 },
    dust:    { shape: 'dust', rot: { sway: 0.05 }, off: [0, 0, 0], alpha: 0.6, dof: 0.0006 }
  };

  /* ---------- GL ---------- */
  const VS = `
attribute vec4 aPos; attribute vec4 aCol; attribute vec4 aSeed;
uniform mat3 uRot; uniform vec3 uOff; uniform vec2 uShift; uniform float uScale;
uniform vec2 uView; uniform vec3 uStage;
uniform float uTime, uAlpha, uSize, uDof, uFocus, uShimmer, uCull;
varying vec4 vCol;
const float F = 2400.0;
void main(){
  vec3 p = aPos.xyz; float ph = aSeed.x * 6.2831853;
  p += uShimmer * vec3(sin(uTime*.7+ph*3.), cos(uTime*.6+ph*5.), sin(uTime*.5+ph*7.)) * (0.4 + aSeed.y);
  p = uRot * (p * uScale);
  float zr = p.z;
  p += uOff;
  float z = min(p.z, F*0.74);
  float persp = F / (F - z);
  vec2 sp = p.xy * persp + uShift;
  vec2 px = uStage.xy + vec2(sp.x, -sp.y) * uStage.z;
  vec2 clip = px / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  float coc = abs(z - uFocus) * uDof;
  float size = aPos.w * 1.45 * uSize * persp * (1.0 + coc) * uStage.z;
  float a = aCol.a * uAlpha / (1.0 + coc*coc*0.9);
  a *= 0.76 + 0.24 * sin(uTime * (1.1 + aSeed.z*2.6) + ph*11.0);
  a *= mix(1.0, 0.07 + 0.93 * smoothstep(-70.0, 110.0, zr), uCull);
  a *= smoothstep(-5200.0, -2500.0, z);
  a *= 1.0 - smoothstep(F*0.45, F*0.74, z);
  if (size < 1.5) { a *= size*size/2.25; size = 1.5; }
  gl_PointSize = size;
  vCol = vec4(aCol.rgb, a);
}`;
  const FS = `
precision mediump float; varying vec4 vCol;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, r); a = pow(a, 1.5);
  gl_FragColor = vec4(vCol.rgb * vCol.a * a, 1.0);
}`;

  function compile(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }

  function init(cv, landData) {
    canvas = cv;
    if (landData) { const bin = atob(landData.b64), bits = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bits[i] = bin.charCodeAt(i); LAND = { w: landData.w, h: landData.h, bits }; }
    const rng = mulberry32(7);
    for (let i = 0; i < N; i++) {
      seed[i * 4] = rng(); seed[i * 4 + 1] = rng(); seed[i * 4 + 2] = rng(); seed[i * 4 + 3] = rng();
      stiff[i] = 9 + 26 * rng() * rng(); dampc[i] = 2 * Math.sqrt(stiff[i]) * (0.62 + 0.3 * rng());
      const th = rng() * TAU, rr = 900 + rng() * 2600, y = (rng() * 2 - 1) * 1500;
      pos[i * 3] = Math.cos(th) * rr; pos[i * 3 + 1] = y; pos[i * 3 + 2] = Math.sin(th) * rr - 900;
      tgt[i * 3] = pos[i * 3]; tgt[i * 3 + 1] = pos[i * 3 + 1]; tgt[i * 3 + 2] = pos[i * 3 + 2];
      size[i] = 1.5; col[i * 4] = 0.4; col[i * 4 + 1] = 0.44; col[i * 4 + 2] = 0.5; col[i * 4 + 3] = 0;
    }
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
      if (!gl) throw new Error('no webgl');
      prog = gl.createProgram(); gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      ['uRot', 'uOff', 'uShift', 'uScale', 'uView', 'uStage', 'uTime', 'uAlpha', 'uSize', 'uDof', 'uFocus', 'uShimmer', 'uCull'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
      const attr = (name, buf, n, data, usage) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, usage); const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); };
      bufPos = gl.createBuffer(); attr('aPos', bufPos, 4, gpuPos, gl.DYNAMIC_DRAW);
      bufCol = gl.createBuffer(); attr('aCol', bufCol, 4, col, gl.DYNAMIC_DRAW);
      bufSeed = gl.createBuffer(); attr('aSeed', bufSeed, 4, seed, gl.STATIC_DRAW);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0.020, 0.024, 0.027, 1);
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ok = false; document.documentElement.classList.add('no-gl'); });
      ok = true;
    } catch (e) { ok = false; document.documentElement.classList.add('no-gl'); console.warn('WebGL unavailable:', e.message); }
    window.addEventListener('pointermove', e => { mouse.tx = (e.clientX / window.innerWidth) * 2 - 1; mouse.ty = (e.clientY / window.innerHeight) * 2 - 1; });
    document.addEventListener('visibilitychange', () => { last = 0; });
    requestAnimationFrame(frame);
    return ok;
  }

  function resize(W, H, s, ox, oy) {
    view.W = W; view.H = H; view.s = s; view.ox = ox; view.oy = oy; view.dpr = Math.min(window.devicePixelRatio || 1, slowFrames > 90 ? 1 : 2);
    if (!ok) return;
    canvas.width = Math.round(W * view.dpr); canvas.height = Math.round(H * view.dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function setScene(name, opts) {
    const d = SCENES[name] || SCENES.dust; def = d; sceneName = name;
    const r = d.rot || {};
    goal.pitch = r.pitch || 0; goal.roll = r.roll || 0; goal.spin = r.spin || 0; goal.sway = r.sway || 0; yawHome = r.yaw || 0;
    goal.ox = d.off ? d.off[0] : 0; goal.oy = d.off ? d.off[1] : 0; goal.oz = d.off ? d.off[2] : 0;
    goal.sx = d.shift ? d.shift[0] : 0; goal.sy = d.shift ? d.shift[1] : 0;
    goal.scale = d.scale || 1; goal.alpha = d.alpha == null ? 1 : d.alpha; goal.size = d.size || 1; goal.dof = d.dof || 0; goal.focus = d.focus || 0; goal.shimmer = d.shimmer == null ? 2 : d.shimmer; goal.cull = d.cull || 0;
    for (const k in Pg) delete Pg[k];
    Object.assign(Pg, d.params || {}, (opts && opts.params) || {});
    for (const k in Pg) if (P[k] == null) P[k] = Pg[k];
    const key = d.shape + JSON.stringify(d.args || {});
    if (key !== shapeKey) {
      shapeKey = key;
      shape = cache[key] || (cache[key] = SH[d.shape](mulberry32(hash(key)), d.args || {}));
      pend.set(shape.p); sizeT.set(shape.s); colT.set(shape.c);
      for (const k in Pg) P[k] = Pg[k];
      tStart = time; pending = true; sw.fill(0); energy = Math.max(energy, d.energy == null ? 1 : d.energy);
      const st = d.stagger == null ? 0.55 : d.stagger;
      for (let i = 0; i < N; i++) delay[i] = seed[i * 4 + 1] * st;
      if (d.kick) { const rg = mulberry32(99); for (let i = 0; i < N; i++) { const j = i * 3; const y = rg() * 2 - 1, rr = Math.sqrt(1 - y * y), th = rg() * TAU, sp = d.kick * (0.3 + rg()); pos[j] *= 0.04; pos[j + 1] *= 0.04; pos[j + 2] *= 0.04; vel[j] = rr * Math.cos(th) * sp; vel[j + 1] = y * sp; vel[j + 2] = rr * Math.sin(th) * sp; } }
    }
    if (shape.apply) shape.apply(Pg, colT);
    colorDirty = 4;
  }

  function setParams(o) { Object.assign(Pg, o); if (shape && shape.apply) { shape.apply(Pg, colT); colorDirty = 4; } }
  function setGoal(o) { Object.assign(goal, o); }
  function kick(e) { energy = Math.max(energy, e); }

  function buildRot(y, p, r) {
    const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
    // R = Rz(r) * Rx(p) * Ry(y), rows:
    const a00 = cy, a01 = 0, a02 = sy;
    const b10 = sp * sy, b11 = cp, b12 = -sp * cy;
    const b20 = -cp * sy, b21 = sp, b22 = cp * cy;
    const r00 = cr * a00 - sr * b10, r01 = cr * a01 - sr * b11, r02 = cr * a02 - sr * b12;
    const r10 = sr * a00 + cr * b10, r11 = sr * a01 + cr * b11, r12 = sr * a02 + cr * b12;
    M[0] = r00; M[1] = r10; M[2] = b20; M[3] = r01; M[4] = r11; M[5] = b21; M[6] = r02; M[7] = r12; M[8] = b22;   // column-major
  }

  function project(v) {
    const x0 = v[0] * cur.scale, y0 = v[1] * cur.scale, z0 = v[2] * cur.scale;
    const x = M[0] * x0 + M[3] * y0 + M[6] * z0 + cur.ox, y = M[1] * x0 + M[4] * y0 + M[7] * z0 + cur.oy, z = M[2] * x0 + M[5] * y0 + M[8] * z0 + cur.oz;
    const persp = F / (F - Math.min(z, F * 0.74));
    return { x: 960 + x * persp + cur.sx, y: 540 - (y * persp + cur.sy), z: z - cur.oz, persp };
  }

  const EV = { pend, pos, vel, sw };
  function frame(now) {
    requestAnimationFrame(frame);
    if (!running) return;
    const t = now / 1000; let dt = last ? t - last : 0.016; last = t;
    if (dt > 0.05) dt = 0.05; time += dt;
    if (dt > 0.03) slowFrames++; else if (slowFrames > 0) slowFrames -= 0.25;
    if (slowFrames > 120 && drawN === N) { drawN = Math.floor(N * 0.6); resize(view.W, view.H, view.s, view.ox, view.oy); }

    // ease transforms
    const k = 1 - Math.exp(-dt * 2.4);
    for (const key in cur) cur[key] += (goal[key] - cur[key]) * k;
    for (const key in Pg) P[key] = (P[key] == null ? Pg[key] : P[key] + (Pg[key] - P[key]) * (1 - Math.exp(-dt * 1.6)));
    mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-dt * 3)); mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-dt * 3));
    if (Math.abs(goal.spin) > 1e-4) yaw += cur.spin * dt;
    else { const home = yawHome + TAU * Math.round((yaw - yawHome) / TAU); yaw += (home - yaw) * k + cur.spin * dt; }
    const sw1 = Math.sin(time * 0.33) * cur.sway, sw2 = Math.sin(time * 0.27 + 1.3) * cur.sway * 0.45;
    buildRot(yaw + sw1 + mouse.x * 0.07, cur.pitch + sw2 + mouse.y * 0.045, cur.roll);

    // behaviours write the ideal positions into `pend`
    if (shape && shape.update) shape.update(dt, P, EV);
    const el = time - tStart, dyn = !!(shape && shape.update);
    if (pending) {
      let all = true;
      for (let i = 0; i < N; i++) { if (!sw[i]) { if (el >= delay[i]) { sw[i] = 1; const j = i * 3; tgt[j] = pend[j]; tgt[j + 1] = pend[j + 1]; tgt[j + 2] = pend[j + 2]; } else all = false; } }
      if (all) pending = false;
    }
    if (dyn) { for (let i = 0; i < N; i++) { if (sw[i]) { const j = i * 3; tgt[j] = pend[j]; tgt[j + 1] = pend[j + 1]; tgt[j + 2] = pend[j + 2]; } } }

    // spring integration + transition turbulence
    energy *= Math.exp(-dt * 1.9); const EA = energy > 0.004 ? energy * 2300 : 0, tq = time;
    for (let i = 0; i < N; i++) {
      const j = i * 3, kk = stiff[i];
      let x = pos[j], y = pos[j + 1], z = pos[j + 2];
      let ax = (tgt[j] - x) * kk, ay = (tgt[j + 1] - y) * kk, az = (tgt[j + 2] - z) * kk;
      if (EA) { const s = seed[i * 4] * 6.283; ax += Math.sin(y * 0.0041 + tq * 1.7 + s) * EA; ay += Math.sin(z * 0.0037 + tq * 1.3 + s * 1.7) * EA; az += Math.sin(x * 0.0033 + tq * 1.1 + s * 2.3) * EA; }
      const dm = 1 / (1 + dampc[i] * dt);
      const vx = (vel[j] + ax * dt) * dm, vy = (vel[j + 1] + ay * dt) * dm, vz = (vel[j + 2] + az * dt) * dm;
      vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz;
      x += vx * dt; y += vy * dt; z += vz * dt; pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
      const g4 = i * 4; size[i] += (sizeT[i] - size[i]) * k;
      gpuPos[g4] = x; gpuPos[g4 + 1] = y; gpuPos[g4 + 2] = z; gpuPos[g4 + 3] = size[i];
    }
    if (colorDirty > 0) {
      const kc = 1 - Math.exp(-dt * 3.2); let diff = 0;
      for (let i = 0; i < N * 4; i++) { const d = colT[i] - col[i]; col[i] += d * kc; if (d > 0.004 || d < -0.004) diff = 1; }
      if (!diff) colorDirty -= dt * 4;
    }
    for (let i = 0; i < frameCbs.length; i++) frameCbs[i](time, dt);
    if (!ok) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, bufPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, gpuPos);
    if (colorDirty > 0) { gl.bindBuffer(gl.ARRAY_BUFFER, bufCol); gl.bufferSubData(gl.ARRAY_BUFFER, 0, col); }
    gl.uniformMatrix3fv(U.uRot, false, M);
    gl.uniform3f(U.uOff, cur.ox, cur.oy, cur.oz); gl.uniform2f(U.uShift, cur.sx, cur.sy); gl.uniform1f(U.uScale, cur.scale);
    gl.uniform2f(U.uView, canvas.width, canvas.height);
    gl.uniform3f(U.uStage, (view.ox + 960 * view.s) * view.dpr, (view.oy + 540 * view.s) * view.dpr, view.s * view.dpr);
    gl.uniform1f(U.uTime, time); gl.uniform1f(U.uAlpha, cur.alpha); gl.uniform1f(U.uSize, cur.size); gl.uniform1f(U.uDof, cur.dof); gl.uniform1f(U.uFocus, cur.focus + cur.oz); gl.uniform1f(U.uShimmer, cur.shimmer); gl.uniform1f(U.uCull, cur.cull);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, drawN);
  }

  return {
    init, resize, scene: setScene, params: setParams, goal: setGoal, kick, project,
    onFrame: (f) => frameCbs.push(f),
    anchors: () => (shape && shape.anchors) || null,
    get name() { return sceneName; }, get ok() { return ok; }, get N() { return N; }, get time() { return time; },
    preload: (names) => names.forEach(n => { const d = SCENES[n]; if (!d) return; const key = d.shape + JSON.stringify(d.args || {}); if (!cache[key]) cache[key] = SH[d.shape](mulberry32(hash(key)), d.args || {}); }),
    SCENES
  };
})();
