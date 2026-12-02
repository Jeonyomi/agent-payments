/* ===================================================================
   Per-slide graphics and behaviour: charts, countdown, terminal,
   doubling grid, calculator, globe labels, finale.
   =================================================================== */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, attrs, parent, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  const svgRoot = (host, W, H) => { const s = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: '100%' }); s.style.overflow = 'visible'; host.appendChild(s); return s; };
  const defsHatch = (svg, id, color, op) => { const d = el('defs', {}, svg); const p = el('pattern', { id, width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, d); el('rect', { width: 8, height: 8, fill: color, opacity: op == null ? 0.16 : op }, p); el('rect', { width: 3, height: 8, fill: color, opacity: 0.85 }, p); return d; };
  const flash = () => { const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); };

  function big(x, d) {            // 1234567 -> 1.23M
    const a = Math.abs(x); const u = [[1e18, 'Qn'], [1e15, 'Q'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
    for (const [v, s] of u) if (a >= v) { const q = x / v; return (q >= 100 ? q.toFixed(0) : q >= 10 ? q.toFixed(1) : q.toFixed(d == null ? 2 : d)).replace(/\.0+$/, '') + s; }
    return a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1) : a >= 1 ? x.toFixed(1) : x.toFixed(2);
  }
  function money(x) { if (x >= 1) return '$' + (x >= 1000 ? big(x) : x >= 10 ? x.toFixed(0) : x.toFixed(2)); if (x >= 0.01) return (x * 100).toFixed(x < 0.1 ? 1 : 0).replace(/\.0$/, '') + '¢'; return '$' + x.toPrecision(1).replace(/0+$/, '').replace(/e-(\d+)/, (m, p) => 'e-' + p); }
  function smallMoney(x) { if (x >= 1) return '$' + (x >= 100 ? x.toFixed(0) : x.toFixed(2)); if (x >= 0.01) return (x * 100).toFixed(x < 0.1 ? 1 : 0).replace(/\.0$/, '') + '¢'; const dgt = Math.max(0, Math.ceil(-Math.log10(x))); return '$' + x.toFixed(Math.min(5, dgt + (x * Math.pow(10, dgt) < 1.5 ? 0 : 0))); }

  /* ================= S02 typewriter ================= */
  Deck.on('s-402', {
    enter(step, base) {
      const t = $('#rfc-type'), txt = 'This code is reserved for future use.'; t.textContent = '';
      if (step > 0) { t.textContent = txt; return; }
      for (let i = 0; i <= txt.length; i++) Deck.later(() => { t.textContent = txt.slice(0, i); if (i % 2) Sfx.tick(1400 + Math.random() * 300, 0.02); }, (base + 1.5) * 1000 + i * 52);
    },
    step(n) { Engine.kick(n ? 0.5 : 0); },
    leave() { }
  });

  /* ================= S04 supply chart ================= */
  (function buildSupply() {
    const host = $('#ch-supply'), W = 1130, H = 610, m = { l: 62, r: 30, t: 44, b: 46 };
    const S = DATA.supply, v = S.values, n = v.length, svg = svgRoot(host, W, H);
    const t0 = Date.parse(S.start), t1 = Date.parse('2027-02-01'), wk = 7 * 864e5;
    const X = (t) => m.l + (t - t0) / (t1 - t0) * (W - m.l - m.r), Y = (q) => H - m.b - q / 350 * (H - m.t - m.b);
    const tOf = (i) => i === n - 1 ? Date.parse(S.last.date) : t0 + i * wk;
    const d = el('defs', {}, svg), g = el('linearGradient', { id: 'gSup', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
    el('stop', { offset: 0, 'stop-color': '#c6ff3d', 'stop-opacity': 0.34 }, g); el('stop', { offset: 1, 'stop-color': '#c6ff3d', 'stop-opacity': 0 }, g);
    [100, 200, 300].forEach(q => { el('line', { x1: m.l, x2: W - m.r, y1: Y(q), y2: Y(q), class: 'grid' }, svg); el('text', { x: m.l - 10, y: Y(q) + 5, 'text-anchor': 'end' }, svg, '$' + q + 'B'); });
    el('line', { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), class: 'axis' }, svg);
    for (let y = 2018; y <= 2026; y++) { const x = X(Date.parse(y + '-01-01')); el('line', { x1: x, x2: x, y1: Y(0), y2: Y(0) + 7, class: 'axis' }, svg); el('text', { x: x + 4, y: Y(0) + 26 }, svg, String(y)); }
    const tPeak = Date.parse(S.peak.date); let iPeak = 0; for (let i = 0; i < n; i++) if (tOf(i) <= tPeak) iPeak = i;
    let p1 = '', p2 = `M${X(tPeak).toFixed(1)},${Y(S.peak.value).toFixed(1)}`, area = `M${X(tOf(0)).toFixed(1)},${Y(0)}`;
    for (let i = 0; i < n; i++) { const x = X(tOf(i)).toFixed(1), y = Y(v[i]).toFixed(1); area += `L${x},${y}`; if (i <= iPeak) p1 += (i ? 'L' : 'M') + x + ',' + y; else p2 += `L${x},${y}`; }
    p1 += `L${X(tPeak).toFixed(1)},${Y(S.peak.value).toFixed(1)}`; area += `L${X(tOf(n - 1)).toFixed(1)},${Y(0)}Z`;
    el('path', { d: area, fill: 'url(#gSup)', 'data-a': 'fade', 'data-d': 1.6 }, svg);
    const evt = (date, label, dly) => { const x = X(Date.parse(date)); const gg = el('g', { class: 'ann', 'data-a': 'fade', 'data-d': dly }, svg); el('line', { x1: x, x2: x, y1: m.t - 22, y2: Y(0), stroke: 'rgba(241,239,232,.3)', 'stroke-dasharray': '3 5' }, gg); el('text', { x: x - 8, y: m.t - 12, 'text-anchor': 'end' }, gg, label); };
    evt('2022-05-09', 'Terra collapses · May 2022', 1.5); evt('2025-07-18', 'GENIUS Act signed · Jul 2025', 2.3);
    const l1 = el('path', { d: p1, fill: 'none', stroke: '#c6ff3d', 'stroke-width': 3.2, 'stroke-linejoin': 'round', pathLength: 1, 'data-draw': '', 'data-d': 0.7 }, svg); l1.style.filter = 'drop-shadow(0 0 9px rgba(198,255,61,.55))';
    const l2 = el('path', { d: p2, fill: 'none', stroke: '#ff5a26', 'stroke-width': 3.6, 'stroke-linejoin': 'round', pathLength: 1, 'data-draw': '', 'data-d': 3.1 }, svg); l2.style.filter = 'drop-shadow(0 0 9px rgba(255,90,38,.7))'; l2.style.transitionDuration = '.9s';
    const a1 = el('g', { class: 'ann', 'data-a': 'fade', 'data-d': 2.9 }, svg); el('circle', { cx: X(tPeak), cy: Y(S.peak.value), r: 6, fill: '#c6ff3d' }, a1); el('text', { x: X(tPeak) - 14, y: Y(S.peak.value) - 12, 'text-anchor': 'end', class: 'lbl-l' }, a1, 'Record $313.8B · May 17, 2026');
    const xe = X(tOf(n - 1)), ye = Y(v[n - 1]);
    const a2 = el('g', { class: 'ann', 'data-a': 'fade', 'data-d': 3.9 }, svg); el('circle', { cx: xe, cy: ye, r: 7, fill: '#ff5a26' }, a2); el('circle', { cx: xe, cy: ye, r: 15, fill: 'none', stroke: '#ff5a26', 'stroke-opacity': 0.5 }, a2); el('text', { x: xe + 2, y: ye + 46, 'text-anchor': 'end', class: 'lbl-e' }, a2, 'Dec 1, 2026'); el('text', { x: xe + 2, y: ye + 67, 'text-anchor': 'end', class: 'lbl-e' }, a2, 'about $280B');
  })();

  /* ================= S05 flow ================= */
  let flowT0 = 0; const liveEl = $('#live-flow'), RATE = 1.79e12 / (30 * 86400);
  Deck.on('s-flow', { enter() { flowT0 = performance.now(); }, step(n) { Engine.goal({ spin: n ? 0.78 : 0.38 }); if (n) Engine.kick(0.35); } });
  Engine.onFrame(() => { if (!Deck.current || Deck.current.id !== 's-flow') return; liveEl.textContent = '$' + Math.floor(RATE * (performance.now() - flowT0) / 1000).toLocaleString('en-US'); });

  /* ================= S06 countdown + globe labels ================= */
  const TARGET = Date.UTC(2027, 0, 18, 5, 0, 0);     // Jan 18, 2027, 00:00 US Eastern
  const pad = (x) => String(x).padStart(2, '0');
  let cdTimer = 0, geoSince = 0;
  function tickCd() {
    let diff = TARGET - Date.now(); const past = diff < 0; if (past) diff = -diff;
    const dd = Math.floor(diff / 864e5), hh = Math.floor(diff / 36e5) % 24, mm = Math.floor(diff / 6e4) % 60, ss = Math.floor(diff / 1e3) % 60;
    $('#cd-d').textContent = dd; $('#cd-h').textContent = pad(hh); $('#cd-m').textContent = pad(mm); $('#cd-s').textContent = pad(ss);
    $('#cd-du').textContent = dd === 1 ? 'day' : 'days';
    if (past && !tickCd.done) { tickCd.done = 1; $('#cd-eyebrow').textContent = 'The rulebook · US GENIUS Act has been in force for'; $('#cd-last').classList.add('on'); }
  }
  (function headline() { if (Date.now() >= TARGET) { $('#cd-head').innerHTML = 'The switch has <em>flipped.</em>'; } })();
  const geos = Array.from(document.querySelectorAll('.geo'));
  Deck.on('s-tminus', {
    enter() { tickCd(); clearInterval(cdTimer); cdTimer = setInterval(tickCd, 250); geoSince = Engine.time; geos.forEach(g => { g.style.opacity = 0; g._k = 0; }); },
    leave() { clearInterval(cdTimer); geos.forEach(g => g.style.opacity = 0); }
  });
  let geoLast = 0;
  Engine.onFrame((t) => {
    if (!Deck.current || Deck.current.id !== 's-tminus') return;
    const A = Engine.anchors(); if (!A) return; const settle = Math.min(1, Math.max(0, (t - geoSince - 1.9) / 0.8));
    const dt = Math.min(0.1, Math.max(0, t - geoLast)); geoLast = t; const ease = 1 - Math.exp(-dt * 7);
    const items = [];
    geos.forEach(g => {
      const a = A[g.dataset.geo]; if (!a) return; const p = Engine.project(a), lb = g._lb || (g._lb = g.querySelector('.lb'));
      const w = g._w || (g._w = lb.offsetWidth), h = g._h || (g._h = lb.offsetHeight), flip = g.classList.contains('flip');
      if (g._top == null) g._top = parseFloat(getComputedStyle(lb).top) || 0;
      const left = flip ? p.x - 20 - w : p.x - 10, right = flip ? p.x + 10 : p.x + 20 + w, top = p.y + g._top;
      // a label shows only while its box is clear of the headline and of the right margin
      const edge = Math.min(1, Math.max(0, (left - 1136) / 60)) * Math.min(1, Math.max(0, (1838 - right) / 60));
      const front = Math.min(1, Math.max(0, (p.z - 60) / 90)) * settle;
      items.push({ g, lb, p, l: left, r: right, t: top, b: top + h, front, want: front * edge > 0.02 ? edge : 0 });
    });
    // two labels never share space: the one nearer the viewer keeps it
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], c = items[j]; if (!a.want || !c.want) continue;
      if (a.l < c.r + 12 && a.r > c.l - 12 && a.t < c.b + 8 && a.b > c.t - 8) (a.p.z >= c.p.z ? c : a).want = 0;
    }
    items.forEach(it => {
      const g = it.g; g._k = (g._k || 0) + (it.want - (g._k || 0)) * ease;
      g.style.opacity = it.front.toFixed(2); it.lb.style.opacity = g._k.toFixed(2);
      g.style.transform = `translate(${it.p.x.toFixed(1)}px,${it.p.y.toFixed(1)}px)`;
    });
  });

  /* ================= S07 wall ================= */
  document.querySelectorAll('#wall .ev').forEach((e, i) => { e.dataset.a = 'up'; e.dataset.d = (0.7 + i * 0.12).toFixed(2); });
  Deck.on('s-pipes', { step(n) { Engine.params({ speed: n ? 2.4 : 1 }); Engine.goal({ alpha: n ? 0.8 : 0.5 }); } });

  /* ================= S09 price ladder ================= */
  (function buildLadder() {
    const host = $('#ch-ladder'), W = 904, H = 600, L = 20, R = 20, svg = svgRoot(host, W, H);
    defsHatch(svg, 'hE', '#ff5a26'); defsHatch(svg, 'hL', '#c6ff3d');
    const X = (q) => L + (Math.log10(q) + 4) / 7 * (W - L - R);
    const rows = [{ y: 92, t: 'Cards' }, { y: 246, t: 'Stablecoins' }, { y: 400, t: 'Where machines pay' }], bh = 58;
    el('text', { x: L, y: 28, style: 'letter-spacing:.18em' }, svg, 'PAYMENT SIZE · LOG SCALE');
    const ticks = [[0.0001, '$0.0001'], [0.001, '$0.001'], [0.01, '1¢'], [0.1, '10¢'], [1, '$1'], [10, '$10'], [100, '$100'], [1000, '$1,000']];
    ticks.forEach(([q, s], i) => { const lastT = i === ticks.length - 1; el('line', { x1: X(q), x2: X(q), y1: 56, y2: 506, class: 'grid' }, svg); el('text', { x: X(q) + (lastT ? 2 : 0), y: 532, 'text-anchor': lastT ? 'end' : 'middle' }, svg, s); });
    el('line', { x1: L, x2: W - R, y1: 506, y2: 506, class: 'axis' }, svg);
    rows.forEach(r => el('text', { x: L, y: r.y - 12, class: 'zone-l', fill: '#f1efe8', style: 'fill:#c9c7bf;letter-spacing:.16em' }, svg, r.t.toUpperCase()));
    const bar = (row, a, b, fill, dly, stroke) => { const r = el('rect', { x: X(a), y: rows[row].y, width: X(b) - X(a), height: bh, fill, 'data-a': 'grow', 'data-d': dly }, svg); r.style.transformBox = 'fill-box'; if (stroke) { r.setAttribute('stroke', stroke); r.setAttribute('stroke-width', 1.2); } return r; };
    const lab = (row, a, b, s, dly, fill, dy) => el('text', { x: (X(a) + X(b)) / 2, y: rows[row].y + (dy || bh / 2 + 5), 'text-anchor': 'middle', 'data-a': 'fade', 'data-d': dly, style: `fill:${fill};font-size:14.5px;font-weight:700;letter-spacing:.06em` + (fill === '#f1efe8' ? ';paint-order:stroke;stroke:rgba(5,6,7,.92);stroke-width:6px;stroke-linejoin:round' : '') }, svg, s);
    // cards
    const dead = el('rect', { x: X(0.0001), y: rows[0].y, width: X(0.31) - X(0.0001), height: bh, fill: 'none', stroke: 'rgba(255,90,38,.55)', 'stroke-dasharray': '5 6', 'data-a': 'fade', 'data-d': 1.2 }, svg);
    lab(0, 0.0001, 0.31, 'FEE EXCEEDS THE PRICE', 1.5, '#ff5a26');
    bar(0, 0.31, 10, 'url(#hE)', 1.7); lab(0, 0.31, 10, 'fee 6–100%', 2.0, '#f1efe8');
    bar(0, 10, 1000, '#ff5a26', 1.9); lab(0, 10, 1000, 'fee under 6%', 2.2, '#160803');
    // stablecoins
    bar(1, 0.01, 1000, '#c6ff3d', 2.3); lab(1, 0.01, 1000, 'settled payment by payment', 2.7, '#0c1003');
    bar(1, 0.0001, 0.01, 'url(#hL)', 2.5); lab(1, 0.0001, 0.01, 'batched in sessions', 2.9, '#f1efe8');
    // machines
    bar(2, 0.0001, 0.1, '#f1efe8', 3.2); lab(2, 0.0001, 0.1, '87% of x402 payments', 3.6, '#0a0b0c');
    const gx = X(0.31), gl = el('g', { 'data-a': 'fade', 'data-d': 3.9 }, svg);
    el('line', { x1: gx, x2: gx, y1: rows[0].y - 14, y2: rows[2].y + bh + 16, stroke: '#ff5a26', 'stroke-width': 2, 'stroke-dasharray': '2 5' }, gl);
    el('text', { x: gx + 12, y: rows[2].y + bh / 2 - 4, style: 'fill:#ff5a26;font-size:15px;font-weight:700;letter-spacing:.04em' }, gl, '31¢: where a card fee');
    el('text', { x: gx + 12, y: rows[2].y + bh / 2 + 18, style: 'fill:#ff5a26;font-size:15px;font-weight:700;letter-spacing:.04em' }, gl, 'equals the payment');
    el('text', { x: L, y: 572, 'data-a': 'fade', 'data-d': 4.2, style: 'fill:#c9c7bf;font-size:15.5px;letter-spacing:.02em' }, svg, 'Nearly everything machines buy sits where cards cannot go.');
  })();

  /* ================= S10 terminal + packet ================= */
  (function header() {
    const lines = Array.from(document.querySelectorAll('#term-body .ln')), pk = $('#fv-p'), A = $('#fv-a'), B = $('#fv-b'), mt = $('#mt-time'), mc = $('#mt-cost');
    const L0 = 170, L1 = 664 - 170;
    function send(txt, color, rev, at) {
      Deck.later(() => {
        pk.textContent = txt; pk.style.color = color; const w = pk.offsetWidth || 80;
        const from = rev ? L1 - w : L0, to = rev ? L0 : L1 - w;
        pk.animate([{ left: from + 'px', opacity: 0 }, { left: from + (to - from) * 0.12 + 'px', opacity: 1, offset: 0.12 }, { left: from + (to - from) * 0.88 + 'px', opacity: 1, offset: 0.88 }, { left: to + 'px', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.65,0,.35,1)' });
        Sfx.tick(rev ? 520 : 780, 0.05);
      }, at);
    }
    const showLines = (idx, at) => idx.forEach((i, k) => Deck.later(() => lines[i].classList.add('on'), at + k * 90));
    function play(base) {
      lines.forEach(l => l.classList.remove('on')); A.classList.remove('lit'); B.classList.remove('lit'); mt.textContent = '0.0s'; mc.textContent = '$0';
      const T = (base + 1.2) * 1000;
      showLines([0, 1, 2], T); send('GET', '#86e1ff', false, T);
      showLines([3, 4, 5, 6, 7], T + 1300); send('402 · pay $0.002', '#ff5a26', true, T + 1300);
      showLines([8, 9, 10], T + 2900); send('GET + signed USDC', '#c6ff3d', false, T + 2900);
      showLines([11, 12, 13], T + 4300); send('200 OK', '#c6ff3d', true, T + 4300);
      Deck.later(() => { A.classList.add('lit'); B.classList.add('lit'); Engine.kick(0.4); }, T + 5200);
      for (let i = 0; i <= 14; i++) Deck.later(() => { mt.textContent = (i / 10).toFixed(1) + 's'; }, T + 4300 + i * 60);
      Deck.later(() => { mc.textContent = '<0.1¢'; }, T + 5200);
    }
    function done() { lines.forEach(l => l.classList.add('on')); A.classList.add('lit'); B.classList.add('lit'); mt.textContent = '1.4s'; mc.textContent = '<0.1¢'; }
    Deck.on('s-header', { enter(step, base) { if (step > 0) done(); else play(base); }, leave() { } });
  })();

  /* ================= S12 x402 chart ================= */
  (function buildX402() {
    const host = $('#ch-x402'), W = 1060, H = 500, svg = svgRoot(host, W, H), M = DATA.x402.monthly;
    defsHatch(svg, 'hatch', '#ff5a26', 0.2);
    const base = 384, top = 78, maxV = 58e6, bw = 50, gap = (W - 30 - bw * M.length) / (M.length - 1);
    const X = (i) => 14 + i * (bw + gap), Hh = (q) => q / maxV * (base - top);
    el('line', { x1: 0, x2: W, y1: base, y2: base, class: 'axis' }, svg);
    el('text', { x: 0, y: 22, style: 'letter-spacing:.18em' }, svg, 'x402 PAYMENTS PER MONTH · DOLLARS SETTLED BELOW');
    M.forEach((mth, i) => {
      const hot = i >= 1 && i <= 3, part = i === M.length - 1, h = Math.max(3, Hh(mth.txs));
      const r = el('rect', { x: X(i), y: base - h, width: bw, height: h, fill: hot ? 'url(#hatch)' : '#c6ff3d', 'data-a': 'growy', 'data-d': (0.7 + i * 0.07).toFixed(2), opacity: part ? 0.55 : 1 }, svg); r.style.transformBox = 'fill-box'; r.style.transformOrigin = '50% 100%';
      if (hot) { r.setAttribute('stroke', '#ff5a26'); r.setAttribute('stroke-width', 1.5); }
      el('text', { x: X(i) + bw / 2, y: base - h - 10, 'text-anchor': 'middle', class: 'vlab', 'data-a': 'fade', 'data-d': (1.3 + i * 0.07).toFixed(2) }, svg, (mth.txs / 1e6).toFixed(mth.txs < 1e7 ? 1 : 1) + 'M');
      el('text', { x: X(i) + bw / 2, y: base + 24, 'text-anchor': 'middle' }, svg, mth.month.slice(0, 3).toUpperCase() + (part ? '*' : ''));
      el('text', { x: X(i) + bw / 2, y: base + 46, 'text-anchor': 'middle', class: 'dol' }, svg, '$' + (mth.vol >= 1e6 ? (mth.vol / 1e6).toFixed(1) + 'M' : Math.round(mth.vol / 1e3) + 'K'));
    });
    const yr = (i0, i1, s) => { const x0 = X(i0), x1 = X(i1) + bw; el('line', { x1: x0, x2: x1, y1: base + 62, y2: base + 62, class: 'axis' }, svg); el('text', { x: (x0 + x1) / 2, y: base + 84, 'text-anchor': 'middle' }, svg, s); };
    yr(0, 2, '2025'); yr(3, 13, '2026');
    const ga = el('g', { 'data-a': 'fade', 'data-d': 2.6 }, svg);
    el('text', { x: X(3) + bw + 22, y: top + 36, style: 'fill:#ff5a26;font-size:16.5px;font-weight:700;letter-spacing:.03em' }, ga, 'A memecoin pay-to-mint loop:');
    el('text', { x: X(3) + bw + 22, y: top + 60, style: 'fill:#ff5a26;font-size:16.5px;font-weight:700;letter-spacing:.03em' }, ga, '107M payments in two months,');
    el('text', { x: X(3) + bw + 22, y: top + 84, style: 'fill:#ff5a26;font-size:16.5px;font-weight:700;letter-spacing:.03em' }, ga, '51% of the all-time count.');
    const gb = el('g', { 'data-a': 'fade', 'data-d': 3.1 }, svg), fy = base - Hh(7.4e6) - 40;
    el('path', { d: `M${X(4)},${fy + 12}V${fy}H${X(9) + bw}V${fy + 12}`, fill: 'none', stroke: '#c6ff3d', 'stroke-width': 1.5 }, gb);
    el('text', { x: (X(4) + X(9) + bw) / 2, y: fy - 12, 'text-anchor': 'middle', style: 'fill:#c6ff3d;font-size:16.5px;font-weight:700;letter-spacing:.03em' }, gb, 'The production floor: 4 to 6 million a month');
  })();

  /* ================= S15 flow axis ================= */
  (function buildFlowAxis() {
    const host = $('#ch-flowaxis'), W = 1728, H = 124, svg = svgRoot(host, W, H), lo = -1, hi = Math.log10(3200);
    const X = (q) => 30 + (Math.log10(q) - lo) / (hi - lo) * (W - 60), y = 78;
    el('line', { x1: 0, x2: W, y1: y, y2: y, class: 'axis' }, svg);
    [[0.1, '$0.1T'], [1, '$1T'], [10, '$10T'], [100, '$100T'], [1000, '$1,000T']].forEach(([q, s]) => { el('line', { x1: X(q), x2: X(q), y1: y - 6, y2: y + 6, class: 'axis' }, svg); el('text', { x: X(q), y: y + 28, 'text-anchor': 'middle', style: 'fill:#565c66;font-size:13px' }, svg, s); });
    const pts = [[0.39, 'Stablecoin payments, 2025 actual', '$0.39T', -1, '#f1efe8', 0.2], [18, 'Visa, all volume, FY2026', '$18T', -1, '#8d929b', 0.45], [100, 'Citi: 2030 at 50× velocity', '~$100T', -1, '#c6ff3d', 0.7], [719, 'Chainalysis: 2035 baseline', '$719T', -1, '#c6ff3d', 0.95], [1500, 'Chainalysis: 2035 high case', '$1.5 quadrillion', 1, '#ff5a26', 1.2]];
    pts.forEach(([q, name, val, side, colr, dly]) => {
      const x = X(q), g = el('g', { 'data-a': 'fade', 'data-d': (1.5 + dly).toFixed(2) }, svg);
      const up = side > 0;          // second tier: the label that does not fit on the first row
      el('line', { x1: x, x2: x, y1: y, y2: y - (up ? 88 : 26), stroke: colr, 'stroke-width': 1.5 }, g); el('circle', { cx: x, cy: y, r: up ? 9 : 7, fill: colr }, g);
      if (up) el('circle', { cx: x, cy: y, r: 17, fill: 'none', stroke: colr, 'stroke-opacity': 0.5 }, g);
      const anchor = up ? 'end' : 'middle', tx = up ? x + 8 : x;
      el('text', { x: tx, y: y - (up ? 116 : 52), 'text-anchor': anchor, style: `fill:${colr};font-family:var(--f-sans);font-stretch:62%;font-weight:900;font-size:${up ? 38 : 32}px;letter-spacing:0` }, g, val);
      el('text', { x: tx, y: y - (up ? 96 : 34), 'text-anchor': anchor, style: 'fill:#8d929b;font-size:12.5px;letter-spacing:.06em' }, g, name.toUpperCase());
    });
  })();
  Deck.on('s-fc', { step(n) { if (n) Engine.kick(0.3); } });

  /* ================= S16 doubling grid ================= */
  (function doubling() {
    const cv = $('#dbl-cv'), c = cv.getContext('2d'), S = 1120, num = $('#dbl-num'), lab = $('#dbl-lab'), bar = $('#dbl-bar'), tick = $('#dbl-tick');
    const xy = new Uint8Array(4096 * 2);
    for (let i = 0; i < 4096; i++) { let x = 0, y = 0; for (let b = 0; b < 6; b++) { x |= ((i >> (2 * b)) & 1) << b; y |= ((i >> (2 * b + 1)) & 1) << b; } xy[i * 2] = x; xy[i * 2 + 1] = y; }
    const BASE = 5087812 / (31 * 86400), VISA = 281e9 / (365 * 86400);
    let k = 0, t = 1, raf = 0, running = false, last = 0, hold = 0;
    const side = (q) => Math.pow(2, Math.ceil(q / 2));
    function draw() {
      const gPrev = side(Math.max(0, k - 1)), gNext = side(k), e = t < 1 ? 1 - Math.pow(1 - t, 3) : 1, g = gPrev + (gNext - gPrev) * e, cell = S / g, pad = Math.max(0.6, cell * 0.07);
      c.clearRect(0, 0, S, S);
      const nOld = k === 0 ? 0 : Math.pow(2, k - 1), nNew = Math.pow(2, k);
      for (let i = 0; i < nNew; i++) {
        const x = xy[i * 2] * cell, y = xy[i * 2 + 1] * cell; if (x > S || y > S) continue;
        if (i < nOld) c.fillStyle = 'rgba(198,255,61,0.92)'; else { const a = k === 0 ? 1 : e; c.fillStyle = `rgba(${Math.round(198 + 57 * (1 - a))},255,${Math.round(61 + 180 * (1 - a))},${0.92 * a})`; }
        c.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);
      }
    }
    function readout() {
      const val = BASE * Math.pow(2, k);
      num.textContent = val < 10 ? val.toFixed(1) : Math.round(val).toLocaleString('en-US');
      lab.textContent = k === 0 ? 'x402 · October 2026' : `Doubling ${String(k).padStart(2, '0')} of 12`;
      bar.style.width = Math.min(100, Math.log2(val / BASE) / Math.log2(VISA / BASE) * 100).toFixed(1) + '%';
      tick.textContent = k === 0 ? '1 square = 1.9 payments a second' : `${Math.pow(2, k).toLocaleString('en-US')} squares`;
    }
    function loop(now) {
      if (!running) return; const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
      if (t < 1) { t = Math.min(1, t + dt / 0.34); draw(); }
      else if (k < 12) { hold += dt; if (hold > (k === 0 ? 0.9 : 0.2)) { hold = 0; k++; t = 0; readout(); Sfx.tick(300 + k * 70, 0.05); } }
      else { running = false; lab.textContent = 'x402 × 4,096 · nearly Visa'; Engine.kick(0.7); flash(); return; }
      raf = requestAnimationFrame(loop);
    }
    function reset(final) { cancelAnimationFrame(raf); k = final ? 12 : 0; t = 1; hold = 0; draw(); readout(); if (final) lab.textContent = 'x402 × 4,096 · nearly Visa'; }
    Deck.on('s-dbl', {
      enter(step, base) { reset(step > 0); if (step > 0) return; Deck.later(() => { running = true; last = performance.now(); raf = requestAnimationFrame(loop); }, (base + 1.5) * 1000); },
      leave() { running = false; cancelAnimationFrame(raf); }
    });
    reset(false);
  })();

  /* ================= S17 calculator ================= */
  (function calc() {
    const s1 = $('#c-s1'), s2 = $('#c-s2'), s3 = $('#c-s3'), btns = Array.from(document.querySelectorAll('.presets button'));
    const VISA_S = 281e9 / (365 * 86400), ALL_S = 1.6e12 / (365 * 86400);
    const pct = (s) => ((s.value - s.min) / (s.max - s.min) * 100).toFixed(1) + '%';
    function ratio(r) { if (r >= 100) return big(r, 0) + '×'; if (r >= 10) return r.toFixed(0) + '×'; if (r >= 1) return r.toFixed(1) + '×'; if (r >= 0.01) return (r * 100).toFixed(r < 0.1 ? 1 : 0) + '%'; if (r >= 0.0001) return (r * 100).toFixed(2) + '%'; return '<0.01%'; }
    function setBar(id, r) { const b = $('#c-b' + id), m = $('#c-m' + id), w = Math.max(0, Math.min(1, (Math.log10(r) + 4) / 7)); b.style.width = (w * 100).toFixed(1) + '%'; b.classList.toggle('over', r >= 1); m.textContent = ratio(r); m.classList.toggle('over', r >= 1); }
    function update(fromUser) {
      const agents = Math.pow(10, +s1.value), perDay = Math.pow(10, +s2.value), avg = Math.pow(10, +s3.value);
      [s1, s2, s3].forEach(s => s.style.setProperty('--p', pct(s)));
      $('#c-v1').textContent = big(agents, 1); $('#c-v2').textContent = perDay >= 100 ? Math.round(perDay).toLocaleString('en-US') : perDay >= 10 ? perDay.toFixed(0) : perDay.toFixed(1); $('#c-v3').textContent = smallMoney(avg);
      const perSec = agents * perDay / 86400, perYear = agents * perDay * 365, usd = perYear * avg;
      const o1 = $('#c-o1'), o2 = $('#c-o2');
      o1.textContent = perSec < 100 ? perSec.toFixed(1) : big(perSec, 1); o2.textContent = '$' + big(usd, 1);
      o1.classList.toggle('hot', perSec >= VISA_S); o2.classList.toggle('hot', usd >= 18e12);
      $('#c-o1s').textContent = big(agents * perDay, 1) + ' payments a day'; $('#c-o2s').textContent = '$' + big(usd / 365, 1) + ' a day';
      setBar(1, perSec / VISA_S); setBar(2, perSec / ALL_S); setBar(3, usd / 18e12); setBar(4, usd / 120e12); setBar(5, usd / 719e12);
      const heat = Math.max(0, Math.min(1, Math.log10(perSec + 1) / 9));
      if (Deck.current && Deck.current.id === 's-calc') { Engine.params({ traffic: 0.04 + 0.96 * heat * heat, speed: 0.5 + heat * 2.6 }); Engine.goal({ alpha: 0.34 + 0.5 * heat }); }
      if (fromUser) btns.forEach(b => b.classList.remove('on'));
    }
    [s1, s2, s3].forEach(s => s.addEventListener('input', () => update(true)));
    function preset(b, animate) {
      const tgt = b.dataset.p.split(',').map(Number), from = [+s1.value, +s2.value, +s3.value], t0 = performance.now(), dur = animate ? 900 : 0;
      btns.forEach(x => x.classList.toggle('on', x === b));
      const stepFn = (now) => { const t = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - Math.pow(1 - t, 3); s1.value = from[0] + (tgt[0] - from[0]) * e; s2.value = from[1] + (tgt[1] - from[1]) * e; s3.value = from[2] + (tgt[2] - from[2]) * e; update(false); if (t < 1) requestAnimationFrame(stepFn); };
      requestAnimationFrame(stepFn); if (animate) { Engine.kick(0.45); Sfx.tick(520, 0.06); }
    }
    btns.forEach(b => b.addEventListener('click', () => preset(b, true)));
    Deck.on('s-calc', { steps: 3, enter(step) { preset(btns[Math.min(3, step)], false); }, step(n, dir, instant) { preset(btns[Math.min(3, n)], !instant); if (n === 3 && !instant) flash(); } });
    update(false);
  })();

  /* ================= S19 timeline ================= */
  Deck.on('s-time', { step(n) { Engine.kick(0.22 + n * 0.08); if (n === 4) flash(); } });

  /* ================= S14 / S22 ================= */
  Deck.on('s-anchors', { enter() { Deck.later(() => { Engine.kick(1.2); }, 900); } });
  Deck.on('s-close', {
    step(n, dir, instant) { if (n >= 1) { Engine.scene('nova'); if (!instant) { flash(); Sfx.boom(); } } else Engine.scene('dust'); }
  });
  Deck.on('s-comp', { step(n) { if (n) Engine.kick(0.4); } });
})();
