// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Modelo de mecánica respiratoria de un compartimento con pared torácica en serie.
// Sin dependencias; funciona en el navegador (window.RespPhysics) y en Node (require).
//
// Ecuación del movimiento (Rohrer / Otis):   Pao + Pmus = ΔV / Crs + R · V̇
//   Crs = CL · Ccw / (CL + Ccw)                 (pulmón y pared torácica en serie)
//   Palv = Pao − R · V̇ = ΔV / Crs − Pmus         (presión alveolar, manométrica)
//   Ppl  = Ppl0 + ΔV / Ccw − Pmus                (presión pleural)
//   Ptp  = Palv − Ppl                            (identidad exacta, no un ajuste)
// Presiones en cmH2O, volúmenes en L, flujos en L/s, tiempos en s.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RespPhysics = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PATM = 1033.2; // 1 atm expresada en cmH2O

  /** Magnitudes derivadas de los parámetros (equilibrio en reposo, sin esfuerzo ni presión). */
  function derive(p) {
    const crs = (p.cl * p.ccw) / (p.cl + p.ccw);
    // Equilibrio: Ptp(V) = -Ppl(V) con Ptp = (V - V0L)/CL y Ppl = (V - Vcw0)/Ccw
    const frc = (p.v0l / p.cl + p.vcw0 / p.ccw) / (1 / p.cl + 1 / p.ccw);
    const k = p.rExpFactor || 1;
    return {
      crs,
      ers: 1 / crs,
      frc,
      ppl0: (frc - p.vcw0) / p.ccw,
      ptp0: (frc - p.v0l) / p.cl,
      tau: p.raw * crs,
      tauExp: p.raw * k * crs,
    };
  }

  function timing(p) {
    const period = 60 / p.rr;
    return { period, ti: period / (1 + p.ie) };
  }

  const smoothstep = (x) => {
    const c = Math.min(1, Math.max(0, x));
    return c * c * (3 - 2 * c);
  };

  /** Presión en la apertura de la vía aérea (Pao) y esfuerzo muscular (Pmus) según la fase 0..1. */
  function driveAt(phase, p) {
    const { period, ti } = timing(p);
    const ts = (((phase % 1) + 1) % 1) * period;
    if (p.mode === 'pcv') {
      const rise = Math.min(0.15, ti * 0.25);
      const s = ts < ti ? smoothstep(ts / rise) : 1 - smoothstep((ts - ti) / rise);
      return { pao: p.peep + p.dpControl * s, pmus: 0 };
    }
    const hump = ts < ti ? Math.sin((Math.PI * ts) / ti) : 0;
    return { pao: p.peep, pmus: p.pmusMax * hump };
  }

  /** Estado instantáneo para un volumen V y una fase dados (vía aérea abierta). */
  function evaluate(V, phase, p, d) {
    const { pao, pmus } = driveAt(phase, p);
    const dV = V - d.frc;
    const drive = pao + pmus - dV / d.crs;
    const k = p.rExpFactor || 1;
    const flow = drive >= 0 ? drive / p.raw : drive / (p.raw * k);
    const palv = dV / d.crs - pmus;
    const ppl = d.ppl0 + dV / p.ccw - pmus;
    return { pao, pmus, flow, palv, ppl, ptp: palv - ppl, dV };
  }

  /**
   * Glotis cerrada (maniobra de Müller): el gas alveolar queda aislado y cumple Boyle.
   * (PATM + Palv)(V0 + ΔV) = PATM · V0, con Palv = ΔV/Crs − Pmus, oclusión desde la CFR.
   */
  function boyleOcclusion(pmus, p, d) {
    const E = d.ers;
    const v0 = d.frc;
    const b = E * v0 + PATM - pmus;
    const dV = (-b + Math.sqrt(b * b + 4 * E * pmus * v0)) / (2 * E);
    const palv = E * dV - pmus;
    const ppl = d.ppl0 + dV / p.ccw - pmus;
    return { pao: 0, pmus, flow: 0, palv, ppl, ptp: palv - ppl, dV, v: v0 + dV,
      boyle: (PATM + palv) * (v0 + dV), boyleRef: PATM * v0 };
  }

  function createState(p) {
    const d = derive(p);
    const v = d.frc + (p.mode === 'pcv' || p.peep > 0 ? p.peep * d.crs : 0);
    return {
      v, phase: 0, time: 0, cycles: 0,
      cur: evaluate(v, 0, p, d),
      cycle: { vMin: v, vMax: v, paoMax: 0, palvMin: 0, palvMax: 0, pplMin: 0 },
      last: { vt: 0, ve: 0, ppeak: 0, autoPeep: 0, driving: 0, pplMin: 0, palvMin: 0, palvMax: 0, valid: false },
    };
  }

  /** Un paso RK4 sobre V con la fase avanzando a RR/60 ciclos por segundo. */
  function step(s, p, h) {
    const d = derive(p);
    const dphi = h / timing(p).period;
    if (p.occluded) {
      const ph = s.phase + dphi;
      const o = boyleOcclusion(driveAt(ph, p).pmus, p, d);
      s.v = o.v;
      s.cur = o;
    } else {
      const f = (V, ph) => evaluate(V, ph, p, d).flow;
      const k1 = f(s.v, s.phase);
      const k2 = f(s.v + 0.5 * h * k1, s.phase + 0.5 * dphi);
      const k3 = f(s.v + 0.5 * h * k2, s.phase + 0.5 * dphi);
      const k4 = f(s.v + h * k3, s.phase + dphi);
      s.v = Math.max(0.3, s.v + (h * (k1 + 2 * k2 + 2 * k3 + k4)) / 6);
      s.cur = evaluate(s.v, s.phase + dphi, p, d);
    }
    s.time += h;
    s.phase += dphi;

    const c = s.cycle;
    if (s.v < c.vMin) c.vMin = s.v;
    if (s.v > c.vMax) c.vMax = s.v;
    if (s.cur.pao > c.paoMax) c.paoMax = s.cur.pao;
    if (s.cur.palv < c.palvMin) c.palvMin = s.cur.palv;
    if (s.cur.palv > c.palvMax) c.palvMax = s.cur.palv;
    if (s.cur.ppl < c.pplMin) c.pplMin = s.cur.ppl;

    if (s.phase >= 1) {
      s.phase -= 1;
      s.cycles += 1;
      const vt = c.vMax - c.vMin;
      s.last = {
        vt, ve: vt * p.rr, ppeak: c.paoMax, autoPeep: Math.max(0, s.cur.palv - p.peep),
        driving: vt / d.crs, pplMin: c.pplMin, palvMin: c.palvMin, palvMax: c.palvMax, valid: true,
      };
      s.cycle = { vMin: s.v, vMax: s.v, paoMax: s.cur.pao, palvMin: s.cur.palv, palvMax: s.cur.palv, pplMin: s.cur.ppl };
    }
    return s;
  }

  /** Simula n ciclos desde el equilibrio y devuelve las muestras del último (curva fantasma). */
  function simulateLastCycle(p, nCycles = 4, h = 0.005) {
    const s = createState(p);
    const d = derive(p);
    const samples = [];
    const per = timing(p).period;
    const total = Math.round((per * nCycles) / h);
    const keepFrom = Math.round((per * (nCycles - 1)) / h);
    for (let i = 0; i < total; i++) {
      step(s, p, h);
      if (i >= keepFrom && i % 2 === 0) {
        samples.push({ v: s.v, flow: s.cur.flow, pao: s.cur.pao, palv: s.cur.palv, ppl: s.cur.ppl, ptp: s.cur.ptp, pmus: s.cur.pmus });
      }
    }
    return { samples, state: s, d };
  }

  return { PATM, derive, timing, driveAt, evaluate, boyleOcclusion, createState, step, simulateLastCycle };
});
