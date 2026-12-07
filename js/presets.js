// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Escenarios clínicos con valores DIDÁCTICOS (órdenes de magnitud de la bibliografía,
// no datos de un paciente). Los textos viven en i18n.js bajo las claves preset.<id>.*
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RespPresets = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // cl, ccw: L/cmH2O · raw: cmH2O·s/L · v0l, vcw0: volumen de reposo de pulmón y pared (L)
  // rExpFactor: multiplicador de Raw solo en espiración (limitación espiratoria simplificada)
  // ie: parte espiratoria de la relación I:E (ie=2 → 1:2)
  const PRESETS = {
    healthy: { id: 'healthy', cl: 0.20, ccw: 0.20, raw: 2.0, rExpFactor: 1, v0l: 1.5, vcw0: 3.5,
      mode: 'spont', rr: 12, ie: 2, pmusMax: 5.5, dpControl: 10, peep: 0 },
    emphysema: { id: 'emphysema', cl: 0.45, ccw: 0.20, raw: 7.0, rExpFactor: 2.0, v0l: 2.9, vcw0: 3.5,
      mode: 'spont', rr: 20, ie: 2, pmusMax: 9, dpControl: 10, peep: 0 },
    fibrosis: { id: 'fibrosis', cl: 0.05, ccw: 0.20, raw: 2.5, rExpFactor: 1, v0l: 1.375, vcw0: 3.5,
      mode: 'spont', rr: 22, ie: 2, pmusMax: 10, dpControl: 10, peep: 0 },
    asthma: { id: 'asthma', cl: 0.19, ccw: 0.20, raw: 12, rExpFactor: 1.8, v0l: 1.5, vcw0: 3.5,
      mode: 'spont', rr: 20, ie: 2, pmusMax: 12, dpControl: 10, peep: 0 },
    ards: { id: 'ards', cl: 0.03, ccw: 0.20, raw: 4.0, rExpFactor: 1, v0l: 1.315, vcw0: 3.5,
      mode: 'pcv', rr: 20, ie: 1.5, pmusMax: 6, dpControl: 15, peep: 8 },
    obesity: { id: 'obesity', cl: 0.20, ccw: 0.08, raw: 3.0, rExpFactor: 1, v0l: 1.4, vcw0: 2.6,
      mode: 'spont', rr: 14, ie: 2, pmusMax: 9, dpControl: 10, peep: 0 },
  };
  const ORDER = ['healthy', 'emphysema', 'fibrosis', 'asthma', 'ards', 'obesity'];

  // Rangos de los controles (también los usan los tests para validar los escenarios)
  const RANGES = {
    cl: [0.02, 0.60, 0.005], ccw: [0.04, 0.40, 0.005], raw: [0.5, 30, 0.5],
    rr: [6, 40, 1], pmusMax: [0, 25, 0.5], dpControl: [0, 30, 0.5], peep: [0, 15, 1],
  };
  const IE_OPTIONS = [1, 1.5, 2, 3, 4];

  function params(id) {
    return Object.assign({ occluded: false }, PRESETS[id]);
  }

  return { PRESETS, ORDER, RANGES, IE_OPTIONS, params };
});
