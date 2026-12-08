// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Esquema anatómico del tórax en SVG, construido una sola vez y animado solo con atributos
// (transform, stroke, opacity): ningún nodo se crea ni se destruye durante la simulación,
// y los cambios de fase interpolan color y opacidad en lugar de saltar.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RespAnatomy = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const CX = 250;           // eje de simetría del tórax
  const APEX_Y = 138;       // ápice pulmonar: ancla de la escala vertical
  const BASE_Y = 466;       // base pulmonar en reposo
  const TX = 140;           // desplazamiento horizontal del tórax dentro del lienzo
  const ALV = { x: 724, y: 132, r: 92 };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const f1 = (v) => (v >= 0.05 ? '+' : v <= -0.05 ? '\u2212' : '\u00a0') + Math.abs(v).toFixed(1);
  const f2 = (v) => (v >= 0.005 ? '+' : v <= -0.005 ? '\u2212' : '\u00a0') + Math.abs(v).toFixed(2);

  // ------------------------------------------------------------------ geometría base
  const LUNG_R = 'M226 168 C222 140 196 126 174 136 C136 152 106 214 100 290 C94 360 98 420 108 462 ' +
    'C128 446 182 426 232 432 C236 400 234 370 232 330 C230 290 232 250 230 220 C230 200 230 186 226 168 Z';
  const LUNG_L = 'M274 178 C278 150 304 136 326 146 C364 162 394 222 400 296 C406 364 402 424 392 466 ' +
    'C372 452 330 440 296 446 C300 430 308 410 304 380 C296 346 282 310 280 270 C278 236 278 200 274 178 Z';
  const FISSURES = [
    'M101 318 C150 306 192 308 231 296', 'M160 150 C166 250 196 360 226 440',
    'M340 150 C334 250 304 360 284 440',
  ];

  // árbol bronquial del pulmón derecho; el izquierdo es su espejo (sin lóbulo medio)
  const TREE_R = [
    { d: 'M250 206 C238 220 224 234 212 246', w: 11, g: 1 },
    { d: 'M212 246 C202 230 192 212 184 192', w: 8, g: 2 },
    { d: 'M212 246 C210 278 208 308 202 336', w: 8, g: 2 },
    { d: 'M194 214 C176 214 158 208 144 196', w: 5, g: 3 },
    { d: 'M184 192 C176 176 168 164 160 154', w: 5, g: 3 },
    { d: 'M206 310 C184 304 162 306 140 314', w: 5, g: 3, middle: true },
    { d: 'M202 336 C188 366 176 396 166 426', w: 5, g: 3 },
    { d: 'M202 336 C214 370 218 404 212 440', w: 5, g: 3 },
    { d: 'M200 348 C176 350 152 362 132 382', w: 4.5, g: 3 },
    { d: 'M144 196 C134 188 124 184 116 186', w: 3, g: 4 },
    { d: 'M160 154 C154 148 148 144 142 144', w: 3, g: 4 },
    { d: 'M140 314 C130 312 122 314 114 320', w: 3, g: 4, middle: true },
    { d: 'M166 426 C160 436 154 444 146 450', w: 3, g: 4 },
    { d: 'M212 440 C212 452 208 460 202 466', w: 3, g: 4 },
    { d: 'M132 382 C124 392 120 402 118 412', w: 3, g: 4 },
    { d: 'M194 214 C186 224 176 230 166 232', w: 3, g: 4 },
  ];
  function mirrorPath(d) {
    return d.replace(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (m, x, y) => `${2 * CX - parseFloat(x)} ${y}`);
  }

  const RIB_L = [74, 106, 132, 150, 162, 168, 168, 160, 148, 134];

  function ribPath(i, side) {
    const ys = 152 + i * 29;
    const L = RIB_L[i];
    const startDx = 12 + Math.max(0, i - 5) * 20;
    const rise = 34 + i * 2;
    const s = side;
    const x0 = CX + s * startDx, x1 = CX + s * L, x2 = CX + s * L * 0.8;
    return `M${x0} ${ys} C${CX + s * (startDx + L * 0.35)} ${ys + 6} ${x1} ${ys + 36} ${x1} ${ys + 20} ` +
      `C${x1 + s * 4} ${ys - 6} ${x2 + s * 6} ${ys - rise * 0.6} ${x2} ${ys - rise}`;
  }

  // ------------------------------------------------------------------ utilidades de color
  function diverge(v, vmax, maxAlpha) {
    const a = clamp(Math.abs(v) / vmax, 0, 1) * (maxAlpha === undefined ? 1 : maxAlpha);
    return v < 0 ? `rgba(56,152,248,${a.toFixed(3)})` : `rgba(246,110,52,${a.toFixed(3)})`;
  }
  function mixFlow(x) { // 0 = espiración (ámbar) … 1 = inspiración (azul)
    const a = [245, 170, 40], b = [56, 175, 248];
    return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * x)).join(',')})`;
  }

  /** Escribe en un <text> SVG convirtiendo «P_pl» en P con subíndice (tspans, sin HTML). */
  function rich(node, str) {
    while (node.firstChild) node.removeChild(node.firstChild);
    const doc = node.ownerDocument;
    const parts = String(str).split(/(_[A-Za-z]+)/);
    let lowered = false;
    for (const part of parts) {
      if (!part) continue;
      const tsp = doc.createElementNS(NS, 'tspan');
      if (part[0] === '_' && part.length > 1) {
        tsp.setAttribute('dy', '3'); tsp.setAttribute('font-size', '78%'); tsp.textContent = part.slice(1); lowered = true;
      } else {
        if (lowered) { tsp.setAttribute('dy', '-3'); lowered = false; }
        tsp.textContent = part;
      }
      node.appendChild(tsp);
    }
  }

  // ------------------------------------------------------------------ construcción
  function build(svg) {
    const doc = svg.ownerDocument;
    let host = svg;
    const el = (tag, attrs, parent) => {
      const n = doc.createElementNS(NS, tag);
      if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k, attrs[k]);
      (parent || host).appendChild(n);
      return n;
    };
    const txt = (x, y, cls, content, parent, i18n) => {
      const n = el('text', { x, y, class: cls }, parent);
      if (i18n) n.setAttribute('data-i18n', i18n);
      n.textContent = content || '';
      return n;
    };
    svg.setAttribute('viewBox', '0 0 840 690');
    svg.setAttribute('xmlns', NS);
    const defs = el('defs');
    const lg = (id, a, b, vertical) => {
      const g = el('linearGradient', { id, x1: 0, y1: 0, x2: vertical ? 0 : 1, y2: vertical ? 1 : 0 }, defs);
      el('stop', { offset: '0%', style: `stop-color:var(${a})` }, g);
      el('stop', { offset: '100%', style: `stop-color:var(${b})` }, g);
    };
    lg('gLung', '--lung-a', '--lung-b', true); lg('gDiaph', '--diaph-a', '--diaph-b', true);
    lg('gBody', '--body-a', '--body-b', true); lg('gAbd', '--abd-a', '--abd-b', true);
    const bar = el('linearGradient', { id: 'gScale', x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
    [['0%', 'rgb(56,152,248)'], ['45%', 'rgba(150,150,150,0.25)'], ['55%', 'rgba(150,150,150,0.25)'], ['100%', 'rgb(246,110,52)']]
      .forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, bar));
    const rg = el('radialGradient', { id: 'gHeart', cx: '0.4', cy: '0.35', r: '0.8' }, defs);
    el('stop', { offset: '0%', style: 'stop-color:var(--heart-a)' }, rg); el('stop', { offset: '100%', style: 'stop-color:var(--heart-b)' }, rg);

    const torso = el('g', { transform: `translate(${TX} 0)` });
    host = torso;
    // cuerpo
    el('path', { d: 'M226 36 L226 98 C196 106 120 108 64 132 C40 142 30 172 34 224 L40 520 C42 566 60 606 80 650 L420 650 C440 606 458 566 460 520 L466 224 C470 172 460 142 436 132 C380 108 304 106 274 98 L274 36 Z', fill: 'url(#gBody)', stroke: 'var(--body-line)', 'stroke-width': 1.4 });
    // abdomen + diafragma (grupo móvil)
    const gDiaph = el('g', { id: 'g-diaph' });
    el('path', { d: 'M42 522 L98 468 C124 440 184 420 238 432 L262 436 C320 432 372 448 402 468 L458 522 C458 566 442 606 420 650 L80 650 C58 606 42 566 42 522 Z', fill: 'url(#gAbd)' }, gDiaph);
    el('ellipse', { cx: 156, cy: 536, rx: 62, ry: 34, fill: 'var(--organ)', opacity: 0.55 }, gDiaph);
    el('ellipse', { cx: 338, cy: 540, rx: 40, ry: 26, fill: 'var(--organ)', opacity: 0.4 }, gDiaph);
    const dRight = el('path', { fill: 'url(#gDiaph)', stroke: 'var(--diaph-line)', 'stroke-width': 1.2 }, gDiaph);
    const dLeft = el('path', { fill: 'url(#gDiaph)', stroke: 'var(--diaph-line)', 'stroke-width': 1.2 }, gDiaph);
    txt(CX, 612, 'lbl lbl-soft', '', gDiaph, 'fig.abdomen').setAttribute('text-anchor', 'middle');

    // corazón (ápice hacia abajo y a la izquierda del paciente) con cayado aórtico
    el('path', { d: 'M268 330 C266 306 284 298 300 310', fill: 'none', stroke: 'var(--heart-b)', 'stroke-width': 11, 'stroke-linecap': 'round' });
    el('path', { d: 'M252 322 C232 326 224 350 230 374 C236 402 256 424 278 432 C302 424 318 396 320 368 C322 342 308 322 288 321 C276 320 264 322 252 322 Z', fill: 'url(#gHeart)', stroke: 'var(--heart-line)', 'stroke-width': 1.3 });

    // halos pleurales (color = presión pleural)
    const pleuraR = el('path', { d: LUNG_R, fill: 'none', 'stroke-width': 9, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' });
    const pleuraL = el('path', { d: LUNG_L, fill: 'none', 'stroke-width': 9, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' });

    // pulmones
    const gLungs = el('g', { id: 'g-lungs' });
    for (const d of [LUNG_R, LUNG_L]) {
      el('path', { d, fill: 'url(#gLung)', stroke: 'var(--lung-line)', 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }, gLungs);
    }
    const tintR = el('path', { d: LUNG_R, fill: 'none' }, gLungs);
    const tintL = el('path', { d: LUNG_L, fill: 'none' }, gLungs);
    for (const d of FISSURES) el('path', { d, fill: 'none', stroke: 'var(--lung-line)', 'stroke-width': 1.2, 'stroke-dasharray': '1 0', opacity: 0.6, 'vector-effect': 'non-scaling-stroke' }, gLungs);

    // árbol bronquial (dentro del grupo de pulmones para que escale con ellos)
    const treePaths = [];
    for (const seg of TREE_R) {
      for (const side of seg.middle ? [1] : [1, -1]) {
        const d = side === 1 ? seg.d : mirrorPath(seg.d);
        const wall = el('path', { d, fill: 'none', stroke: 'var(--airway-wall)', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }, gLungs);
        const lumen = el('path', { d, fill: 'none', stroke: 'var(--airway-lumen)', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }, gLungs);
        const dash = el('path', { d, fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 9', opacity: 0, 'vector-effect': 'non-scaling-stroke' }, gLungs);
        treePaths.push({ wall, lumen, dash, w: seg.w });
      }
    }

    // tráquea y laringe (fuera del escalado pulmonar)
    const gTr = el('g', { id: 'g-trachea' });
    el('rect', { x: 237, y: 58, width: 26, height: 150, rx: 7, fill: 'var(--airway-wall)' }, gTr);
    const lumenTr = el('rect', { x: 242, y: 58, width: 16, height: 150, rx: 4, fill: 'var(--airway-lumen)' }, gTr);
    for (let y = 70; y < 204; y += 11) el('path', { d: `M238 ${y} H262`, stroke: 'var(--cartilage)', 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: 0.8 }, gTr);
    const dashTr = el('path', { d: 'M250 40 V206', fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 9', 'stroke-width': 3, opacity: 0 }, gTr);
    el('path', { d: 'M232 34 C232 20 268 20 268 34 L262 62 H238 Z', fill: 'var(--airway-wall)', stroke: 'var(--body-line)', 'stroke-width': 1 }, gTr);

    // caja torácica (grupo escalado): clavículas, esternón y costillas
    const gCage = el('g', { id: 'g-cage' });
    const gSternum = el('g', {}, gCage);
    el('path', { d: `M${CX - 17} 140 Q${CX} 132 ${CX + 17} 140 L${CX + 15} 168 H${CX - 15} Z`, fill: 'var(--bone)', stroke: 'var(--bone-line)', 'stroke-width': 1.2 }, gSternum);
    el('rect', { x: CX - 13, y: 170, width: 26, height: 128, rx: 6, fill: 'var(--bone)', stroke: 'var(--bone-line)', 'stroke-width': 1.2 }, gSternum);
    el('path', { d: `M${CX - 8} 300 L${CX} 326 L${CX + 8} 300 Z`, fill: 'var(--bone)', stroke: 'var(--bone-line)', 'stroke-width': 1 }, gSternum);
    for (const s of [-1, 1]) el('path', { d: `M${CX + s * 14} 140 C${CX + s * 60} 126 ${CX + s * 112} 126 ${CX + s * 158} 144`, fill: 'none', stroke: 'var(--bone)', 'stroke-width': 6, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }, gCage);
    const ribs = [];
    for (let i = 0; i < RIB_L.length; i++) {
      for (const s of [-1, 1]) {
        const d = ribPath(i, s);
        const g = el('g', {}, gCage);
        el('path', { d, fill: 'none', stroke: 'var(--bone-line)', 'stroke-width': 6, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }, g);
        el('path', { d, fill: 'none', stroke: 'var(--bone)', 'stroke-width': 4, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }, g);
        el('path', { d, fill: 'none', stroke: 'var(--bone-hi)', 'stroke-width': 1.2, 'stroke-linecap': 'round', opacity: 0.7, 'vector-effect': 'non-scaling-stroke', transform: 'translate(0,-1)' }, g);
        ribs.push({ g, i });
      }
    }

    // boca / P_ao
    const lblMouth = txt(CX - 6, 14, 'lbl', '', torso, 'fig.mouth');
    lblMouth.setAttribute('text-anchor', 'end');
    const txtPao = txt(CX + 6, 14, 'val', '', torso);

    // ---------------------------------------------------------------- inset alveolar
    host = svg;
    const gA = el('g', { id: 'g-alv' });
    el('path', { d: `M${TX + 352} 288 L${ALV.x - 66} ${ALV.y + 66}`, stroke: 'var(--accent)', 'stroke-width': 1.3, 'stroke-dasharray': '4 4', fill: 'none', opacity: 0.8 }, gA);
    el('circle', { cx: TX + 352, cy: 288, r: 6, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.6 }, gA);
    el('circle', { cx: ALV.x, cy: ALV.y, r: ALV.r, fill: 'var(--inset-bg)', stroke: 'var(--accent)', 'stroke-width': 2 }, gA);
    el('path', { d: `M${ALV.x} ${ALV.y - ALV.r + 2} V${ALV.y - 38}`, stroke: 'var(--airway-wall)', 'stroke-width': 9, 'stroke-linecap': 'round', fill: 'none' }, gA);
    const sacs = [];
    const offs = [[0, 0, 27]].concat(Array.from({ length: 6 }, (_, k) => [Math.cos((k * Math.PI) / 3 + 0.5) * 46, Math.sin((k * Math.PI) / 3 + 0.5) * 46, 17]));
    for (const [dx, dy, r] of offs) {
      const base = el('circle', { fill: 'var(--alv-fill)', stroke: 'var(--alv-wall)', 'stroke-width': 3 }, gA);
      const tint = el('circle', { fill: 'none' }, gA);
      sacs.push({ base, tint, dx, dy, r });
    }
    const arrowsIn = [], arrowsOut = [];
    for (let k = 0; k < 6; k++) {
      arrowsIn.push(el('path', { fill: 'none', stroke: 'var(--c-palv)', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, gA));
      arrowsOut.push(el('path', { fill: 'none', stroke: 'var(--c-ppl)', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, gA));
    }
    txt(ALV.x, ALV.y - ALV.r - 8, 'lbl lbl-title', '', gA, 'fig.zoom').setAttribute('text-anchor', 'middle');
    const tOcc = txt(ALV.x, ALV.y + ALV.r - 12, 'lbl lbl-warn', '', gA);
    tOcc.setAttribute('text-anchor', 'middle');
    const rows = [[ALV.y + ALV.r + 28, 'P_alv', 'var(--c-palv)'], [ALV.y + ALV.r + 50, 'P_pl', 'var(--c-ppl)'], [ALV.y + ALV.r + 74, 'P_tp', 'var(--text)']];
    const vals = rows.map(([y, label, color]) => {
      el('circle', { cx: ALV.x - 102, cy: y - 4, r: 4, fill: color }, gA);
      rich(txt(ALV.x - 92, y, 'val', '', gA), label);
      return txt(ALV.x - 38, y, 'val val-strong', '', gA);
    });
    const [tIn, tOut, tPtp] = vals;
    txt(ALV.x - 94, ALV.y + ALV.r + 96, 'lbl lbl-soft', '', gA, 'fig.ptp');

    // escala de presión y leyenda de flujo
    const gS = el('g', {});
    el('rect', { x: 612, y: 648, width: 200, height: 9, rx: 4.5, fill: 'url(#gScale)', stroke: 'var(--body-line)', 'stroke-width': 0.8 }, gS);
    [['\u221215', 612], ['0', 712], ['+15', 812]].forEach(([c, x]) => txt(x, 674, 'tick', c, gS).setAttribute('text-anchor', 'middle'));
    txt(712, 642, 'lbl lbl-soft', '', gS, 'fig.scale').setAttribute('text-anchor', 'middle');

    // etiquetas con líneas guía: columna izquierda (anclada a la derecha) y una a la derecha
    const gL = el('g', { class: 'fig-labels' });
    const label = (side, y, key, tx, ty) => {
      const x = side === 'L' ? 164 : TX + 468;
      el('path', { d: `M${x + (side === 'L' ? 4 : -4)} ${y - 4} L${TX + tx} ${ty}`, class: 'leader', fill: 'none' }, gL);
      el('circle', { cx: TX + tx, cy: ty, r: 2.8, class: 'leader-dot' }, gL);
      const n = txt(side === 'L' ? 158 : TX + 474, y, 'lbl', '', gL, key);
      if (side === 'L') n.setAttribute('text-anchor', 'end');
    };
    label('L', 92, 'fig.trachea', 239, 92);
    label('L', 196, 'fig.bronchi', 176, 200);
    label('L', 266, 'fig.lung', 122, 266);
    label('L', 330, 'fig.pleura', 99, 330);
    label('L', 394, 'fig.ribcage', 90, 376);
    label('L', 470, 'fig.diaphragm', 130, 488);
    label('R', 424, 'fig.heart', 318, 384);

    return { svg, treePaths, ribs, gLungs, gCage, gSternum, gDiaph, dRight, dLeft, pleuraR, pleuraL, tintR, tintL,
      lumenTr, dashTr, sacs, arrowsIn, arrowsOut, tOcc, tIn, tOut, tPtp, txtPao, gA,
      s: { flow: 0, acc: 0, cal: -1, lastTxt: 0 } };
  }

  // --------------------------------------------------------------------- actualización
  function arrow(path, ang, r0, len, outward, hd) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const a = outward ? r0 : r0 + len, b = outward ? r0 + len : r0;
    const x1 = ALV.x + c * a, y1 = ALV.y + s * a, x2 = ALV.x + c * b, y2 = ALV.y + s * b;
    const hx = (k) => (ALV.x + c * b) - Math.cos(ang + (outward ? 0 : Math.PI) + k) * hd;
    const hy = (k) => (ALV.y + s * b) - Math.sin(ang + (outward ? 0 : Math.PI) + k) * hd;
    path.setAttribute('d', `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} M${hx(0.45).toFixed(1)} ${hy(0.45).toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} L${hx(-0.45).toFixed(1)} ${hy(-0.45).toFixed(1)}`);
    path.setAttribute('opacity', len < 3 ? 0 : 1);
  }

  /**
   * m: { v, flow, palv, ppl, ptp, pao, raw, dt, occluded, frcRef }
   * Escala visual: el volumen de referencia (2,5 L) se dibuja a tamaño base.
   */
  function update(r, m) {
    const vn = (m.v - (m.frcRef || 2.5)) / (m.frcRef || 2.5);
    const sx = clamp(1 + 0.55 * vn, 0.7, 1.35);
    const sy = clamp(1 + 0.42 * vn, 0.7, 1.35);
    const tl = `translate(${CX} ${APEX_Y}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-CX} ${-APEX_Y})`;
    r.gLungs.setAttribute('transform', tl);
    r.pleuraR.setAttribute('transform', tl); r.pleuraL.setAttribute('transform', tl);
    r.gCage.setAttribute('transform', `translate(${CX} 0) scale(${sx.toFixed(4)} 1) translate(${-CX} 0)`);
    r.gSternum.setAttribute('transform', `translate(0 ${(-70 * vn).toFixed(2)})`);
    for (const rb of r.ribs) rb.g.setAttribute('transform', `translate(0 ${(-95 * vn * (0.3 + 0.1 * rb.i)).toFixed(2)})`);

    // diafragma: la cúpula acompaña la base pulmonar y se aplana al descender
    const off = (BASE_Y - APEX_Y) * (sy - 1);
    const flat = clamp(vn * 38, -10, 22);
    r.gDiaph.setAttribute('transform', `translate(0 ${off.toFixed(2)})`);
    const top = (y) => (y - flat * 0.5).toFixed(1);
    r.dRight.setAttribute('d', `M98 468 C124 ${top(440)} 184 ${top(420)} 238 ${top(432)} L250 ${top(434)} L250 470 C200 ${470 - flat * 0.2} 150 478 98 500 Z`);
    r.dLeft.setAttribute('d', `M250 ${top(434)} L262 ${top(436)} C320 ${top(432)} 372 ${top(448)} 402 468 L402 500 C350 478 300 ${470 - flat * 0.2} 250 470 Z`);

    // color de la pleura y de los pulmones según presión
    const colPl = diverge(m.ppl + 2, 12, 0.9);
    r.pleuraR.setAttribute('stroke', colPl); r.pleuraL.setAttribute('stroke', colPl);
    const tint = diverge(m.palv, 12, 0.4);
    r.tintR.setAttribute('fill', tint); r.tintL.setAttribute('fill', tint);

    // flujo suavizado: el color y la opacidad cambian de forma continua al cruzar cero
    const s = r.s;
    s.flow += (m.flow - s.flow) * (1 - Math.exp(-(m.dt || 0.016) / 0.06));
    s.acc += m.flow * (m.dt || 0.016) * 64;
    const col = mixFlow(clamp(0.5 + 0.5 * (s.flow / 0.2), 0, 1));
    const op = (clamp(Math.abs(s.flow) / 0.1, 0, 1) * 0.95).toFixed(3);
    const off2 = (-s.acc).toFixed(2);
    r.dashTr.setAttribute('stroke', col); r.dashTr.setAttribute('opacity', op); r.dashTr.setAttribute('stroke-dashoffset', off2);
    for (const t of r.treePaths) { t.dash.setAttribute('stroke', col); t.dash.setAttribute('opacity', op); t.dash.setAttribute('stroke-dashoffset', off2); }

    // calibre: R ∝ r⁻⁴ (Poiseuille)
    const cal = clamp(Math.pow(m.raw / 2, -0.25), 0.45, 1.15);
    if (Math.abs(cal - s.cal) > 0.004) {
      s.cal = cal;
      for (const t of r.treePaths) {
        const w = Math.max(1.2, t.w * cal * 0.9);
        t.lumen.setAttribute('stroke-width', w.toFixed(2)); t.wall.setAttribute('stroke-width', (w + 3).toFixed(2));
        t.dash.setAttribute('stroke-width', Math.max(1.4, w * 0.5).toFixed(2));
      }
      const lw = Math.max(8, 16 * cal);
      r.lumenTr.setAttribute('width', lw.toFixed(2)); r.lumenTr.setAttribute('x', (250 - lw / 2).toFixed(2));
    }

    // alvéolo ampliado
    const sa = clamp(1 + 1.1 * vn, 0.72, 1.5);
    const tintA = diverge(m.palv, 12, 0.55);
    for (const sc of r.sacs) {
      for (const n of [sc.base, sc.tint]) {
        n.setAttribute('cx', (ALV.x + sc.dx * sa).toFixed(1)); n.setAttribute('cy', (ALV.y + 8 + sc.dy * sa).toFixed(1));
        n.setAttribute('r', (sc.r * sa).toFixed(1));
      }
      sc.tint.setAttribute('fill', tintA);
    }
    const rc = 27 * sa;
    const lenIn = clamp(Math.abs(m.palv) * 1.8, 0, 22), lenOut = clamp(Math.abs(m.ppl) * 1.8, 0, 30);
    r.arrowsIn.forEach((p, k) => arrow(p, (k * Math.PI) / 3 + 0.5, rc * 0.25, lenIn, m.palv > 0, 5));
    r.arrowsOut.forEach((p, k) => arrow(p, (k * Math.PI) / 3 + 0.52 + Math.PI / 6, rc + 62 * sa - 20 + 30, lenOut, m.ppl < 0, 5));
    if (r.s.occ !== !!m.occluded) { r.s.occ = !!m.occluded; r.tOcc.textContent = m.occluded ? (m.occlText || '') : ''; }

    // textos numéricos a ~12 Hz para que se lean sin parpadeo
    s.lastTxt += m.dt || 0.016;
    if (s.lastTxt >= 0.08) {
      s.lastTxt = 0;
      r.tIn.textContent = f1(m.palv); r.tOut.textContent = f1(m.ppl); r.tPtp.textContent = `${f1(m.ptp)} cmH₂O`;
      r.txtPao.textContent = `${f1(m.pao)} cmH₂O · ${f2(m.flow)} L/s`;
    }
  }

  return { build, update, rich, diverge, mixFlow, CX };
});
