'use strict';
// Regression tests for the growth-entry plausibility checks (growthDataChecks in index.html).
// These checks flag numbers that look like typing errors; they are not centile calculations.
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
const context = { GA_WK: 26, GA_DY: 3, entries: [], computeDOL: () => ({ dolInt: 21 }) };
vm.createContext(context);
vm.runInContext(['fmt', 'growthDataChecks'].map(extractFunction).join('\n'), context);
const check = list => context.growthDataChecks(list);
const birth = (wt, len, hc) => ({ _id: 'birth', dol: 0, wt, len, hc, isBirth: true });

test('plausible ELBW series raises no flags', () => {
  const r = check([birth(850, 33, 23.5), { _id: 'a', dol: 7, wt: 840 }, { _id: 'b', dol: 14, wt: 960, len: 34.2, hc: 24.3 }, { _id: 'c', dol: 21, wt: 1110 }]);
  assert.equal(r.items.length, 0, JSON.stringify(r.items));
});

test('extra-digit weight typo is flagged as implausibly fast gain', () => {
  const r = check([birth(850), { _id: 'a', dol: 7, wt: 840 }, { _id: 'b', dol: 14, wt: 1960 }]);
  assert.ok(r.byId.b && /implausibly fast/.test(r.byId.b[0]));
});

test('more than 20% below birth weight in first 14 days is flagged', () => {
  const r = check([birth(850), { _id: 'a', dol: 5, wt: 640 }]);
  assert.ok(r.byId.a && r.byId.a.some(m => /below birth weight/.test(m)));
});

test('swapped length and head circumference are flagged', () => {
  const r = check([birth(850, 23.5, 33)]);
  assert.ok(r.byId.birth && /swapped/.test(r.byId.birth[0]));
});

test('falling head circumference and rapid head growth are flagged', () => {
  const fall = check([birth(850, 33, 24), { _id: 'a', dol: 7, wt: 900, hc: 23 }]);
  assert.ok(fall.byId.a && /fell/.test(fall.byId.a[0]));
  const rise = check([birth(850, 33, 24), { _id: 'a', dol: 7, wt: 900, hc: 26.5 }]);
  assert.ok(rise.byId.a && /clinical review/.test(rise.byId.a[0]));
});

test('birth weight implausible for gestation and future day are flagged', () => {
  const r = check([birth(3200), { _id: 'f', dol: 30, wt: 3300 }]);
  assert.ok(r.byId.birth && /physiological range/.test(r.byId.birth[0]));
  assert.ok(r.byId.f && r.byId.f.some(m => /after today/.test(m)));
});
