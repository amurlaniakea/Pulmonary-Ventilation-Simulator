// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
  'use strict';

  const I = window.RespI18n, P = window.RespPhysics, PR = window.RespPresets, C = window.RespCharts, A = window.RespAnatomy;
  const t = I.t;
  const $ = (id) => document.getElementById(id);
  const H = 0.005;            // paso de integración (s)
  const WINDOW = 12;          // ventana de las curvas (s)
  const SAMPLE = 0.02;        // período de muestreo del historial (s)
  const MINUS = '\u2212';

  const SLIDERS = [
    { key: 'cl', label: 'ctl.cl', unit: 'L/cmH₂O', dec: 3 },
    { key: 'ccw', label: 'ctl.ccw', unit: 'L/cmH₂O', dec: 3 },
    { key: 'raw', label: 'ctl.raw', unit: 'cmH₂O·s/L', dec: 1 },
    { key: 'rr', label: 'ctl.rr', unit: '/min', dec: 0 },
    { key: 'pmusMax', label: 'ctl.pmus', unit: 'cmH₂O', dec: 1, mode: 'spont' },
    { key: 'dpControl', label: 'ctl.dp', unit: 'cmH₂O', dec: 1, mode: 'pcv' },
    { key: 'peep', label: 'ctl.peep', unit: 'cmH₂O', dec: 0 },
  ];
  const SIGNALS = [['pao', 'sig.pao', 'var(--c-pao)'], ['palv', 'sig.palv', 'var(--c-palv)'], ['ppl', 'sig.ppl', 'var(--c-ppl)'],
    ['pmus', 'sig.pmus', 'var(--c-pmus)'], ['ptp', 'sig.ptp', 'var(--c-ptp)']];

  const app = {
    presetId: 'healthy', params: PR.params('healthy'), sim: null, hist: [], lastSample: 0, acc: 0, last: 0, uiAcc: 1,
    running: true, speed: 1, visible: {}, pvSig: 'ptp', ghost: null, ghostDirty: true, ghostAt: 0, custom: false,
    theme: null, phaseKey: '', rig: null,
  };

  // ------------------------------------------------------------------ utilidades
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const richHtml = (s) => esc(s).replace(/_([A-Za-z]+)/g, '<sub>$1</sub>');
  const num = (v, d) => (v < 0 && Math.abs(v) >= Math.pow(10, -d) / 2 ? MINUS : '') + Math.abs(v).toFixed(d);
  const par = (v, d) => (v < 0 && Math.abs(v) >= Math.pow(10, -d) / 2 ? '(' + num(v, d) + ')' : num(v, d));
  const store = {
    get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* almacenamiento no disponible */ } },
  };

  function applyI18n(root) {
    for (const node of (root || document).querySelectorAll('[data-i18n]')) {
      const s = t(node.getAttribute('data-i18n'));
      if (node instanceof SVGElement) A.rich(node, s);
      else if (node.tagName === 'OPTION') node.textContent = s.replace(/_/g, '');
      else node.innerHTML = richHtml(s);
    }
    for (const node of (root || document).querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.getAttribute('data-i18n-aria')));
    document.documentElement.lang = I.getLang();
    document.title = t('app.title') + ' · ' + t('app.subtitle').split(':')[0];
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('on'), 1800);
  }

  // ----------------------------------------------------------------- simulación
  function sample() {
    const s = app.sim, c = s.cur, T = P.timing(app.params);
    app.hist.push({ t: s.time, pao: c.pao, palv: c.palv, ppl: c.ppl, pmus: c.pmus, ptp: c.ptp, flow: c.flow, v: s.v, insp: s.phase * T.period < T.ti });
    while (app.hist.length && app.hist[0].t < s.time - WINDOW - 1) app.hist.shift();
  }

  function advance(dtSim) {
    app.acc += dtSim;
    while (app.acc >= H) {
      P.step(app.sim, app.params, H);
      app.acc -= H;
      if (app.sim.time - app.lastSample >= SAMPLE) { app.lastSample = app.sim.time; sample(); }
    }
  }

  function restart(seconds) {
    app.sim = P.createState(app.params);
    app.hist = []; app.lastSample = 0; app.acc = 0; app.ghostDirty = true;
    const warm = seconds === undefined ? 30 : seconds;
    for (let i = 0; i < warm / H; i++) {
      P.step(app.sim, app.params, H);
      if (app.sim.time - app.lastSample >= SAMPLE) { app.lastSample = app.sim.time; sample(); }
    }
  }

  function defaultSignals() {
    const pcv = app.params.mode === 'pcv';
    app.visible = { pao: pcv, palv: true, ppl: true, pmus: !pcv, ptp: false };
    for (const [key] of SIGNALS) { const cb = $('sig-' + key); if (cb) cb.checked = !!app.visible[key]; }
  }

  // ------------------------------------------------------------------------ UI
  function buildChips() {
    const box = $('chips');
    box.textContent = '';
    for (const id of PR.ORDER) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.dataset.id = id; b.textContent = t(`preset.${id}.name`);
      b.setAttribute('aria-pressed', String(!app.custom && id === app.presetId));
      b.addEventListener('click', () => loadPreset(id, true));
      box.appendChild(b);
    }
    const c = document.createElement('span');
    c.className = 'chip custom' + (app.custom ? ' on' : ''); c.id = 'chip-custom'; c.textContent = t('ui.custom');
    box.appendChild(c);
  }

  function renderCase() {
    const id = app.presetId;
    $('case-summary').innerHTML = richHtml(t(`preset.${id}.summary`));
    $('case-observe').innerHTML = richHtml(t(`preset.${id}.observe`));
    const ul = $('case-questions');
    ul.textContent = '';
    for (const k of ['q1', 'q2']) { const li = document.createElement('li'); li.innerHTML = richHtml(t(`preset.${id}.${k}`)); ul.appendChild(li); }
  }

  function markCustom() {
    app.custom = true; app.ghostDirty = true; app.ghostAt = performance.now();
    for (const b of $('chips').querySelectorAll('.chip[data-id]')) b.setAttribute('aria-pressed', 'false');
    $('chip-custom').classList.add('on');
  }

  function buildSliders() {
    const box = $('sliders');
    box.textContent = '';
    for (const def of SLIDERS) {
      const [lo, hi, st] = PR.RANGES[def.key];
      const row = document.createElement('div');
      row.className = 'ctl'; row.dataset.key = def.key;
      row.innerHTML = `<label for="rg-${def.key}" data-i18n="${def.label}"></label><output id="out-${def.key}"></output>` +
        `<input type="range" id="rg-${def.key}" min="${lo}" max="${hi}" step="${st}">`;
      box.appendChild(row);
      row.querySelector('input').addEventListener('input', (e) => {
        app.params[def.key] = parseFloat(e.target.value);
        markCustom(); syncControls(); refreshDerived();
      });
    }
    const sel = $('sel-ie');
    sel.textContent = '';
    for (const v of PR.IE_OPTIONS) {
      const o = document.createElement('option'); o.value = String(v);
      o.textContent = '1:' + (Number.isInteger(v) ? v : String(v).replace('.', ','));
      sel.appendChild(o);
    }
    applyI18n(box);
  }

  function syncControls() {
    const p = app.params;
    for (const def of SLIDERS) {
      const row = document.querySelector(`.ctl[data-key="${def.key}"]`);
      row.hidden = !!def.mode && def.mode !== p.mode;
      const inp = $('rg-' + def.key);
      if (parseFloat(inp.value) !== p[def.key]) inp.value = p[def.key];
      $('out-' + def.key).textContent = `${p[def.key].toFixed(def.dec)} ${def.unit}`;
    }
    $('sel-ie').value = String(p.ie);
    for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', String(b.dataset.mode === p.mode));
    const occl = $('chk-occl');
    occl.disabled = p.mode !== 'spont';
    occl.checked = !!p.occluded && p.mode === 'spont';
  }

  function buildStatic() {
    const lg = $('legend');
    lg.textContent = '';
    for (const [key, label, color] of SIGNALS) {
      const l = document.createElement('label');
      l.innerHTML = `<input type="checkbox" id="sig-${key}"><span class="sw" style="background:${color}"></span><span>${richHtml(t(label))}</span>`;
      lg.appendChild(l);
      l.querySelector('input').addEventListener('change', (e) => { app.visible[key] = e.target.checked; });
    }
    $('derived').innerHTML = ['crs', 'ers', 'tau', 'tauExp', 'frc'].map((k) => `<div class="stat"><span data-i18n="${k === 'frc' ? 'der.frc' : 'der.' + k}"></span><b id="d-${k}">—</b></div>`).join('');
    const kp = [['vt', 'kpi.vt'], ['ve', 'kpi.ve'], ['ppeak', 'kpi.ppeak'], ['autopeep', 'kpi.autopeep'], ['driving', 'kpi.driving'], ['pplmin', 'kpi.pplmin'], ['v', 'kpi.v'], ['flow', 'kpi.flow']];
    $('kpis').innerHTML = kp.map(([k, l]) => `<div class="stat"><span data-i18n="${l}"></span><b id="k-${k}">—</b></div>`).join('');
    const eq = [['motion', 'eq.motion'], ['ptp', 'eq.ptp'], ['series', 'eq.series'], ['tau', 'eq.tau'], ['boyle', 'eq.boyle']];
    $('eqs').innerHTML = eq.map(([k, l]) => `<div class="eq"><span data-i18n="${l}"></span><code id="e-${k}"></code></div>`).join('');
  }

  function refreshDerived() {
    const p = app.params, d = P.derive(p);
    $('d-crs').innerHTML = `${(d.crs).toFixed(3)} <small>L/cmH₂O</small>`;
    $('d-ers').innerHTML = `${d.ers.toFixed(1)} <small>cmH₂O/L</small>`;
    $('d-tau').innerHTML = `${d.tau.toFixed(2)} <small>s</small>`;
    $('d-tauExp').innerHTML = `${d.tauExp.toFixed(2)} <small>s</small>`;
    $('d-frc').innerHTML = `${d.frc.toFixed(2)} <small>L</small>`;
  }

  function updateText() {
    const s = app.sim, c = s.cur, p = app.params, d = P.derive(p), L = s.last;
    const w = (id, v) => { const el = $(id); if (el.textContent !== v) el.textContent = v; };
    const wh = (id, v) => { const el = $(id); if (el.innerHTML !== v) el.innerHTML = v; };
    const u = (v, unit) => `${v} <small>${unit}</small>`;
    if (L.valid) {
      wh('k-vt', u(Math.round(L.vt * 1000), 'mL')); wh('k-ve', u(L.ve.toFixed(1), 'L/min'));
      wh('k-ppeak', u(num(L.ppeak, 1), 'cmH₂O')); wh('k-autopeep', u(num(L.autoPeep, 1), 'cmH₂O'));
      wh('k-driving', u(num(L.driving, 1), 'cmH₂O')); wh('k-pplmin', u(num(L.pplMin, 1), 'cmH₂O'));
    } else for (const k of ['vt', 've', 'ppeak', 'autopeep', 'driving', 'pplmin']) w('k-' + k, t('kpi.waiting'));
    wh('k-v', u(s.v.toFixed(2), 'L')); wh('k-flow', u(num(c.flow, 2), 'L/s'));

    const k = p.rExpFactor || 1, reff = c.flow >= 0 ? p.raw : p.raw * k;
    wh('e-motion', `P<sub>ao</sub> + P<sub>mus</sub> = ΔV / C<sub>rs</sub> + R·V̇<br>${num(c.pao, 2)} + ${num(c.pmus, 2)} = ${par(c.dV, 2)} / ${d.crs.toFixed(3)} + ${reff.toFixed(1)} × ${par(c.flow, 2)}` +
      ` &nbsp;→&nbsp; ${num(c.pao + c.pmus, 2)} = ${num(c.dV / d.crs + reff * c.flow, 2)}`);
    wh('e-ptp', `P<sub>tp</sub> = P<sub>alv</sub> − P<sub>pl</sub> = ${par(c.palv, 2)} − ${par(c.ppl, 2)} = ${num(c.ptp, 2)} cmH₂O`);
    wh('e-series', `1/C<sub>rs</sub> = 1/C<sub>L</sub> + 1/C<sub>cw</sub> = 1/${p.cl.toFixed(3)} + 1/${p.ccw.toFixed(3)} = ${d.ers.toFixed(2)} → C<sub>rs</sub> = ${d.crs.toFixed(3)} L/cmH₂O`);
    wh('e-tau', `τ = R·C<sub>rs</sub> = ${p.raw.toFixed(1)} × ${d.crs.toFixed(3)} = ${d.tau.toFixed(2)} s &nbsp;·&nbsp; 3τ = ${(3 * d.tau).toFixed(2)} s &nbsp;(T<sub>e</sub> = ${(P.timing(p).period - P.timing(p).ti).toFixed(2)} s)`);
    if (p.occluded && c.boyle) {
      wh('e-boyle', `(P<sub>atm</sub> + P<sub>alv</sub>)·V = P<sub>atm</sub>·V<sub>0</sub><br>(${P.PATM.toFixed(1)} + ${par(c.palv, 2)}) × ${s.v.toFixed(3)} = ${c.boyle.toFixed(1)} ≈ ${P.PATM.toFixed(1)} × ${d.frc.toFixed(3)} = ${c.boyleRef.toFixed(1)}<br>ΔV = ${(c.dV * 1000).toFixed(0)} mL`);
    } else {
      wh('e-boyle', `P<sub>atm</sub> ≈ ${P.PATM.toFixed(1)} cmH₂O · (P<sub>atm</sub> + P<sub>alv</sub>)·V = const.`);
    }
  }

  // ------------------------------------------------------------------- gráficas
  /**
   * Curva fantasma: pulmón sano que mueve el MISMO volumen corriente que el paciente.
   * Se busca por bisección la amplitud (P_mus o ΔP) del sano; así los lazos son comparables
   * en pendiente (compliance) y en forma (resistencia).
   */
  function healthyGhost() {
    const h = PR.PRESETS.healthy, p = app.params;
    if (['cl', 'ccw', 'raw', 'rExpFactor', 'v0l', 'vcw0'].every((k) => p[k] === h[k]) || p.occluded) return null;
    const base = Object.assign(PR.params('healthy'), { mode: p.mode, rr: p.rr, ie: p.ie, peep: p.peep });
    const key = p.mode === 'pcv' ? 'dpControl' : 'pmusMax';
    const target = app.sim.last.valid ? app.sim.last.vt : 0;
    if (target < 0.02) { base[key] = p[key]; return P.simulateLastCycle(base, 4, 0.01); }
    let lo = 0, hi = 60;
    for (let i = 0; i < 9; i++) {
      base[key] = (lo + hi) / 2;
      if (P.simulateLastCycle(base, 3, 0.01).state.last.vt < target) lo = base[key]; else hi = base[key];
    }
    base[key] = (lo + hi) / 2;
    return P.simulateLastCycle(base, 4, 0.01);
  }

  function ensureGhost() {
    if (app.sim.cycles !== app.ghostCycle) { app.ghostCycle = app.sim.cycles; app.ghostDirty = true; app.ghostAt = 0; }
    if (!app.ghostDirty || performance.now() - app.ghostAt < 150) return;
    app.ghostDirty = false;
    app.ghost = healthyGhost();
  }

  function phaseKey() {
    const s = app.sim, p = app.params;
    if (!app.running) return 'pause';
    if (p.occluded) return 'occl';
    const T = P.timing(p);
    return s.phase * T.period < T.ti ? 'insp' : 'exp';
  }

  function drawCharts() {
    const s = app.sim, p = app.params, d = P.derive(p), th = app.theme;
    const lab = { pressures: t('chart.pressures'), flow: t('chart.flow'), volume: t('chart.volume'), window: t('chart.window', { s: WINDOW }), frc: t('chart.frc') };
    app.traces.draw(app.hist, s.time, { theme: th, window: WINDOW, visible: app.visible, frc: d.frc, labels: lab });

    const period = P.timing(p).period;
    const tail = app.hist.filter((h) => h.t > s.time - Math.min(period, WINDOW - 1));
    ensureGhost();
    const sig = app.pvSig;
    const names = { ptp: 'Ptp', ppl: 'Ppl', pao: 'Pao' };
    const slope = sig === 'ptp' ? { x0: d.ptp0, y0: d.frc, c: p.cl } : sig === 'ppl' ? { x0: d.ppl0, y0: d.frc, c: p.ccw } : { x0: 0, y0: d.frc, c: d.crs };
    slope.label = `${t('chart.slope')} ${slope.c.toFixed(3)} L/cmH₂O`;
    const g = app.ghost ? app.ghost.samples : null;
    app.pv.draw({ theme: th, trail: tail.map((h) => ({ x: h[sig], y: h.v, insp: h.insp })),
      ghost: g ? g.map((q) => ({ x: q[sig], y: q.v })) : null, cur: { x: s.cur[sig], y: s.v }, slope,
      xLabel: `${names[sig]} (cmH₂O)`, yLabel: t('chart.volumeAxis'), ghostLabel: t('chart.ghost'),
      labels: { insp: t('chart.insp2'), exp: t('chart.exp') } });
    app.fv.draw({ theme: th, trail: tail.map((h) => ({ x: h.v, y: h.flow, insp: h.insp })),
      ghost: g ? g.map((q) => ({ x: q.v, y: q.flow })) : null, cur: { x: s.v, y: s.cur.flow }, slope: null, yZero: true,
      xLabel: t('chart.volumeAxis'), yLabel: t('chart.flowAxis'), ghostLabel: t('chart.ghost'),
      labels: { insp: t('chart.insp2'), exp: t('chart.exp') } });
  }

  function render(dtReal) {
    const s = app.sim, c = s.cur;
    A.update(app.rig, { v: s.v, flow: app.running ? c.flow : 0, palv: c.palv, ppl: c.ppl, ptp: c.ptp, pao: c.pao, raw: app.params.raw,
      dt: dtReal, occluded: app.params.occluded, occlText: t('phase.occl'), frcRef: 2.5 });
    const key = phaseKey();
    if (key !== app.phaseKey) {
      app.phaseKey = key;
      const pill = $('phase');
      pill.dataset.phase = key; pill.textContent = t('phase.' + key);
    }
    drawCharts();
    app.uiAcc += dtReal;
    if (app.uiAcc >= 0.12) { app.uiAcc = 0; updateText(); }
  }

  // --------------------------------------------------------------------- eventos
  function loadPreset(id, announce) {
    app.presetId = id; app.custom = false; app.params = PR.params(id);
    defaultSignals(); syncControls(); refreshDerived(); restart();
    buildChips(); renderCase(); updateText();
    if (announce) toast(t('toast.loaded', { name: t(`preset.${id}.name`) }));
  }

  function setLang(lang) {
    I.setLang(lang); store.set('pvs.lang', lang);
    $('sel-lang').value = lang;
    buildStatic(); defaultSignalsKeep(); applyI18n(); buildSliders(); syncControls(); refreshDerived();
    buildChips(); renderCase(); app.phaseKey = ''; $('btn-play').textContent = t(app.running ? 'ui.play' : 'ui.resume'); updateText();
  }
  function defaultSignalsKeep() { for (const [key] of SIGNALS) { const cb = $('sig-' + key); if (cb) cb.checked = !!app.visible[key]; } }

  function setTheme(name) {
    document.documentElement.dataset.theme = name; store.set('pvs.theme', name);
    app.theme = C.readTheme();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', name === 'light' ? '#eef2f8' : '#0b1220');
  }

  function bind() {
    $('btn-play').addEventListener('click', () => {
      app.running = !app.running; $('btn-play').textContent = t(app.running ? 'ui.play' : 'ui.resume');
    });
    $('btn-reset').addEventListener('click', () => loadPreset(app.presetId, false));
    $('sel-speed').addEventListener('change', (e) => { app.speed = parseFloat(e.target.value); });
    $('sel-lang').addEventListener('change', (e) => setLang(e.target.value));
    $('btn-theme').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'));
    $('sel-ie').addEventListener('change', (e) => { app.params.ie = parseFloat(e.target.value); markCustom(); refreshDerived(); });
    $('sel-pv').addEventListener('change', (e) => { app.pvSig = e.target.value; });
    $('chk-occl').addEventListener('change', (e) => {
      app.params.occluded = e.target.checked;
      if (e.target.checked) app.sim.v = P.derive(app.params).frc;
      markCustom();
    });
    for (const b of document.querySelectorAll('.seg button')) {
      b.addEventListener('click', () => {
        app.params.mode = b.dataset.mode;
        if (app.params.mode !== 'spont') app.params.occluded = false;
        defaultSignals(); markCustom(); syncControls(); restart();
      });
    }
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    const dtReal = Math.min(0.05, Math.max(0, (ts - app.last) / 1000));
    app.last = ts;
    if (app.running) advance(dtReal * app.speed);
    render(dtReal);
  }

  function init() {
    const stored = store.get('pvs.lang');
    const nav = (navigator.language || 'es').slice(0, 2);
    const lang = I.LANGS.includes(stored) ? stored : I.LANGS.includes(nav) ? nav : 'es';
    const theme = store.get('pvs.theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    app.rig = A.build($('fig'));
    const narrow = window.matchMedia('(max-width: 640px)');
    const fitView = () => $('fig').setAttribute('viewBox', narrow.matches ? '150 0 690 690' : '0 0 840 690');
    fitView(); narrow.addEventListener('change', fitView);
    app.traces = C.createTraceChart($('cv-traces'));
    app.pv = C.createLoopChart($('cv-pv'));
    app.fv = C.createLoopChart($('cv-fv'));
    I.setLang(lang); $('sel-lang').value = lang;
    setTheme(theme);
    buildStatic(); buildSliders(); bind();
    defaultSignals();
    loadPreset('healthy', false);
    applyI18n();
    app.last = performance.now();
    requestAnimationFrame(frame);
    window.__pvs = app; // inspección y pruebas en navegador
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
