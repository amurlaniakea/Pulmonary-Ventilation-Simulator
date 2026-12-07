// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/physics.js');
const R = require('../js/presets.js');

test('los escenarios respetan los rangos de los controles', () => {
  for (const id of R.ORDER) {
    const p = R.PRESETS[id];
    for (const k of Object.keys(R.RANGES)) {
      const [lo, hi] = R.RANGES[k];
      assert.ok(p[k] >= lo && p[k] <= hi, `${id}.${k}=${p[k]} fuera de [${lo}, ${hi}]`);
    }
    assert.ok(R.IE_OPTIONS.includes(p.ie), `${id}.ie`);
  }
});

test('valores fisiológicos plausibles por escenario (órdenes de magnitud)', () => {
  const run = (id) => { const r = P.simulateLastCycle(R.params(id), 10); return { d: r.d, last: r.state.last }; };
  const h = run('healthy');
  assert.ok(h.last.vt > 0.4 && h.last.vt < 0.7, `Vt sano ${h.last.vt}`);
  assert.ok(h.d.frc > 2.2 && h.d.frc < 2.8);
  const e = run('emphysema');
  assert.ok(e.d.frc > h.d.frc, 'hiperinsuflación: CFR enfisema > sano');
  const f = run('fibrosis');
  assert.ok(f.d.frc < h.d.frc, 'restricción: CFR fibrosis < sano');
  const a = run('ards');
  assert.ok(a.last.vt > 0.3 && a.last.vt < 0.5, `Vt SDRA ${a.last.vt}`);
  assert.ok(a.last.ppeak < 30, 'presión pico < 30 cmH2O');
});

test('todos los escenarios llegan a régimen: Vt de ciclos consecutivos converge', () => {
  for (const id of R.ORDER) {
    const p = R.params(id);
    const s = P.createState(p);
    const vts = [];
    for (let i = 0; i < 40 * 200; i++) {
      const before = s.cycles;
      P.step(s, p, 0.005);
      if (s.cycles > before) vts.push(s.last.vt);
    }
    const n = vts.length;
    assert.ok(n >= 6, `${id}: ciclos ${n}`);
    assert.ok(Math.abs(vts[n - 1] - vts[n - 2]) < 0.01, `${id}: Vt no converge ${vts.slice(-3)}`);
  }
});
