'use strict';
// SGH NICU standard PN bags: composition and energy must reproduce the SGH NICU formulation
// sheet (Sept 2024). Energy = AA 4 kcal/g + glucose 3.9 kcal/g (sheet basis). Plain dextrose
// fluids keep 3.4 kcal/g (dextrose monohydrate).
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const m = /const IV_FLUID_COMPOSITION = (\{[\s\S]*?\n  \});/.exec(html);
assert.ok(m, 'IV_FLUID_COMPOSITION not found');
const COMP = Function('return ' + m[1])();
const kcalPerL = c => (c.aa * 4 + c.glucose * (c.kcalG || 3.4)) * 1000;

// SGH sheet "Total energy, kcal" per litre and "Content in 1L" values
const SHEET = {
  tpnStarter:    { kcal: 521.3, aa: 33, glucose: 100,   na: 30, k: 0,  ca: 14,   mg: 2.5, p: 15,   osm: 882 },
  tpnPreterm:    { kcal: 510,   aa: 30, glucose: 100,   na: 37, k: 22, ca: 13,   mg: 2.5, p: 12,   osm: 918 },
  tpnHighNa:     { kcal: 512.2, aa: 30, glucose: 100,   na: 56, k: 22, ca: 13,   mg: 2.5, p: 15,   osm: 956 },
  tpnD75:        { kcal: 410,   aa: 30, glucose: 75,    na: 37, k: 22, ca: 13,   mg: 2.5, p: 12,   osm: 781 },
  tpnTerm:       { kcal: 565,   aa: 23, glucose: 120,   na: 25, k: 20, ca: 12,   mg: 2.5, p: 10,   osm: 947 },
  tpnPeripheral: { kcal: 510,   aa: 30, glucose: 100,   na: 37, k: 22, ca: 3.5,  mg: 2.5, p: 3,    osm: 902 },
  tpnPeriphTerm: { kcal: 565,   aa: 23, glucose: 120,   na: 25, k: 20, ca: 3.5,  mg: 2.5, p: 3,    osm: 931 },
  tpnFluidRestr: { kcal: 571,   aa: 33, glucose: 112.5, na: 42, k: 25, ca: 14.8, mg: 2.8, p: 13.3, osm: 1029 }
};

for (const [key, s] of Object.entries(SHEET)) {
  test('SGH bag ' + key + ' matches the formulation sheet', () => {
    const c = COMP[key];
    assert.ok(c, key + ' must be selectable in the calculator');
    for (const f of ['aa', 'glucose', 'na', 'k', 'ca', 'mg', 'p']) assert.ok(Math.abs(c[f] * 1000 - s[f]) < 1e-9, `${key}.${f}`);
    assert.equal(c.osm, s.osm);
    assert.ok(Math.abs(kcalPerL(c) - s.kcal) / s.kcal < 0.01, `${key} ${kcalPerL(c)} vs sheet ${s.kcal} kcal/L`);
  });
}

test('Standard Preterm PN at 135 mL/kg/d gives the sheet\'s 68.8 kcal/kg/d', () => {
  assert.ok(Math.abs(kcalPerL(COMP.tpnPreterm) * 0.135 - 68.8) < 0.1);
});

test('plain dextrose fluids keep the monohydrate factor (3.4 kcal/g)', () => {
  assert.equal(kcalPerL(COMP.D10), 340);
});

test('every TPN bag is listed in the IV type dropdown and TPN_TYPES', () => {
  for (const key of Object.keys(SHEET)) {
    assert.ok(html.includes(`<option value="${key}"`), key + ' option');
    assert.ok(new RegExp("const TPN_TYPES = \\[[^\\]]*'" + key + "'").test(html), key + ' in TPN_TYPES');
  }
});
