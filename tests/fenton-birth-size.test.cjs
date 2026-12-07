'use strict';
// Fenton 2025 size-for-gestational-age assignment table (V2), CC BY-NC-ND 4.0.
// PDF_TABLE was extracted from the authors' PDF and checked visually; every cell in the
// app must match it exactly. Boundaries: SGA < 10th, LGA > 90th (equal values are AGA).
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
vm.runInContext(extractFunction('fentonBirthSize'), context);
const PDF_TABLE = {"girl": {"22": [359, 392, 558, 603], "23": [423, 464, 662, 713], "24": [492, 542, 774, 832], "25": [570, 631, 902, 968], "26": [658, 729, 1044, 1120], "27": [753, 834, 1197, 1285], "28": [854, 944, 1359, 1463], "29": [964, 1062, 1536, 1660], "30": [1086, 1194, 1735, 1882], "31": [1220, 1340, 1958, 2130], "32": [1366, 1501, 2199, 2394], "33": [1524, 1673, 2447, 2663], "34": [1691, 1856, 2699, 2932], "35": [1863, 2042, 2954, 3203], "36": [2034, 2229, 3204, 3468], "37": [2213, 2419, 3436, 3707], "38": [2410, 2620, 3645, 3916], "39": [2590, 2801, 3828, 4098], "40": [2736, 2953, 4002, 4276], "41": [2828, 3051, 4128, 4410], "42": [2859, 3087, 4184, 4470]}, "boy": {"22": [367, 411, 599, 643], "23": [436, 488, 704, 754], "24": [511, 571, 820, 876], "25": [594, 665, 953, 1018], "26": [684, 767, 1102, 1177], "27": [785, 877, 1263, 1352], "28": [899, 996, 1436, 1544], "29": [1025, 1125, 1623, 1757], "30": [1159, 1263, 1826, 1990], "31": [1300, 1413, 2046, 2237], "32": [1450, 1577, 2282, 2496], "33": [1616, 1757, 2535, 2766], "34": [1792, 1949, 2796, 3044], "35": [1970, 2143, 3056, 3317], "36": [2141, 2330, 3306, 3579], "37": [2317, 2523, 3558, 3838], "38": [2494, 2714, 3791, 4075], "39": [2655, 2888, 4000, 4288], "40": [2801, 3040, 4178, 4471], "41": [2927, 3171, 4324, 4620], "42": [2973, 3215, 4352, 4643]}};

test('every cut-off matches the Fenton 2025 V2 PDF (22-42 weeks, both sexes)', () => {
  for (const sex of ['girl', 'boy']) {
    for (let w = 22; w <= 42; w++) {
      const [p3, p10, p90, p97] = PDF_TABLE[sex][w];
      const r = context.fentonBirthSize(sex, w, 1000);
      assert.deepEqual(JSON.parse(JSON.stringify(r.cutoffs)), { p3, p10, p90, p97 }, `${sex} ${w}`);
    }
  }
});

test('classification boundaries use completed weeks and strict inequalities', () => {
  // Girl 26 weeks: 658 / 729 / 1044 / 1120
  assert.equal(context.fentonBirthSize('girl', 26.43, 657).band, 'below 3rd centile');
  assert.equal(context.fentonBirthSize('girl', 26.43, 658).band, '3rd–10th centile');
  assert.equal(context.fentonBirthSize('girl', 26.43, 728).cls, 'SGA');
  assert.equal(context.fentonBirthSize('girl', 26.43, 729).cls, 'AGA');
  assert.equal(context.fentonBirthSize('girl', 26.43, 1044).cls, 'AGA');
  assert.equal(context.fentonBirthSize('girl', 26.43, 1045).cls, 'LGA');
  assert.equal(context.fentonBirthSize('girl', 26.43, 1121).band, 'above 97th centile');
  // Boy 39 weeks: 2655 / 2888 / 4000 / 4288
  assert.equal(context.fentonBirthSize('boy', 39.9, 2887).cls, 'SGA');
  assert.equal(context.fentonBirthSize('boy', 39.9, 3400).cls, 'AGA');
});

test('outside 22-42 weeks is unavailable, not clamped', () => {
  assert.equal(context.fentonBirthSize('boy', 21.9, 500).unavailable, true);
  assert.equal(context.fentonBirthSize('boy', 43, 3500).unavailable, true);
  assert.equal(context.fentonBirthSize('unknown', 30, 1500), null);
});

test('values far outside the 3rd-97th band are marked as likely entry errors', () => {
  assert.equal(context.fentonBirthSize('girl', 26, 3200).implausible, true);   // typed 3200 for 820?
  assert.equal(context.fentonBirthSize('girl', 26, 380).implausible, true);
  assert.equal(context.fentonBirthSize('girl', 26, 700).implausible, false);
});
