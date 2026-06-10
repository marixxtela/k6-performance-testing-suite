import test from 'node:test';
import assert from 'node:assert/strict';
import { welchTTest, cohensD, mean, stddev, percentile, sortedAsc, cusum, ewma } from '../lib/stats.js';

test('mean and stddev on known values', () => {
  const x = [2, 4, 4, 4, 5, 5, 7, 9];
  assert.equal(mean(x), 5);
  assert.ok(Math.abs(stddev(x) - 2.138) < 0.01);
});

test('percentile interpolation', () => {
  const x = sortedAsc([10, 20, 30, 40, 50]);
  assert.equal(percentile(x, 0), 10);
  assert.equal(percentile(x, 100), 50);
  assert.equal(percentile(x, 50), 30);
});

test("Welch's t-test detects clear shift", () => {
  const a = Array.from({ length: 100 }, (_, i) => 100 + (i % 7));
  const b = Array.from({ length: 100 }, (_, i) => 130 + (i % 7));
  const r = welchTTest(a, b);
  assert.ok(r.p < 0.01, `expected p<0.01, got ${r.p}`);
  assert.ok(r.significant);
});

test("Welch's t-test ignores noise without shift", () => {
  const a = Array.from({ length: 100 }, () => 100 + (Math.random() - 0.5) * 4);
  const b = Array.from({ length: 100 }, () => 100 + (Math.random() - 0.5) * 4);
  const r = welchTTest(a, b);
  assert.ok(r.p > 0.05 || Math.abs(r.t) < 2, `random noise should not trigger`);
});

test("Cohen's d sizing", () => {
  const a = Array.from({ length: 50 }, (_, i) => 100 + (i % 5));
  const b = Array.from({ length: 50 }, (_, i) => 120 + (i % 5));
  const d = cohensD(a, b);
  assert.ok(Math.abs(d) > 0.8, `expected large effect, got ${d}`);
});

test('CUSUM detects step change', () => {
  const series = [
    ...Array(50).fill(100).map((v) => v + (Math.random() - 0.5) * 2),
    ...Array(20).fill(140).map((v) => v + (Math.random() - 0.5) * 2),
  ];
  const r = cusum(series, { k: 0.5, h: 4 });
  assert.ok(r.alarms.length > 0, 'should detect change');
});

test('EWMA smooths series', () => {
  const out = ewma([1, 10, 1, 10, 1, 10], 0.2);
  assert.equal(out.length, 6);
  assert.ok(out[5] < 10 && out[5] > 1);
});
