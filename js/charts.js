// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Gráficas en Canvas 2D sin dependencias: curvas apiladas al estilo monitor de ventilador
// (barrido con cursor, escalas con hitos «bonitos» y unidades) y lazos con fantasma.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RespCharts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MINUS = '\u2212';

  /** Paso «bonito» (1, 2, 5 × 10^n) para repartir `range` en unas `ticks` divisiones. */
  function niceStep(range, ticks) {
    const raw = range / Math.max(1, ticks);
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / pow;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
  }

  function niceRange(lo, hi, ticks) {
    if (hi - lo < 1e-9) { lo -= 0.5; hi += 0.5; }
    const step = niceStep(hi - lo, ticks);
    return { lo: Math.floor(lo / step + 1e-9) * step, hi: Math.ceil(hi / step - 1e-9) * step, step };
  }

  function fmtTick(v, step) {
    const dec = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
    const s = (Math.abs(v) < 1e-9 ? 0 : v).toFixed(dec);
    return s.replace('-', MINUS);
  }

  /** Mantiene un rango estable: crece al instante, se contrae solo si sobra mucho espacio un buen rato. */
  function stableRange(state, target) {
    if (state.lo === undefined) { Object.assign(state, target, { calm: 0 }); return state; }
    if (target.lo < state.lo - 1e-9 || target.hi > state.hi + 1e-9) {
      state.lo = Math.min(state.lo, target.lo); state.hi = Math.max(state.hi, target.hi);
      const nr = niceRange(state.lo, state.hi, 4); state.lo = nr.lo; state.hi = nr.hi; state.step = nr.step; state.calm = 0;
    } else if (target.hi - target.lo < 0.55 * (state.hi - state.lo)) {
      if (++state.calm > 120) Object.assign(state, target, { calm: 0 });
    } else state.calm = 0;
    return state;
  }

  function fit(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(120, canvas.clientWidth);
    const h = Math.max(100, canvas.clientHeight);
    const tw = Math.round(w * dpr), th = Math.round(h * dpr);
    if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function readTheme(el) {
    const cs = getComputedStyle(el || document.documentElement);
    const g = (n) => cs.getPropertyValue(n).trim();
    return {
      panel: g('--chart-panel'), grid: g('--chart-grid'), axis: g('--chart-axis'), text: g('--text'), muted: g('--muted'),
      pao: g('--c-pao'), palv: g('--c-palv'), ppl: g('--c-ppl'), pmus: g('--c-pmus'), ptp: g('--c-ptp'),
      insp: g('--c-insp'), exp: g('--c-exp'), vol: g('--c-vol'), ghost: g('--c-ghost'), accent: g('--accent'),
      font: g('--font'), mono: g('--mono'),
    };
  }

  function withAlpha(color, a) {
    if (color.startsWith('#')) {
      const n = parseInt(color.slice(1).length === 3 ? color.slice(1).replace(/./g, '$&$&') : color.slice(1), 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    }
    return color;
  }

  // ---------------------------------------------------------------- curvas en el tiempo
  function createTraceChart(canvas) {
    const ranges = [{}, {}, {}];

    function draw(hist, tNow, o) {
      const { ctx, w, h } = fit(canvas);
      const th = o.theme;
      ctx.clearRect(0, 0, w, h);
      const padL = 54, padR = 12, padT = 6, padB = 36, gap = 12;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB - 2 * gap;
      const heights = [0.42, 0.29, 0.29].map((f) => f * plotH);
      const W = o.window;
      const gapSec = W * 0.05;
      const xOf = (ts) => padL + ((ts % W) / W) * plotW;
      const vis = [];
      for (let i = 0; i < hist.length; i++) if (hist[i].t > tNow - (W - gapSec)) vis.push(hist[i]);

      const panels = [
        { title: o.labels.pressures, y0: padT, h: heights[0],
          sigs: [['pao', th.pao], ['palv', th.palv], ['ppl', th.ppl], ['pmus', th.pmus], ['ptp', th.ptp]].filter((s) => o.visible[s[0]]),
          zero: true },
        { title: o.labels.flow, y0: padT + heights[0] + gap, h: heights[1], sigs: [['flow', th.insp]], zero: true, flow: true },
        { title: o.labels.volume, y0: padT + heights[0] + heights[1] + 2 * gap, h: heights[2], sigs: [['v', th.vol]], base: o.frc, vol: true },
      ];

      // fases inspiratorias sombreadas en todos los paneles
      const bands = [];
      let start = null, prev = null;
      for (const s of vis) {
        if (s.insp && start === null) start = s.t;
        if ((!s.insp || (prev && xOf(s.t) < xOf(prev.t))) && start !== null) { bands.push([start, prev ? prev.t : s.t]); start = s.insp ? s.t : null; }
        prev = s;
      }
      if (start !== null && prev) bands.push([start, prev.t]);

      panels.forEach((pn, idx) => {
        let lo = Infinity, hi = -Infinity;
        for (const s of vis) for (const [k] of pn.sigs) { const v = s[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
        if (!isFinite(lo)) { lo = -1; hi = 1; }
        if (pn.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
        if (pn.base !== undefined) { lo = Math.min(lo, pn.base); hi = Math.max(hi, pn.base); }
        const minSpan = pn.vol ? 0.6 : pn.flow ? 0.8 : 6;
        if (hi - lo < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; }
        const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
        const r = stableRange(ranges[idx], niceRange(lo, hi, pn.h > 90 ? 5 : 3));
        const yOf = (v) => pn.y0 + pn.h - ((v - r.lo) / (r.hi - r.lo)) * pn.h;

        ctx.fillStyle = th.panel; ctx.fillRect(padL, pn.y0, plotW, pn.h);
        // sombreado de inspiración
        ctx.fillStyle = withAlpha(th.insp, 0.07);
        for (const [a, b] of bands) ctx.fillRect(xOf(a), pn.y0, Math.max(1, xOf(b) - xOf(a)), pn.h);
        // rejilla y etiquetas del eje Y
        ctx.font = `10px ${th.mono}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        for (let v = Math.ceil(r.lo / r.step - 1e-9) * r.step; v <= r.hi + 1e-9; v += r.step) {
          const y = yOf(v);
          ctx.strokeStyle = Math.abs(v) < 1e-9 && pn.zero ? th.axis : th.grid;
          ctx.lineWidth = Math.abs(v) < 1e-9 && pn.zero ? 1.2 : 1;
          ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
          ctx.fillStyle = th.muted; ctx.fillText(fmtTick(v, r.step), padL - 6, y);
        }
        ctx.strokeStyle = th.axis; ctx.lineWidth = 1; ctx.strokeRect(padL + 0.5, pn.y0 + 0.5, plotW - 1, pn.h - 1);
        ctx.fillStyle = th.text; ctx.font = `600 11px ${th.font}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText(pn.title, padL + 8, pn.y0 + 5);

        if (pn.base !== undefined) {
          ctx.setLineDash([5, 4]); ctx.strokeStyle = th.muted; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(padL, yOf(pn.base)); ctx.lineTo(padL + plotW, yOf(pn.base)); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = th.muted; ctx.font = `10px ${th.font}`; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
          ctx.fillText(o.labels.frc, padL + plotW - 6, yOf(pn.base) - 2);
        }

        // recorta a la caja del panel
        ctx.save(); ctx.beginPath(); ctx.rect(padL, pn.y0, plotW, pn.h); ctx.clip();
        const segments = (key) => {
          const segs = []; let cur = [];
          for (let i = 0; i < vis.length; i++) {
            if (cur.length && xOf(vis[i].t) < xOf(vis[i - 1].t)) { segs.push(cur); cur = []; }
            cur.push([xOf(vis[i].t), yOf(vis[i][key])]);
          }
          if (cur.length) segs.push(cur);
          return segs;
        };
        const trace = (pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); };

        if (pn.flow) {
          const y0 = yOf(0);
          for (const seg of segments('flow')) {
            if (seg.length < 2) continue;
            for (const [sign, col] of [[1, th.insp], [-1, th.exp]]) {
              ctx.save(); ctx.beginPath();
              if (sign > 0) ctx.rect(padL, pn.y0, plotW, y0 - pn.y0); else ctx.rect(padL, y0, plotW, pn.y0 + pn.h - y0);
              ctx.clip();
              trace(seg); ctx.lineTo(seg[seg.length - 1][0], y0); ctx.lineTo(seg[0][0], y0); ctx.closePath();
              ctx.fillStyle = withAlpha(col, 0.28); ctx.fill(); ctx.restore();
            }
            ctx.strokeStyle = th.text; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; trace(seg); ctx.stroke();
          }
        } else if (pn.vol) {
          const yb = yOf(pn.base);
          for (const seg of segments('v')) {
            if (seg.length < 2) continue;
            trace(seg); ctx.lineTo(seg[seg.length - 1][0], yb); ctx.lineTo(seg[0][0], yb); ctx.closePath();
            ctx.fillStyle = withAlpha(th.vol, 0.18); ctx.fill();
            ctx.strokeStyle = th.vol; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; trace(seg); ctx.stroke();
          }
        } else {
          for (const [key, col] of pn.sigs) {
            ctx.strokeStyle = col; ctx.lineWidth = key === 'pmus' ? 1.6 : 2; ctx.lineJoin = 'round';
            ctx.setLineDash(key === 'pmus' || key === 'ptp' ? [4, 3] : []);
            for (const seg of segments(key)) { if (seg.length < 2) continue; trace(seg); ctx.stroke(); }
          }
          ctx.setLineDash([]);
        }
        // cabeza del barrido
        const last = vis[vis.length - 1];
        if (last) {
          ctx.strokeStyle = th.axis; ctx.lineWidth = 1;
          const cx = xOf(last.t);
          ctx.beginPath(); ctx.moveTo(cx, pn.y0); ctx.lineTo(cx, pn.y0 + pn.h); ctx.stroke();
          for (const [key, col] of pn.sigs) {
            ctx.fillStyle = pn.flow ? th.text : col;
            ctx.beginPath(); ctx.arc(cx, yOf(last[key]), 3.2, 0, 6.2832); ctx.fill();
          }
        }
        ctx.restore();
        void idx;
      });

      // eje de tiempo
      ctx.fillStyle = th.muted; ctx.font = `10px ${th.mono}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const yAxis = padT + plotH + 2 * gap + 4;
      for (let sec = 0; sec < W - 1e-9; sec += W / 6) ctx.fillText(Math.round(sec * 10) / 10 + ' s', padL + (sec / W) * plotW, yAxis);
      ctx.textAlign = 'right'; ctx.fillText(o.labels.window, w - padR, yAxis + 14);
    }
    return { draw };
  }

  // ------------------------------------------------------------------------------ lazos
  function createLoopChart(canvas) {
    const rx = {}, ry = {};

    /**
     * cfg: { theme, trail:[{x,y,insp}], ghost:[{x,y}]|null, cur:{x,y}, slope:{x0,y0,c,label}|null,
     *        xLabel, yLabel, xZero, yZero, ghostLabel, labels:{insp,exp} }
     */
    function draw(cfg) {
      const { ctx, w, h } = fit(canvas);
      const th = cfg.theme;
      ctx.clearRect(0, 0, w, h);
      const padL = 52, padR = 14, padT = 12, padB = 38;
      const plotW = w - padL - padR, plotH = h - padT - padB;

      let xl = Infinity, xh = -Infinity, yl = Infinity, yh = -Infinity;
      const eat = (p) => { if (p.x < xl) xl = p.x; if (p.x > xh) xh = p.x; if (p.y < yl) yl = p.y; if (p.y > yh) yh = p.y; };
      cfg.trail.forEach(eat); if (cfg.ghost) cfg.ghost.forEach(eat); if (cfg.cur) eat(cfg.cur);
      if (cfg.slope) eat({ x: cfg.slope.x0, y: cfg.slope.y0 });
      if (cfg.xZero) { xl = Math.min(xl, 0); xh = Math.max(xh, 0); }
      if (cfg.yZero) { yl = Math.min(yl, 0); yh = Math.max(yh, 0); }
      if (!isFinite(xl)) { xl = -1; xh = 1; yl = -1; yh = 1; }
      const mx = (xh - xl) * 0.1 + 0.5, my = (yh - yl) * 0.12 + 0.05;
      const X = stableRange(rx, niceRange(xl - mx, xh + mx, 5));
      const Y = stableRange(ry, niceRange(yl - my, yh + my, 5));
      const xp = (v) => padL + ((v - X.lo) / (X.hi - X.lo)) * plotW;
      const yp = (v) => padT + plotH - ((v - Y.lo) / (Y.hi - Y.lo)) * plotH;

      ctx.fillStyle = th.panel; ctx.fillRect(padL, padT, plotW, plotH);
      ctx.font = `10px ${th.mono}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let v = Math.ceil(X.lo / X.step - 1e-9) * X.step; v <= X.hi + 1e-9; v += X.step) {
        const x = xp(v);
        ctx.strokeStyle = Math.abs(v) < 1e-9 ? th.axis : th.grid; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
        ctx.fillStyle = th.muted; ctx.fillText(fmtTick(v, X.step), x, padT + plotH + 5);
      }
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let v = Math.ceil(Y.lo / Y.step - 1e-9) * Y.step; v <= Y.hi + 1e-9; v += Y.step) {
        const y = yp(v);
        ctx.strokeStyle = Math.abs(v) < 1e-9 ? th.axis : th.grid; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
        ctx.fillStyle = th.muted; ctx.fillText(fmtTick(v, Y.step), padL - 6, y);
      }
      ctx.strokeStyle = th.axis; ctx.strokeRect(padL + 0.5, padT + 0.5, plotW - 1, plotH - 1);
      ctx.fillStyle = th.text; ctx.font = `11px ${th.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(cfg.xLabel, padL + plotW / 2, h - 2);
      ctx.save(); ctx.translate(13, padT + plotH / 2); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'top';
      ctx.fillText(cfg.yLabel, 0, 0); ctx.restore();

      ctx.save(); ctx.beginPath(); ctx.rect(padL, padT, plotW, plotH); ctx.clip();
      if (cfg.slope) {
        const s = cfg.slope;
        ctx.setLineDash([6, 4]); ctx.strokeStyle = th.muted; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(xp(X.lo), yp(s.y0 + s.c * (X.lo - s.x0))); ctx.lineTo(xp(X.hi), yp(s.y0 + s.c * (X.hi - s.x0))); ctx.stroke();
        ctx.setLineDash([]);
      }
      if (cfg.ghost && cfg.ghost.length > 1) {
        ctx.setLineDash([5, 4]); ctx.strokeStyle = th.ghost; ctx.lineWidth = 1.6; ctx.beginPath();
        cfg.ghost.forEach((p, i) => (i ? ctx.lineTo(xp(p.x), yp(p.y)) : ctx.moveTo(xp(p.x), yp(p.y))));
        ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      }
      const tr = cfg.trail;
      ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (let i = 1; i < tr.length; i++) {
        ctx.strokeStyle = tr[i].insp ? th.insp : th.exp;
        ctx.beginPath(); ctx.moveTo(xp(tr[i - 1].x), yp(tr[i - 1].y)); ctx.lineTo(xp(tr[i].x), yp(tr[i].y)); ctx.stroke();
      }
      // flechas de sentido en mitad de cada fase
      const arrow = (a, b, col) => {
        const x1 = xp(a.x), y1 = yp(a.y), x2 = xp(b.x), y2 = yp(b.y);
        const ang = Math.atan2(y2 - y1, x2 - x1);
        if (Math.hypot(x2 - x1, y2 - y1) < 0.5) return;
        ctx.fillStyle = col; ctx.beginPath();
        ctx.moveTo(x2 + Math.cos(ang) * 6, y2 + Math.sin(ang) * 6);
        ctx.lineTo(x2 + Math.cos(ang + 2.5) * 6, y2 + Math.sin(ang + 2.5) * 6);
        ctx.lineTo(x2 + Math.cos(ang - 2.5) * 6, y2 + Math.sin(ang - 2.5) * 6); ctx.fill();
      };
      const ins = tr.filter((p) => p.insp), exs = tr.filter((p) => !p.insp);
      if (ins.length > 6) { const m = Math.floor(ins.length / 2); arrow(ins[m - 1], ins[m], th.insp); }
      if (exs.length > 6) { const m = Math.floor(exs.length / 2); arrow(exs[m - 1], exs[m], th.exp); }
      if (cfg.cur) {
        ctx.fillStyle = th.accent; ctx.strokeStyle = th.panel; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(xp(cfg.cur.x), yp(cfg.cur.y), 5.5, 0, 6.2832); ctx.fill(); ctx.stroke();
      }
      ctx.restore();

      // leyenda
      ctx.font = `10.5px ${th.font}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      let ly = padT + 12; const lx = padL + 10;
      const legend = (col, text, dash) => {
        ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.setLineDash(dash || []);
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 18, ly); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = th.text; ctx.fillText(text, lx + 24, ly); ly += 15;
      };
      legend(th.insp, cfg.labels.insp); legend(th.exp, cfg.labels.exp);
      if (cfg.ghost) legend(th.ghost, cfg.ghostLabel, [5, 4]);
      if (cfg.slope) legend(th.muted, cfg.slope.label, [6, 4]);
    }
    return { draw };
  }

  return { niceStep, niceRange, fmtTick, readTheme, createTraceChart, createLoopChart };
});
