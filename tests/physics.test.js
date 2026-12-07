// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/physics.js');
const R = require('../js/presets.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} esperado ${b} ±${tol}, obtenido ${a}`);

test('derive: pulmón sano en reposo (CFR 2.5 L, Ppl -5, Crs 0.1)', () => {
  const d = P.derive(R.params('healthy'));
  near(d.crs, 0.1, 1e-12, 'Crs');
  near(d.frc, 2.5, 1e-12, 'CFR');
  near(d.ppl0, -5, 1e-12, 'Ppl0');
  near(d.ptp0, 5, 1e-12, 'Ptp0');
  near(d.tau, 0.2, 1e-12, 'tau = R·Crs');
});

test('identidad Ptp = Palv - Ppl exacta en todos los escenarios, modos y fases', () => {
  for (const id of R.ORDER) {
    for (const mode of ['spont', 'pcv']) {
      const p = Object.assign(R.params(id), { mode });
      const d = P.derive(p);
      for (let ph = 0; ph < 1; ph += 0.05) {
        for (const V of [d.frc - 0.3, d.frc, d.frc + 0.7]) {
          const e = P.evaluate(V, ph, p, d);
          near(e.ptp, e.palv - e.ppl, 1e-12, `${id}/${mode} Ptp=Palv-Ppl`);
          // Fórmula independiente: Ptp = Ptp0 + ΔV/CL (el esfuerzo muscular se cancela)
          near(e.ptp, d.ptp0 + (V - d.frc) / p.cl, 1e-9, `${id}/${mode} Ptp=Ptp0+ΔV/CL`);
        }
      }
    }
  }
});

test('elastancia estática del sistema = 1/CL + 1/Ccw (regresión del error de signo)', () => {
  const p = R.params('healthy');
  const d = P.derive(p);
  const a = P.evaluate(d.frc, 0.9, p, d); // fase espiratoria: sin esfuerzo
  const b = P.evaluate(d.frc + 1, 0.9, p, d);
  near((b.palv - a.palv) / 1, 1 / p.cl + 1 / p.ccw, 1e-9, 'dPalv/dV');
  near((b.ptp - a.ptp) / 1, 1 / p.cl, 1e-9, 'dPtp/dV = 1/CL');
});

test('relajación pasiva exponencial con tau = R·Crs (solución analítica)', () => {
  const p = Object.assign(R.params('healthy'), { pmusMax: 0 });
  const d = P.derive(p);
  const s = P.createState(p);
  s.v = d.frc + 0.5;
  const h = 0.005;
  const n = Math.round(d.tau / h);
  for (let i = 0; i < n; i++) P.step(s, p, h);
  near(s.v - d.frc, 0.5 * Math.exp(-1), 1e-4, 'ΔV(τ)');
});

test('una pared torácica rígida eleva el trabajo: Crs menor con Ccw baja', () => {
  const sano = P.derive(R.params('healthy'));
  const obeso = P.derive(R.params('obesity'));
  assert.ok(obeso.crs < sano.crs);
});

test('la presión positiva ventila (regresión: el modo controlado antiguo no movía volumen)', () => {
  const p = Object.assign(R.params('healthy'), { mode: 'pcv', dpControl: 10, peep: 0 });
  const r = P.simulateLastCycle(p, 6);
  assert.ok(r.state.last.vt > 0.8 * 10 * 0.1, `Vt=${r.state.last.vt}`);
  near(r.state.last.vt, 10 * 0.1, 0.05, 'Vt ≈ ΔP·Crs');
});

test('PEEP desplaza el volumen de reposo en ΔV = PEEP·Crs', () => {
  const p = Object.assign(R.params('healthy'), { mode: 'pcv', dpControl: 0, peep: 10 });
  const d = P.derive(p);
  const s = P.createState(p);
  s.v = d.frc;
  for (let i = 0; i < 2000; i++) P.step(s, p, 0.005);
  near(s.v, d.frc + 10 * d.crs, 2e-3, 'V con PEEP');
});

test('atrapamiento aéreo: PEEP intrínseca alta en enfisema y asma, nula en sano', () => {
  const ap = (id) => P.simulateLastCycle(R.params(id), 10).state.last.autoPeep;
  assert.ok(ap('emphysema') > 0.5, 'enfisema');
  assert.ok(ap('asthma') > 0.5, 'asma');
  near(ap('healthy'), 0, 0.05, 'sano');
});

test('la fibrosis exige más esfuerzo: con el mismo Pmus mueve menos volumen que el sano', () => {
  const same = { pmusMax: 8 };
  const vt = (id) => P.simulateLastCycle(Object.assign(R.params(id), same), 6).state.last.vt;
  assert.ok(vt('fibrosis') < 0.5 * vt('healthy'));
});

test('Boyle con glotis cerrada: (PATM+Palv)(V0+ΔV) = PATM·V0 y ΔV es mínimo', () => {
  const p = R.params('healthy');
  const d = P.derive(p);
  for (const pmus of [2, 6, 10, 20]) {
    const o = P.boyleOcclusion(pmus, p, d);
    near(o.boyle, o.boyleRef, 1e-6, `P·V (Pmus ${pmus})`);
    assert.ok(o.dV > 0 && o.dV < 0.1, `ΔV=${o.dV}`);
    assert.ok(o.palv < 0, 'Palv negativa en inspiración contra glotis cerrada');
    near(o.ptp, o.palv - o.ppl, 1e-12);
  }
  assert.equal(P.boyleOcclusion(0, p, d).dV, 0);
});

test('el flujo integrado reproduce el cambio de volumen', () => {
  const p = R.params('asthma');
  const s = P.createState(p);
  const v0 = s.v;
  let vol = 0;
  for (let i = 0; i < 4000; i++) { P.step(s, p, 0.005); vol += s.cur.flow * 0.005; }
  near(s.v - v0, vol, 5e-3, 'ΔV vs ∫V̇dt');
});

test('la fase es continua al cambiar la frecuencia en caliente', () => {
  const p = R.params('healthy');
  const s = P.createState(p);
  let prev = s.cur.pmus;
  for (let i = 0; i < 6000; i++) {
    if (i === 3000) p.rr = 30;
    P.step(s, p, 0.005);
    assert.ok(Math.abs(s.cur.pmus - prev) < 0.2, `salto de Pmus ${prev} → ${s.cur.pmus} en i=${i}`);
    prev = s.cur.pmus;
  }
});

test('estabilidad: ningún escenario ni extremo de los controles se sale de rango', () => {
  for (const id of R.ORDER) {
    for (const mode of ['spont', 'pcv']) {
      for (const rr of [6, 40]) {
        const p = Object.assign(R.params(id), { mode, rr });
        const s = P.createState(p);
        for (let i = 0; i < 8000; i++) {
          P.step(s, p, 0.005);
          assert.ok(Number.isFinite(s.v) && s.v > 0.3 && s.v < 9, `${id}/${mode}/${rr}: V=${s.v}`);
        }
      }
    }
  }
});
