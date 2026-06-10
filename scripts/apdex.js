#!/usr/bin/env node
// APDEX: Application Performance Index.
// satisfied  = duração <= T
// tolerating = T < duração <= 4T
// frustrated = duração > 4T
// score = (satisfied + tolerating/2) / total
//
//   node scripts/apdex.js --input reports/raw/load.json [--target 500]

import fs from 'node:fs';
import { parseK6Stream, parseArgs, valuesOf } from './lib/k6-parse.js';

const args = parseArgs(process.argv);
const inputPath = args.input || 'reports/raw/load.json';
const target = Number(args.target || process.env.SLO_LATENCY_P95_MS || 500);
const outPath = args.out || 'reports/apdex.json';

const ENDPOINT_TARGETS = {
  products: 300,
  checkout: 1200,
  cart: 800,
  auth: 500,
};

async function main() {
  const { points } = await parseK6Stream(inputPath);
  const overall = computeApdex(valuesOf(points, 'http_req_duration'), target);
  const byEndpoint = {};
  const endpoints = new Set(
    (points.http_req_duration || []).map((p) => p.tags.endpoint).filter(Boolean),
  );
  for (const ep of endpoints) {
    const t = ENDPOINT_TARGETS[ep] || target;
    byEndpoint[ep] = {
      target_ms: t,
      ...computeApdex(valuesOf(points, 'http_req_duration', { endpoint: ep }), t),
    };
  }

  const report = {
    generated_at: new Date().toISOString(),
    input: inputPath,
    target_ms: target,
    overall,
    by_endpoint: byEndpoint,
  };

  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

  console.log(`APDEX (T=${target}ms): ${overall.score.toFixed(3)}  ${rating(overall.score)}`);
  console.log(`  satisfied=${overall.satisfied}  tolerating=${overall.tolerating}  frustrated=${overall.frustrated}`);
  for (const [ep, a] of Object.entries(byEndpoint)) {
    console.log(`  ${ep.padEnd(12)} T=${a.target_ms}ms  apdex=${a.score.toFixed(3)}  ${rating(a.score)}`);
  }
}

function computeApdex(values, t) {
  let s = 0, tol = 0, f = 0;
  for (const v of values) {
    if (v <= t) s++;
    else if (v <= 4 * t) tol++;
    else f++;
  }
  const n = s + tol + f;
  return {
    samples: n,
    satisfied: s,
    tolerating: tol,
    frustrated: f,
    score: n === 0 ? 0 : (s + tol / 2) / n,
  };
}

function rating(score) {
  if (score >= 0.94) return 'Excelente';
  if (score >= 0.85) return 'Bom';
  if (score >= 0.7) return 'Razoável';
  if (score >= 0.5) return 'Ruim';
  return 'Inaceitável';
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
