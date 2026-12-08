'use strict';

// Targeted regression tests for corrected clinical calculation logic.
// These tests verify software behaviour, not independent clinical sign-off.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.TZ = 'Asia/Kuala_Lumpur';
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function extractFunction(name) {
  const match = new RegExp('function\\s+' + name + '\\s*\\(').exec(html);
  assert.ok(match, 'Missing application function: ' + name);
  const open = html.indexOf('{', match.index);
  let depth = 0;
  for (let i = open; i < html.length; i++) {
    if (html[i] === '{') depth++;
    if (html[i] === '}' && --depth === 0) return html.slice(match.index, i + 1);
  }
  throw new Error('Unclosed function: ' + name);
}

let preterm = true;
class FixedDate extends Date {
  constructor(...args) {
    if (args.length) super(...args);
    else super('2026-11-10T07:59:00+08:00');
  }
}
const elements = {
  bDobDt: { value: '2026-11-09' },
  bWt: { value: '3200' },
  bLen: { value: '' },
  bOfc: { value: '' },
  day: { value: '1' },
  vol: { value: '0' },
  sgaBanner: { innerHTML: '' },
};
const context = {
  Date: FixedDate,
  Math,
  Number,
  document: { getElementById: id => elements[id] || (elements[id] = { value: '', innerHTML: '' }) },
  isPreterm: () => preterm,
  GA_WK: 38,
  GA_DY: 0,
  GSEX: 'boy',
  pctNumeric: () => { throw new Error('Term SGA/LGA must not use the embedded preterm Growth dataset'); },
  getRefWeight: () => 1000,
  totalFluidTarget: () => ({ lo: 60, hi: 60 }),
  fmt: value => String(Math.round(value)),
};
vm.createContext(context);
vm.runInContext([
  extractFunction('getDOB'),
  extractFunction('computeDOL'),
  extractFunction('totalFluidTarget'),
  extractFunction('suggestedIvFluidMlKgDay'),
  extractFunction('enteralVolumeFraction'),
  extractFunction('proteinEnergyRatioStatus'),
  extractFunction('vitaminDIntakeStatus'),
  extractFunction('enteralMineralTargets'),
  extractFunction('enteralAdvance'),
  extractFunction('ironPlan'),
  extractFunction('ironTargetRange'),
  extractFunction('growthTarget'),
  extractFunction('pmaParts'),
  extractFunction('suggestedMode'),
  extractFunction('fentonBirthSize'),
  extractFunction('renderSgaBanner'),
].join('\n'), context);

test('date-only DOB is parsed at local midnight in Malaysia', () => {
  const dob = context.getDOB();
  assert.equal(dob.getFullYear(), 2026);
  assert.equal(dob.getMonth(), 10);
  assert.equal(dob.getDate(), 9);
  assert.equal(dob.getHours(), 0);
});

test('DOL follows local calendar date, not UTC 08:00 boundary', () => {
  const result = context.computeDOL();
  assert.equal(result.dolInt, 1);
  assert.ok(result.dolFloat > 1.3 && result.dolFloat < 1.34);
});

test('birth TIME is used: Day 1 is the first 24 h after the entered birth time', () => {
  const saved = elements.bDobDt.value;
  // Fixed clock is ~07:40 on 10 Nov 2026 (see DOL test above).
  elements.bDobDt.value = '2026-11-09T08:00';            // ~23.7 h old
  const a = context.computeDOL();
  assert.equal(a.dob.getHours(), 8, 'birth time must not be discarded');
  assert.equal(a.dolInt, 0);
  assert.equal(a.dayOfLife, 1);
  elements.bDobDt.value = '2026-11-09T07:00';            // ~24.7 h old
  const b = context.computeDOL();
  assert.equal(b.dolInt, 1);
  assert.equal(b.dayOfLife, 2);
  elements.bDobDt.value = '2026-11-10T07:00';            // ~0.7 h old — not "7 hours" of clock time
  const c = context.computeDOL();
  assert.equal(c.dayOfLife, 1);
  assert.ok(c.hours < 1.5, `hours since birth ${c.hours}`);
  elements.bDobDt.value = saved;
});

