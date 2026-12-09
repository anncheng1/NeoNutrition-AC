'use strict';
// Clinical pathways (ELBW / SGA-refeeding / term-LGA hypoglycaemia) — pure decision rules.
// Thresholds: BWH DPNM refeeding quick reference (mg/dL converted to mmol/L: PO4 ×0.3229,
// Mg ×0.4114); QLD phosphate monograph; operational glucose threshold 2.6 mmol/L,
// aim ≥3.3 mmol/L after 48 h; persistent = IV GIR >8 or recurrent lows after 48 h.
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
['refeedRiskTier', 'suggestPathways', 'gradeLab', 'labPlausible', 'refeedLabSchedule', 'glucoseTarget', 'gradeGlucose', 'hypoAssessment', 'girStepPlan']
  .forEach(n => vm.runInContext(extractFunction(n), context));
const c = context;

test('refeeding risk tiers: BWH (VLBW + IUGR/pre-eclampsia/SGA) plus ELBW as high', () => {
  assert.equal(c.refeedRiskTier(750, 'AGA', {}).tier, 'high');           // ELBW alone
  assert.equal(c.refeedRiskTier(1200, 'SGA', {}).tier, 'high');          // VLBW + SGA
  assert.equal(c.refeedRiskTier(1400, 'AGA', { pet: true }).tier, 'high'); // VLBW + pre-eclampsia
  assert.equal(c.refeedRiskTier(1400, 'AGA', { aredf: true }).tier, 'high');
  assert.equal(c.refeedRiskTier(1400, 'AGA', {}).tier, 'moderate');      // VLBW, no factors
  assert.equal(c.refeedRiskTier(1800, 'SGA', {}).tier, 'moderate');      // SGA ≥1500 g
  assert.equal(c.refeedRiskTier(2200, 'AGA', { iugr: true }).tier, 'moderate');
  assert.equal(c.refeedRiskTier(2200, 'AGA', { pet: true }).tier, 'low'); // pre-eclampsia alone, ≥1500 g
  assert.equal(c.refeedRiskTier(3200, 'AGA', {}).tier, 'low');
  assert.equal(c.refeedRiskTier(NaN, 'AGA', {}).tier, 'low');
});

test('pathway suggestions match the three clinical scenarios', () => {
  assert.deepEqual([...c.suggestPathways(26, 750, 'AGA', {}).list], ['elbw', 'refeed']);
  assert.deepEqual([...c.suggestPathways(31, 900, 'SGA', { iugr: true }).list], ['elbw', 'refeed']);
  assert.deepEqual([...c.suggestPathways(38, 4400, 'LGA', { idm: true }).list], ['hypo']);
  assert.deepEqual([...c.suggestPathways(39, 3300, 'AGA', { idm: true }).list], ['hypo']);
  assert.deepEqual([...c.suggestPathways(36, 2600, 'AGA', {}).list], ['hypo'], 'late preterm is an at-risk group');
  assert.deepEqual([...c.suggestPathways(38, 2300, 'SGA', {}).list], ['refeed', 'hypo'], 'term SGA: refeeding moderate + hypoglycaemia');
  assert.deepEqual([...c.suggestPathways(39, 3400, 'AGA', {}).list], [], 'well term AGA: no pathway');
  assert.deepEqual([...c.suggestPathways(33, 1800, 'AGA', {}).list], []);
  assert.deepEqual([...c.suggestPathways(39, 3400, 'AGA', { hypo: true }).list], ['hypo']);
});

test('serum grading uses the BWH bands converted to mmol/L', () => {
  assert.equal(c.gradeLab('po4', 1.3).s, 0);
  assert.equal(c.gradeLab('po4', 1.29).s, 1);   // 4 mg/dL = 1.29 mmol/L
  assert.equal(c.gradeLab('po4', 0.8).s, 1);
  assert.equal(c.gradeLab('po4', 0.79).s, 2);   // 2.5 mg/dL = 0.81
  assert.equal(c.gradeLab('po4', 0.49).s, 3);   // 1.5 mg/dL = 0.48
  assert.equal(c.gradeLab('k', 3.2).s, 0);
  assert.equal(c.gradeLab('k', 3.1).s, 1);
  assert.equal(c.gradeLab('k', 2.4).s, 2);
  assert.equal(c.gradeLab('mg', 0.61).s, 2);    // 1.5 mg/dL = 0.62
  assert.equal(c.gradeLab('mg', 0.62).s, 0);
  assert.equal(c.gradeLab('ca', 2.76).s, 1);
  assert.equal(c.gradeLab('ca', 2.75).s, 0);
  assert.equal(c.gradeLab('na', 140), null);
});

