'use strict';
// LMS engine tests. Expected values come from an independent port of the reference R
// function calc_fenton_lms() (Cole LMS + WHO 2006 restriction), computed with SciPy.
// The LM S parameters below are synthetic test values, NOT Fenton reference data.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function extractFunction(name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(html);
  assert.ok(m, 'Expected function ' + name);
  const open = html.indexOf('{', m.index);
  let depth = 0;
  for (let i = open; i < html.length; i++) {
    if (html[i] === '{') depth++;
    if (html[i] === '}') { depth--; if (depth === 0) return html.slice(m.index, i + 1); }
  }
  throw new Error('Unclosed ' + name);
}
const context = {};
vm.createContext(context);
vm.runInContext(['normCdf', 'lmsValueAtZ', 'lmsZ'].map(extractFunction).join('\n'), context);
const REF = [
 {
  "name": "R example length 30 wk",
  "x": 40.5,
  "L": 1.0,
  "M": 40.398,
  "S": 0.06,
  "restrict": false,
  "z": 0.042081291153025134,
  "centile": 51.67830527723085
 },
 {
  "name": "at median",
  "x": 1.5,
  "L": -0.5,
  "M": 1.5,
  "S": 0.15,
  "restrict": true,
  "z": -0.0,
  "centile": 50.0
 },
 {
  "name": "weight typical L<0",
  "x": 1.2,
  "L": -0.3,
  "M": 1.45,
  "S": 0.16,
  "restrict": true,
  "z": -1.2169812358190322,
  "centile": 11.180567761734645
 },
 {
  "name": "weight L=0 (log)",
  "x": 2.0,
  "L": 0.0,
  "M": 1.6,
  "S": 0.14,
  "restrict": true,
  "z": 1.5938825093872124,
  "centile": 94.45188236839918
 },
 {
  "name": "weight +4 SD restricted",
  "x": 3.4,
  "L": 0.2,
  "M": 1.6,
  "S": 0.15,
  "restrict": true,
  "z": 5.926051862297186,
  "centile": 99.9999998448477
 },
 {
  "name": "weight +4 SD unrestricted",
  "x": 3.4,
  "L": 0.2,
  "M": 1.6,
  "S": 0.15,
  "restrict": false,
  "z": 5.423700507316606,
  "centile": 99.99999708111686
 },
 {
  "name": "weight -4 SD restricted",
  "x": 0.75,
  "L": 0.2,
  "M": 1.6,
  "S": 0.15,
  "restrict": true,
  "z": -4.413302010631986,
  "centile": 0.0005090291062405049
 },
 {
  "name": "weight -3.5 SD restricted L<0",
  "x": 0.85,
  "L": -0.5,
  "M": 1.6,
  "S": 0.14,
  "restrict": true,
  "z": -4.755422849544077,
  "centile": 9.901573881284275e-05
 },
 {
  "name": "HC small z",
  "x": 27.1,
  "L": 1.0,
  "M": 28.0,
  "S": 0.045,
  "restrict": false,
  "z": -0.7142857142857142,
  "centile": 23.752526202697656
 },
 {
  "name": "length -2.5 SD",
  "x": 36.0,
  "L": 1.0,
  "M": 40.0,
  "S": 0.04,
  "restrict": false,
  "z": -2.4999999999999996,
  "centile": 0.6209665325776138
 }
];

for (const c of REF) {
  test('LMS matches reference: ' + c.name, () => {
    const r = context.lmsZ(c.x, c.L, c.M, c.S, c.restrict);
    assert.ok(r, 'expected a result');
    assert.ok(Math.abs(r.z - c.z) < 1e-9, `z ${r.z} vs ${c.z}`);
    assert.ok(Math.abs(r.centile - c.centile) < 1e-7, `centile ${r.centile} vs ${c.centile}`);
  });
}

test('normal CDF hits standard centile anchors', () => {
  [[-1.8807936, 3], [-1.2815516, 10], [0, 50], [1.2815516, 90], [1.8807936, 97], [1.959964, 97.5]].forEach(([z, p]) => {
    assert.ok(Math.abs(context.normCdf(z) * 100 - p) < 1e-4, `${z} -> ${context.normCdf(z) * 100}`);
  });
});

test('inverse LMS round-trips within the ordinary range', () => {
  [[-0.4, 1.5, 0.15], [0, 1.6, 0.14], [1, 40, 0.05]].forEach(([L, M, S]) => {
    [-2.5, -1, 0, 1.3, 2.9].forEach(z => {
      const x = context.lmsValueAtZ(z, L, M, S);
      assert.ok(Math.abs(context.lmsZ(x, L, M, S, false).z - z) < 1e-9);
    });
  });
});

test('invalid inputs return null instead of a number', () => {
  assert.equal(context.lmsZ(0, 1, 40, 0.05, false), null);
  assert.equal(context.lmsZ(-1, 1, 40, 0.05, false), null);
  assert.equal(context.lmsZ(40, 1, 0, 0.05, false), null);
  assert.equal(context.lmsZ('abc', 1, 40, 0.05, false), null);
});
