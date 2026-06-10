#!/usr/bin/env node
// Gera thresholds k6 automaticamente a partir de um baseline.
// Estratégia:
//   - threshold p95 = baseline_p95 * (1 + slack)        (ex. 1.15)
//   - threshold p99 = baseline_p99 * (1 + slack * 1.2)
//   - taxa de falha = max(baseline_rate + 0.005, 0.01)
// Assim os thresholds se adaptam à medida que o serviço fica mais rápido,
// em vez de ficar estagnado ou conservador demais.

import fs from 'node:fs';
import { parseArgs } from './lib/k6-parse.js';

const args = parseArgs(process.argv);
const baselinePath = args.baseline || 'baselines/dev-baseline.json';
const outPath = args.out || 'config/auto-thresholds.json';
const slack = Number(args.slack || 0.15);

const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const thresholds = {};

for (const [key, sample] of Object.entries(baseline.samples || {})) {
  if (!sample.summary || !sample.summary.p95) continue;
  if (key.startsWith('http_req_duration')) {
    thresholds[key] = [
      `p(95)<${Math.round(sample.summary.p95 * (1 + slack))}`,
      `p(99)<${Math.round(sample.summary.p99 * (1 + slack * 1.2))}`,
    ];
  } else if (key.startsWith('http_req_failed')) {
    const failRate = sample.summary.mean || 0;
    thresholds[key] = [`rate<${Math.max(failRate + 0.005, 0.01).toFixed(4)}`];
  } else if (key.startsWith('iteration_duration')) {
    thresholds[key] = [`p(95)<${Math.round(sample.summary.p95 * (1 + slack))}`];
  }
}

fs.mkdirSync(outPath.split('/').slice(0, -1).join('/'), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ generated_at: new Date().toISOString(), slack, thresholds }, null, 2));
console.log(`Auto-thresholds escritos → ${outPath}`);
console.log(`  ${Object.keys(thresholds).length} séries de threshold derivadas do baseline (slack=${slack * 100}%)`);
