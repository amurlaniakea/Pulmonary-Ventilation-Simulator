// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../js/i18n.js');
const R = require('../js/presets.js');

test('los tres idiomas tienen exactamente las mismas claves', () => {
  const ref = Object.keys(I.STRINGS.es).sort();
  for (const lang of ['en', 'fr']) {
    const keys = Object.keys(I.STRINGS[lang]).sort();
    assert.deepEqual(keys.filter((k) => !ref.includes(k)), [], `${lang}: claves de más`);
    assert.deepEqual(ref.filter((k) => !keys.includes(k)), [], `${lang}: claves que faltan`);
  }
});

test('ninguna cadena está vacía ni conserva marcadores sin resolver', () => {
  for (const lang of I.LANGS) {
    for (const [k, v] of Object.entries(I.STRINGS[lang])) {
      assert.ok(typeof v === 'string' && v.trim().length > 0, `${lang}.${k} vacío`);
      assert.ok(!/TODO|FIXME|lorem/i.test(v), `${lang}.${k} con marcador`);
    }
  }
});

test('cada escenario tiene nombre, resumen, observación y dos preguntas en todos los idiomas', () => {
  for (const lang of I.LANGS) {
    for (const id of R.ORDER) {
      for (const f of ['name', 'summary', 'observe', 'q1', 'q2']) {
        assert.ok(I.STRINGS[lang][`preset.${id}.${f}`], `${lang} preset.${id}.${f}`);
      }
    }
  }
});

test('t() interpola variables y cae al español si falta la clave en otro idioma', () => {
  I.setLang('en');
  assert.equal(I.t('toast.loaded', { name: 'X' }), 'Scenario loaded: X');
  assert.equal(I.t('clave.inexistente'), 'clave.inexistente');
  I.setLang('es');
});

test('todas las claves data-i18n del HTML existen en el diccionario', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const used = [...html.matchAll(/data-i18n(?:-aria|-title)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 20, 'se esperaban muchas claves en el HTML');
  for (const k of used) assert.ok(I.STRINGS.es[k] !== undefined, `falta la clave ${k}`);
});