test('PMA days roll over to the next week instead of showing 7d', () => {
  assert.equal(context.pmaParts(29 + 6.6 / 7).text, '30w 0d');
  assert.equal(context.pmaParts(29 + 3 / 7).text, '29w 3d');
});

test('preterm fluid keeps Malaysian Paediatric Protocols start values as the unit value, within an ESPGHAN 2018 range', () => {
  preterm = true;
  const expected = [60, 80, 100, 120, 140];
  const upperLt1000 = [100, 120, 140, 160, 180], upperGt1500 = [80, 100, 120, 140, 160];
  expected.forEach((value, index) => {
    const target = context.totalFluidTarget(800, index + 1);
    assert.deepEqual({ lo: target.lo, hi: target.hi, unit: target.unit }, { lo: value, hi: upperLt1000[index], unit: value });
    const largerPreterm = context.totalFluidTarget(1800, index + 1);
    assert.deepEqual({ lo: largerPreterm.lo, hi: largerPreterm.hi, unit: largerPreterm.unit }, { lo: value, hi: upperGt1500[index], unit: value });
  });
});

test('term fluid unit values remain 60, 90, 120, 150, 150 mL/kg/day', () => {
  preterm = false;
  [60, 90, 120, 150, 150].forEach((value, index) => {
    const target = context.totalFluidTarget(3200, index + 1);
    assert.equal(target.unit, value);
    assert.ok(target.lo <= value && value <= target.hi);
  });
});

test('automatic IV suggestion subtracts KVO as well as feeds and lipid', () => {
  assert.equal(context.suggestedIvFluidMlKgDay(100, 40, 10, 12), 38);
  assert.equal(context.suggestedIvFluidMlKgDay(50, 40, 10, 12), 0);
});

test('enteral protein-energy ratio is only interpreted within energy and protein targets', () => {
  const inRange = context.proteinEnergyRatioStatus(3.2, 120, 3.8, 115, 140, 3.5, 4.0, true);
  assert.equal(inRange.applicable, true);
  assert.equal(inRange.status, 'WITHIN RANGE');
  const lowPER = context.proteinEnergyRatioStatus(2.6, 120, 3.8, 115, 140, 3.5, 4.0, true);
  assert.equal(lowPER.flag, 'warn');
  const energyLow = context.proteinEnergyRatioStatus(2.6, 100, 3.8, 115, 140, 3.5, 4.0, true);
  assert.equal(energyLow.applicable, false);
  assert.equal(energyLow.status, 'NOT INTERPRETED');
  const onPN = context.proteinEnergyRatioStatus(3.2, 120, 3.8, 115, 140, 3.5, 4.0, false);
  assert.equal(onPN.applicable, false);
});

test('preterm vitamin D uses IU/kg/day target and an absolute 1,000 IU/day upper limit', () => {
  assert.equal(context.vitaminDIntakeStatus(500, 1000, true).status, 'green');
  assert.equal(context.vitaminDIntakeStatus(800, 1000, true).status, 'yellow');
  assert.equal(context.vitaminDIntakeStatus(1001, 1000, true).status, 'red');
  assert.equal(context.vitaminDIntakeStatus(300, 1000, true).status, 'red');
  assert.equal(context.vitaminDIntakeStatus(500, 0, true), null);
});

test('term vitamin D status uses the fixed 400 IU/day MOH reference', () => {
  assert.equal(context.vitaminDIntakeStatus(400, 3200, false).status, 'green');
  assert.equal(context.vitaminDIntakeStatus(438, 3200, false).status, 'green', 'Appeton Baby Drops 1 mL = 438 IU/day is a routine dose');
  assert.equal(context.vitaminDIntakeStatus(500, 3200, false).status, 'green');
  assert.equal(context.vitaminDIntakeStatus(501, 3200, false).status, 'yellow');
  assert.equal(context.vitaminDIntakeStatus(600, 3200, false).status, 'yellow');
  assert.equal(context.vitaminDIntakeStatus(1100, 3200, false).status, 'red');
});