test('implausible serum values are rejected before they are logged', () => {
  assert.match(c.labPlausible('k', 45), /outside/);
  assert.match(c.labPlausible('po4', 4.5 * 10), /outside/);
  assert.equal(c.labPlausible('po4', 1.1), '');
  assert.equal(c.labPlausible('na', ''), '');
});

test('monitoring schedule follows the BWH flow chart', () => {
  assert.equal(c.refeedLabSchedule('high', [], 10).dueAgeH, 24);
  assert.equal(c.refeedLabSchedule('moderate', [], 10).dueAgeH, 48);
  assert.equal(c.refeedLabSchedule('low', [], 10).dueAgeH, null);
  const one = [{ ageH: 24, po4: 1.6, k: 4, mg: 0.8, ca: 2.3 }];
  assert.equal(c.refeedLabSchedule('high', one, 30).dueAgeH, 48);
  const falling = [{ ageH: 24, po4: 1.6 }, { ageH: 48, po4: 1.4 }];
  const f = c.refeedLabSchedule('high', falling, 50);
  assert.ok(f.falling); assert.equal(f.dueAgeH, 72);
  const abnormal = [{ ageH: 24, po4: 1.0 }];
  assert.equal(c.refeedLabSchedule('moderate', abnormal, 30).dueAgeH, 48);
});

test('glucose targets: treat below 2.6 mmol/L; aim at least 3.3 after 48 h', () => {
  assert.equal(c.glucoseTarget(10).lo, 2.6);
  assert.equal(c.glucoseTarget(48).lo, 3.3);
  assert.equal(c.gradeGlucose(1.4, 5).s, 3);
  assert.equal(c.gradeGlucose(2.5, 5).s, 2);
  assert.equal(c.gradeGlucose(2.6, 5).s, 0);
  assert.equal(c.gradeGlucose(3.0, 60).s, 1);
  assert.equal(c.gradeGlucose(3.3, 60).s, 0);
});

test('escalation ladder position', () => {
  const L = (...pairs) => pairs.map(([ageH, g, extra]) => Object.assign({ ageH, g }, extra || {}));
  assert.equal(c.hypoAssessment(L([2, 2.1]), 0).step, 2, 'first low within 48 h: gel + feed');
  assert.equal(c.hypoAssessment(L([50, 2.4]), 0).step, 1, 'gel not used after 48 h: feed');
  assert.equal(c.hypoAssessment(L([2, 2.1], [2.5, 2.0]), 0).step, 3, 'second consecutive low: IV');
  assert.equal(c.hypoAssessment(L([2, 1.3]), 0).step, 3, 'below 1.5: IV');
  assert.equal(c.hypoAssessment(L([2, 2.2, { sx: true }]), 0).step, 3, 'symptomatic: IV');
  assert.equal(c.hypoAssessment(L([3, 2.2]), 4.2).step, 4, 'low on IV: titrate');
  assert.equal(c.hypoAssessment(L([3, 2.2]), 8.5).step, 5, 'IV GIR >8: persistent');
  assert.equal(c.hypoAssessment(L([50, 3.0], [53, 2.9]), 0).step, 5, 'recurrent lows after 48 h: persistent');
  assert.equal(c.hypoAssessment(L([4, 3.0], [7, 3.1], [10, 3.4]), 5).step, 6, '3 at target on IV: wean');
  assert.equal(c.hypoAssessment(L([4, 3.0]), 0).step, 0);
  assert.equal(c.hypoAssessment([], 8.1).persistent, true);
});

test('GIR step calculator: GIR = % × 10 × mL/h ÷ (60 × kg)', () => {
  const p = c.girStepPlan(4.4, 11, 10, 6.2);
  assert.ok(Math.abs(p.current - 10 * 10 * 11 / (60 * 4.4)) < 1e-9);   // 4.17
  assert.ok(Math.abs(p.rateAtConc - 6.2 * 60 * 4.4 / 100) < 1e-9);     // 16.37 mL/h
  assert.ok(Math.abs(p.concAtRate - 6.2 * 60 * 4.4 / 110) < 1e-9);     // D14.9%
  assert.ok(Math.abs(p.mlKgDayAtConc - p.rateAtConc * 24 / 4.4) < 1e-9);
  assert.equal(c.girStepPlan(0, 5, 10, 6), null);
});
