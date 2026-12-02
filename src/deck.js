/* ===================================================================
   Deck controller: stage scaling, navigation, build steps, reveals,
   counters, chrome, overview, optional sound.
   =================================================================== */
const Sfx = (() => {
  let ctx = null, on = false, master = null;
  function ensure() {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false; ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume(); return true;
  }
  function noise(d) { const n = Math.floor(ctx.sampleRate * d), b = ctx.createBuffer(1, n, ctx.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = Math.random() * 2 - 1; const s = ctx.createBufferSource(); s.buffer = b; return s; }
  function whoosh() {
    if (!on) return; const t = ctx.currentTime, d = 1.2, s = noise(d), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(220, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.42); f.frequency.exponentialRampToValueAtTime(260, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(master); s.start(t);
  }
  function tick(freq, vol) {
    if (!on) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(freq || 880, t); g.gain.setValueAtTime(vol || 0.07, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.1);
  }
  function boom() {
    if (!on) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.6); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.0);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 2.1);
    const s = noise(1.6), f = ctx.createBiquadFilter(), g2 = ctx.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(120, t + 1.5);
    g2.gain.setValueAtTime(0.35, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 1.6); s.connect(f); f.connect(g2); g2.connect(master); s.start(t);
  }
  return { toggle() { if (!on) { if (!ensure()) return false; on = true; } else on = false; return on; }, whoosh, tick, boom, get on() { return on; } };
})();