test('term-born birth size is classified with the Fenton 2025 assignment table (covers 22-42 weeks)', () => {
  context.GSEX = 'boy';
  context.GA_WK = 38;
  context.GA_DY = 0;
  context.renderSgaBanner();
  assert.match(elements.sgaBanner.innerHTML, /Appropriate for gestational age \(AGA\)/);
  assert.match(elements.sgaBanner.innerHTML, /38 completed weeks/);
  assert.match(elements.sgaBanner.innerHTML, /3rd 2494 · 10th 2714 · 90th 3791 · 97th 4075/);
  assert.match(elements.sgaBanner.innerHTML, /CC BY-NC-ND 4\.0/);
});

test('preterm enteral mineral targets match ESPGHAN 2022 ranges', () => {
  preterm = true;
  const targets = context.enteralMineralTargets();
  assert.deepEqual(JSON.parse(JSON.stringify(targets.ca)), { lo: 3, hi: 5 });
  assert.deepEqual(JSON.parse(JSON.stringify(targets.p)), { lo: 2.2, hi: 3.7 });
  assert.deepEqual(JSON.parse(JSON.stringify(targets.caP)), { lo: 0, hi: 1.4 });
});

test('enteral advancement prompts stay within the Malaysian protocol range', () => {
  assert.equal(context.enteralAdvance(850).start, '15–20 mL/kg/day initial feed');
  assert.equal(context.enteralAdvance(1500).start, '<25 mL/kg/day initial trophic feed');
  preterm = false;
  assert.equal(context.enteralAdvance(3200).start, 'Individualise');
});

test('term infants are not assigned the preterm iron supplementation schedule', () => {
  preterm = false;
  assert.equal(context.ironTargetRange(3200), null);
  assert.equal(context.ironPlan(3200).dose, 'Individualise');
  preterm = true;
  assert.deepEqual(JSON.parse(JSON.stringify(context.ironTargetRange(1800))), [2, 3]);
  assert.equal(context.ironPlan(1800).start, '2 wks');
  assert.equal(context.ironTargetRange(2200), null);
  assert.equal(context.ironPlan(2200).dose, 'Individualise');
});

test('birth size is not classified below 22 completed weeks', () => {
  context.GSEX = 'boy';
  context.GA_WK = 21;
  context.GA_DY = 6;
  context.renderSgaBanner();
  assert.match(elements.sgaBanner.innerHTML, /Birth size not classified/);
});

test('weight-gain target follows the Library PMA table (Fenton & Kim 2013; Landau-Crangle 2018)', () => {
  assert.equal(context.growthTarget(26).range, '19–21 g/kg/d');
  assert.equal(context.growthTarget(32.9).range, '19–21 g/kg/d');
  assert.equal(context.growthTarget(33).range, '13–19 g/kg/d');
  assert.equal(context.growthTarget(37.9).range, '13–19 g/kg/d');
  assert.equal(context.growthTarget(38).range, '8–11 g/kg/d');
});

test('PN route suggestion uses gestational age and 72-hour feeding progress, not birth-weight cut-offs', () => {
  context.GA_WK = 30; context.GA_DY = 0;
  elements.day.value = '1'; elements.vol.value = '0';
  assert.equal(context.suggestedMode().mode, 'tpn');
  context.GA_WK = 32; context.GA_DY = 0;
  elements.day.value = '3'; elements.vol.value = '40';
  assert.equal(context.suggestedMode().mode, 'tpn');
  elements.vol.value = '110';
  assert.equal(context.suggestedMode().mode, 'enteral');
});

test('phase-estimated target blend includes PN lipid volume but excludes non-nutrient KVO', () => {
  assert.equal(context.enteralVolumeFraction(60, 30, 10), 0.6);
  assert.equal(context.enteralVolumeFraction(0, 30, 10), 0);
  assert.equal(context.enteralVolumeFraction(0, 0, 0), 0);
});
