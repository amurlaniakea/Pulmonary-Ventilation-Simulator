// SPDX-FileCopyrightText: 2026 Pedro Sordo Martínez <amurlaniakea@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', '.git'].includes(e.name)) walk(rel, out); } else out.push(rel);
  }
  return out;
};

test('todo archivo de código lleva cabecera SPDX con autoría y licencia', () => {
  const files = [...walk('js'), ...walk('css'), ...walk('tests'), ...walk('.github'), 'index.html'];
  for (const f of files) {
    if (!/\.(js|css|html|yml)$/.test(f)) continue;
    const head = read(f).slice(0, 500);
    assert.ok(head.includes('SPDX-License-Identifier: AGPL-3.0-or-later'), `${f}: falta SPDX-License-Identifier`);
    assert.ok(head.includes('Pedro Sordo Martínez'), `${f}: falta la autoría (con tilde)`);
  }
});

test('LICENSE es el texto completo de la AGPL-3.0', () => {
  const lic = read('LICENSE');
  assert.ok(lic.split('\n').length > 600, 'LICENSE demasiado corto');
  assert.ok(lic.includes('GNU AFFERO GENERAL PUBLIC LICENSE') && lic.includes('END OF TERMS AND CONDITIONS'));
});

test('el HTML carga solo scripts y estilos locales (cero dependencias externas)', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const r of refs) {
    if (r.startsWith('data:') || r.startsWith('https://github.com/amurlaniakea/')) continue;
    assert.ok(!/^(https?:)?\/\//.test(r), `recurso externo: ${r}`);
    assert.ok(fs.existsSync(path.join(root, r)), `no existe el archivo ${r}`);
  }
  assert.ok(!/tailwind|googleapis|cdn\./i.test(html), 'dependencia de CDN');
});

test('los ids que usa app.js existen en el HTML o se crean dinámicamente', () => {
  const html = read('index.html');
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const dynamic = /^(out-|rg-|sig-|d-|k-|e-|chip-custom)/;
  const app = read('js/app.js');
  for (const m of app.matchAll(/\$\('([^']+)'\)/g)) {
    const id = m[1];
    assert.ok(ids.has(id) || dynamic.test(id), `app.js usa #${id} que no existe`);
  }
});

test('CITATION.cff y README respetan la autoría exacta y la licencia', () => {
  const cff = read('CITATION.cff');
  assert.ok(cff.includes('Sordo Martínez') && cff.includes('AGPL-3.0-or-later'));
  const readme = read('README.md');
  assert.ok(readme.includes('© 2026 Pedro Sordo Martínez'));
  assert.ok(readme.includes('## Cómo citar'));
  assert.ok(!/Mart\\'inez/.test(readme), 'BibTeX debe usar UTF-8, no {\\\'i}');
});

test('la CSS respeta el atributo hidden (los controles ocultos por modo no deben verse)', () => {
  assert.ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(read('css/styles.css')));
});

test('el DOI de Zenodo es el mismo en CITATION.cff, README (insignia, texto y BibTeX)', () => {
  const doi = /^doi:\s*(10\.5281\/zenodo\.\d+)\s*$/m.exec(read('CITATION.cff'));
  assert.ok(doi, 'CITATION.cff sin doi');
  const readme = read('README.md');
  assert.equal((readme.match(new RegExp(doi[1].replace(/[./]/g, '\\$&'), 'g')) || []).length >= 4, true, 'el DOI debe aparecer en insignia, enlace, texto y BibTeX');
  assert.ok(readme.includes(`doi     = {${doi[1]}}`));
});
