#!/usr/bin/env node
// Compara um run k6 novo contra um baseline armazenado usando testes estatísticos.
// Trava a build de CI em (a) significância estatística (t de Welch) E
// (b) significância prática (tamanho de efeito + delta relativo).
//
// Uso:
//   node scripts/compare-runs.js --current reports/raw/load.json \
//                                --baseline baselines/dev-baseline.json \
//                                [--relative 0.15] [--alpha 0.05] [--effect 0.5]

import fs from 'node:fs';
import { parseK6Stream, valuesOf, summarise, parseArgs } from './lib/k6-parse.js';
import { welchTTest, cohensD, sortedAsc, percentile } from './lib/stats.js';

const args = parseArgs(process.argv);
const currentPath = args.current || 'reports/raw/load.json';
const baselinePath = args.baseline || 'baselines/dev-baseline.json';
const relativeMax = Number(args.relative ?? process.env.REGRESSION_THRESHOLD ?? 0.15);
const alpha = Number(args.alpha ?? process.env.STATISTICAL_SIGNIFICANCE ?? 0.05);
const effectMin = Number(args.effect ?? 0.5);
const outPath = args.out || 'reports/comparison.json';

const METRICS_OF_INTEREST = [
  { metric: 'http_req_duration', tags: {}, mode: 'lower-is-better' },
  { metric: 'http_req_duration', tags: { endpoint: 'products' }, mode: 'lower-is-better' },
  { metric: 'http_req_duration', tags: { endpoint: 'checkout' }, mode: 'lower-is-better' },
  { metric: 'http_req_failed', tags: {}, mode: 'lower-is-better' },
  { metric: 'http_reqs', tags: {}, mode: 'higher-is-better' },
  { metric: 'iteration_duration', tags: {}, mode: 'lower-is-better' },
];

function loadBaseline(path) {
  if (!fs.existsSync(path)) {
    console.error(`Nenhum baseline em ${path} — rode baseline:update primeiro.`);
    process.exit(2);
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function fmtTag(tags) {
  const t = Object.entries(tags).map(([k, v]) => `${k}=${v}`).join(',');
  return t ? `{${t}}` : '';
}

function compareSeries(currentValues, baselineSamples, mode) {
  const stats = summarise(currentValues);
  const t = welchTTest(currentValues, baselineSamples.values);
  const d = cohensD(currentValues, baselineSamples.values);
  const baseSorted = sortedAsc(baselineSamples.values);
  const basep95 = percentile(baseSorted, 95);
  const currentp95 = stats.p95 || 0;
  const relDelta = basep95 === 0 ? 0 : (currentp95 - basep95) / basep95;

  const worse = mode === 'lower-is-better' ? relDelta > 0 : relDelta < 0;
  const failsStatistical = t.p < alpha;
  const failsPractical = Math.abs(d) >= effectMin && Math.abs(relDelta) >= relativeMax;

  return {
    current: stats,
    baseline_p95: basep95,
    relative_delta: relDelta,
    welch: t,
    cohens_d: d,
    verdict:
      worse && failsStatistical && failsPractical
        ? 'regression'
        : !worse && failsStatistical && failsPractical
        ? 'improvement'
        : 'no-change',
  };
}

async function main() {
  const { points } = await parseK6Stream(currentPath);
  const baseline = loadBaseline(baselinePath);

  const results = [];
  for (const target of METRICS_OF_INTEREST) {
    const key = target.metric + fmtTag(target.tags);
    const currentValues = valuesOf(points, target.metric, target.tags);
    const baseSamples = baseline.samples?.[key];
    if (!baseSamples || baseSamples.values.length < 10) {
      results.push({ key, skipped: true, reason: 'amostras de baseline insuficientes' });
      continue;
    }
    if (currentValues.length < 10) {
      results.push({ key, skipped: true, reason: 'amostras do run atual insuficientes' });
      continue;
    }
    const cmp = compareSeries(currentValues, baseSamples, target.mode);
    results.push({ key, ...cmp });
  }

  const regressions = results.filter((r) => r.verdict === 'regression');
  const improvements = results.filter((r) => r.verdict === 'improvement');
  const report = {
    generated_at: new Date().toISOString(),
    current_run: currentPath,
    baseline_run: baselinePath,
    alpha,
    relative_max: relativeMax,
    effect_min: effectMin,
    results,
    regressions,
    improvements,
  };

  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

  printConsoleReport(report);

  if (regressions.length > 0) process.exit(1);
}

function printConsoleReport(report) {
  const W = (s, n) => String(s).padEnd(n);
  console.log('\nComparação do run vs baseline');
  console.log('─'.repeat(120));
  console.log(
    W('métrica', 50) +
      W('p95 atual', 14) +
      W('p95 base', 14) +
      W('Δ%', 10) +
      W('p-valor', 12) +
      W("Cohen's d", 12) +
      'veredicto',
  );
  console.log('─'.repeat(120));
  for (const r of report.results) {
    if (r.skipped) {
      console.log(W(r.key, 50) + 'pulada — ' + r.reason);
      continue;
    }
    const flag =
      r.verdict === 'regression' ? '[REGRESSÃO]' : r.verdict === 'improvement' ? '[MELHOROU]' : '[ok]';
    console.log(
      W(r.key, 50) +
        W(fmt(r.current.p95), 14) +
        W(fmt(r.baseline_p95), 14) +
        W((r.relative_delta * 100).toFixed(1) + '%', 10) +
        W(r.welch.p.toExponential(2), 12) +
        W(r.cohens_d.toFixed(2), 12) +
        flag,
    );
  }
  console.log('─'.repeat(120));
  console.log(
    `${report.regressions.length} regressão(ões), ${report.improvements.length} melhoria(s)`,
  );
}

function fmt(v) {
  return v == null ? '—' : v < 10 ? v.toFixed(2) : Math.round(v).toString();
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