const Deck = (() => {
  'use strict';
  const stage = document.getElementById('stage');
  const slides = Array.from(document.querySelectorAll('.slide'));
  const hooks = {};
  const ACTS = ['Prologue', 'Act I · The dollar became software', 'Act II · The new customer', 'Act III · The explosion', 'Sources'];
  let cur = -1, step = 0, timers = [], wheelLock = 0, idleT = 0;
  const $ = (s, r) => (r || document).querySelector(s);

  /* ----- text splitting ----- */
  function splitAll() {
    document.querySelectorAll('[data-split]').forEach(el => {
      const mode = el.dataset.split; let i = 0;
      const walk = (node) => {
        Array.from(node.childNodes).forEach(ch => {
          if (ch.nodeType === 3) {
            const frag = document.createDocumentFragment();
            ch.textContent.split(/(\s+)/).forEach(p => {
              if (!p) return;
              if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
              if (mode === 'chars') {
                const w = document.createElement('span'); w.style.display = 'inline-block'; w.style.whiteSpace = 'nowrap';
                for (const c of p) { const s = document.createElement('span'); s.className = 'ch'; s.textContent = c; s.style.setProperty('--i', i++); w.appendChild(s); }
                frag.appendChild(w);
              } else {
                const w = document.createElement('span'); w.className = 'w'; const wi = document.createElement('span'); wi.className = 'wi'; wi.textContent = p; wi.style.setProperty('--i', i++); w.appendChild(wi); frag.appendChild(w);
              }
            });
            node.replaceChild(frag, ch);
          } else if (ch.nodeType === 1 && ch.tagName !== 'svg') walk(ch);
        });
      };
      walk(el);
    });
  }

  /* ----- reveal ----- */
  const SEL = '[data-a],[data-split],[data-count],[data-draw]';
  const stepOf = (el) => { const s = el.closest('[data-step]'); return s ? +s.dataset.step : 0; };
  const maxStep = (sl) => { let m = 0; sl.querySelectorAll('[data-step]').forEach(e => { m = Math.max(m, +e.dataset.step); }); const h = hooks[sl.id]; if (h && h.steps) m = Math.max(m, h.steps); return m; };
  const delayOf = (el) => { if (el.dataset.d != null) return parseFloat(el.dataset.d); const host = el.parentElement && el.parentElement.closest('[data-a],[data-split]'); return host && host.dataset.d != null ? parseFloat(host.dataset.d) : 0; };

  const ROMAN = ['', 'I', 'II', 'III'];
  function playAct(a) { const e = $('#act'); if (!e) return; e.querySelector('.a-n').textContent = 'Act ' + ROMAN[a]; e.querySelector('.a-t').textContent = ACTS[a].split(' · ')[1]; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); }

  function fmt(v, dec, sep) { const s = v.toFixed(dec); if (!sep) return s; const p = s.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.'); }
  function runCount(el, delay) {
    const to = parseFloat(el.dataset.count), dec = +(el.dataset.dec || 0), sep = el.dataset.sep === '1' || to >= 10000, dur = 1500;
    const id = (el._cid = (el._cid || 0) + 1); const t0 = performance.now() + delay * 1000;
    el.textContent = fmt(0, dec, sep);
    const tickFn = (now) => {
      if (el._cid !== id) return; const t = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(1 - t, 4);
      el.textContent = fmt(to * e, dec, sep); if (t < 1) requestAnimationFrame(tickFn); else el.textContent = fmt(to, dec, sep);
    };
    requestAnimationFrame(tickFn);
  }
  function show(el, base, instant) {
    const d = instant ? 0 : delayOf(el) + base;
    el.style.setProperty('--d', d + 's');
    if (instant) { el.style.transitionDuration = '0s'; requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transitionDuration = ''; })); }
    el.classList.add('in');
    if (el.dataset.count != null) { if (instant) { el._cid = (el._cid || 0) + 1; el.textContent = fmt(parseFloat(el.dataset.count), +(el.dataset.dec || 0), el.dataset.sep === '1' || parseFloat(el.dataset.count) >= 10000); } else runCount(el, d); }
  }
  function hide(el) { el.classList.remove('in'); if (el.dataset.count != null) { el._cid = (el._cid || 0) + 1; el.textContent = '0'; } }
  function revealUpTo(sl, n, base, instant) { sl.querySelectorAll(SEL).forEach(el => { if (stepOf(el) <= n) show(el, stepOf(el) === 0 || instant ? base : 0, instant && stepOf(el) > 0); }); }
  function reset(sl) { sl.querySelectorAll(SEL).forEach(hide); }

  /* ----- timers that die with the slide ----- */
  function later(fn, ms) { const id = setTimeout(fn, ms); timers.push(id); return id; }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  /* ----- chrome ----- */
  const prog = $('#progress'), cBr = $('.c-br'), cTr = $('.c-tr'), cTl = $('.c-tl');
  function buildChrome() {
    let h = '', lastAct = null;
    slides.forEach((s, i) => { if (lastAct !== null && s.dataset.act !== lastAct) h += '<i class="gap"></i>'; lastAct = s.dataset.act; h += `<i data-i="${i}"></i>`; });
    prog.innerHTML = h;
    const ov = $('#overview .grid'); ov.innerHTML = slides.map((s, i) => `<button data-i="${i}"><b>${String(i + 1).padStart(2, '0')} · ${ACTS[+s.dataset.act].split(' · ')[0]}</b><span>${s.dataset.name}</span></button>`).join('');
    ov.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; toggleOverview(false); go(+b.dataset.i, 1); });
  }
  function updateChrome() {
    prog.querySelectorAll('i[data-i]').forEach(i => { const n = +i.dataset.i; i.className = n === cur ? 'cur' : (n < cur ? 'done' : ''); });
    cBr.innerHTML = `${String(cur + 1).padStart(2, '0')} <span>/ ${slides.length}</span>`;
    const a = ACTS[+slides[cur].dataset.act].split(' · ');
    cTr.innerHTML = a.length > 1 ? `<b>${a[0]}</b> · ${a[1]}` : `<b>${a[0]}</b>`;
    const first = cur === 0; cTl.classList.toggle('hide', first); cTr.classList.toggle('hide', first);
    document.querySelectorAll('#overview button').forEach((b, i) => b.classList.toggle('cur', i === cur));
    try { history.replaceState(null, '', '#' + (cur + 1)); } catch (e) { }
  }

  /* ----- navigation ----- */
  function go(n, dir, instant) {
    n = Math.max(0, Math.min(slides.length - 1, n)); if (n === cur) return;
    const prev = slides[cur], next = slides[n];
    clearTimers();
    slides.forEach(s => { if (s !== prev && s.classList.contains('is-leaving')) { s.classList.remove('is-leaving', 'back'); reset(s); } });
    if (prev) {
      const h = hooks[prev.id]; if (h && h.leave) h.leave();
      prev.classList.remove('is-active'); prev.classList.add('is-leaving'); if (dir < 0) prev.classList.add('back');
      setTimeout(() => { if (prev.classList.contains('is-leaving')) { prev.classList.remove('is-leaving', 'back'); reset(prev); } }, 560);
    }
    cur = n; step = dir < 0 ? maxStep(next) : 0;
    reset(next); next.classList.add('is-active');
    let base = prev && !instant ? 0.38 : 0.1;
    if (prev && dir > 0 && !instant && next.dataset.act !== prev.dataset.act && ROMAN[+next.dataset.act]) { playAct(+next.dataset.act); base += 0.95; }
    requestAnimationFrame(() => requestAnimationFrame(() => revealUpTo(next, step, base, dir < 0)));
    Engine.scene(next.dataset.scene);
    document.documentElement.style.setProperty('--scrim', next.dataset.scrim || 0);
    updateChrome(); Sfx.whoosh();
    const h = hooks[next.id]; if (h && h.enter) h.enter(step, base);
    if (h && h.step && step > 0) for (let k = 1; k <= step; k++) h.step(k, 1, true);
    $('#help').classList.toggle('hide', cur !== 0);
  }
  function nextStep() {
    const sl = slides[cur];
    if (step < maxStep(sl)) { step++; sl.querySelectorAll(SEL).forEach(el => { if (stepOf(el) === step) show(el, 0); }); const h = hooks[sl.id]; if (h && h.step) h.step(step, 1); Sfx.tick(660, 0.05); }
    else go(cur + 1, 1);
  }
  function prevStep() {
    const sl = slides[cur];
    if (step > 0) { sl.querySelectorAll(SEL).forEach(el => { if (stepOf(el) === step) hide(el); }); step--; const h = hooks[sl.id]; if (h && h.step) h.step(step, -1); }
    else go(cur - 1, -1);
  }
  function toggleOverview(force) { const o = $('#overview'); const open = force == null ? !o.classList.contains('open') : force; o.classList.toggle('open', open); }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 1400); }

  function fit() {
    const W = window.innerWidth, H = window.innerHeight, s = Math.min(W / 1920, H / 1080), ox = (W - 1920 * s) / 2, oy = (H - 1080 * s) / 2;
    stage.style.transform = `translate(${ox}px,${oy}px) scale(${s})`;
    Engine.resize(W, H, s, ox, oy);
  }

  function bind() {
    window.addEventListener('resize', fit);
    (function watchDpr() { if (!window.matchMedia) return; const mq = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`); if (mq.addEventListener) mq.addEventListener('change', () => { fit(); watchDpr(); }, { once: true }); })();
    document.addEventListener('keydown', e => {
      if (e.target && e.target.tagName === 'INPUT') { if (e.key.startsWith('Arrow')) return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if ($('#overview').classList.contains('open')) { if (k === 'Escape' || k === 'g' || k === 'G') toggleOverview(false); return; }
      if (k === 'ArrowRight' || k === 'PageDown' || k === ' ' || k === 'Enter' || k === 'ArrowDown') { e.preventDefault(); nextStep(); }
      else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'Backspace' || k === 'ArrowUp') { e.preventDefault(); prevStep(); }
      else if (k === 'Home') go(0, -1); else if (k === 'End') go(slides.length - 1, 1);
      else if (k === 'g' || k === 'G' || k === 'Escape') toggleOverview();
      else if (k === 'f' || k === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => { }); }
      else if (k === 's' || k === 'S') toast(Sfx.toggle() ? 'Sound on' : 'Sound off');
    });
    stage.addEventListener('click', e => {
      if (e.target.closest('[data-interactive],input,button,a')) return;
      const r = e.clientX / window.innerWidth; if (r < 0.18) prevStep(); else nextStep();
    });
    window.addEventListener('wheel', e => { const now = Date.now(); if (now < wheelLock || Math.abs(e.deltaY) < 12) return; if ($('#overview').classList.contains('open')) return; wheelLock = now + 750; if (e.deltaY > 0) nextStep(); else prevStep(); }, { passive: true });
    let tx = 0, ty = 0, tskip = false;
    // A swipe that starts on a control (slider, preset button, link) or with the overview open is not slide navigation.
    window.addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; const t = e.target; tskip = !!(t && t.closest && t.closest('[data-noswipe],input,button,a')) || $('#overview').classList.contains('open'); }, { passive: true });
    window.addEventListener('touchend', e => { if (tskip) return; const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) nextStep(); else prevStep(); } }, { passive: true });
    const wake = () => { document.body.style.cursor = ''; clearTimeout(idleT); idleT = setTimeout(() => { document.body.style.cursor = 'none'; }, 3200); };
    window.addEventListener('pointermove', wake); wake();
    document.querySelectorAll('input[type=range]').forEach(i => i.addEventListener('pointerup', () => i.blur()));
    window.addEventListener('hashchange', () => { const n = parseInt(location.hash.slice(1), 10); if (n && n - 1 !== cur) go(n - 1, 1); });
  }

  function start() {
    splitAll(); buildChrome(); bind(); fit();
    const n = parseInt(location.hash.slice(1), 10);
    go(n && n >= 1 && n <= slides.length ? n - 1 : 0, 1, true);
  }

  return {
    start, go, next: nextStep, prev: prevStep, later, fit, toast,
    on: (id, h) => { hooks[id] = h; },
    get index() { return cur; }, get step() { return step; }, get max() { return maxStep(slides[cur]); }, get current() { return slides[cur]; }, slides
  };
})();
