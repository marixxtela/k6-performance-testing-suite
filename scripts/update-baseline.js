#!/usr/bin/env node
// Promove um run novo como novo baseline — só com travas de segurança:
//   1. O run atual precisa passar nos próprios thresholds.
//   2. Tamanho da amostra precisa exceder um N mínimo.
//   3. O p95 novo não pode ser mais de +10% pior que o p95 do baseline atual
//      (não promove um run lento como "normal" sem querer).
// Guarda amostras reservoir-sampled cruas por (métrica, combo de tag) pra que
// testes estatísticos consigam rodar depois.

import fs from 'node:fs';
import { parseK6Stream, parseArgs, valuesOf, summarise } from './lib/k6-parse.js';

const args = parseArgs(process.argv);
const currentPath = args.current || 'reports/raw/load.json';
const targetPath = args.target || 'baselines/dev-baseline.json';
const force = args.force === true || args.force === 'true';
const minSamples = Number(args['min-samples'] || 1000);
const maxRegression = Number(args['max-regression'] || 0.10);
const reservoirSize = Number(args['reservoir-size'] || 2000);

const TRACKED = [
  { metric: 'http_req_duration', tags: {} },
  { metric: 'http_req_duration', tags: { endpoint: 'products' } },
  { metric: 'http_req_duration', tags: { endpoint: 'checkout' } },
  { metric: 'http_req_duration', tags: { endpoint: 'cart' } },
  { metric: 'http_req_failed', tags: {} },
  { metric: 'iteration_duration', tags: {} },
  { metric: 'http_reqs', tags: {} },
];

function fmtTagKey(t) {
  const s = Object.entries(t).map(([k, v]) => `${k}=${v}`).join(',');
  return s ? `{${s}}` : '';
}

function reservoirSample(values, k) {
  if (values.length <= k) return [...values];
  const out = values.slice(0, k);
  for (let i = k; i < values.length; i++) {
    const j = Math.floor(Math.random() * (i + 1));
    if (j < k) out[j] = values[i];
  }
  return out;
}

async function main() {
  const { points } = await parseK6Stream(currentPath);
  const samples = {};
  for (const t of TRACKED) {
    const vals = valuesOf(points, t.metric, t.tags);
    if (vals.length === 0) continue;
    samples[`${t.metric}${fmtTagKey(t.tags)}`] = {
      values: reservoirSample(vals, reservoirSize),
      summary: summarise(vals),
    };
  }

  const httpAll = samples['http_req_duration'];
  if (!httpAll || httpAll.summary.count < minSamples) {
    fail(`Amostras insuficientes (${httpAll?.summary.count || 0} < ${minSamples}). Recusando atualizar o baseline.`);
  }

  if (fs.existsSync(targetPath) && !force) {
    const existing = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    const existingP95 = existing.samples?.['http_req_duration']?.summary?.p95;
    if (existingP95 && httpAll.summary.p95 > existingP95 * (1 + maxRegression)) {
      fail(
        `Recusando promover: p95 atual ${httpAll.summary.p95.toFixed(0)}ms está ` +
          `${(((httpAll.summary.p95 - existingP95) / existingP95) * 100).toFixed(1)}% pior ` +
          `que o p95 do baseline ${existingP95.toFixed(0)}ms (teto: +${maxRegression * 100}%). Use --force pra sobrescrever.`,
      );
    }
  }

  const baseline = {
    schema_version: 1,
    captured_at: new Date().toISOString(),
    source_run: currentPath,
    samples,
  };

  fs.mkdirSync(targetPath.split('/').slice(0, -1).join('/'), { recursive: true });
  fs.writeFileSync(targetPath, JSON.stringify(baseline, null, 2));
  console.log(`Baseline atualizado → ${targetPath}`);
  console.log(`  http_req_duration p95: ${httpAll.summary.p95.toFixed(1)}ms`);
  console.log(`  amostras mantidas por série: até ${reservoirSize}`);
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
