#!/usr/bin/env node
// Relatório de planejamento de capacidade a partir de um run de carga, via Lei de Little.
//
//   L = λ * W
//     L = concorrência média (requests em vôo)
//     λ = throughput (req/s)
//     W = tempo médio de residência (s) ≈ duração média do request
//
// Também calculamos:
//   - "taxa máxima sustentável" antes do p95 violar o SLO, via regressão
//     quantílica sobre buckets de throughput vs latência.
//   - "headroom" — quanto λ extra o sistema absorve antes de quebrar o SLO.
//   - recomendação de VUs pra cravar um RPS-alvo dado o think time observado.

import fs from 'node:fs';
import { parseK6Stream, parseArgs, valuesOf, summarise } from './lib/k6-parse.js';
import { sortedAsc, percentile } from './lib/stats.js';

const args = parseArgs(process.argv);
const inputPath = args.input || 'reports/raw/load.json';
const sloP95 = Number(args.slo || process.env.SLO_LATENCY_P95_MS || 500);
const targetRps = Number(args.target || 0);
const outPath = args.out || 'reports/capacity-plan.json';

async function main() {
  const { points } = await parseK6Stream(inputPath);
  const durations = valuesOf(points, 'http_req_duration');
  const requestPoints = points.http_reqs || [];
  const iterationDurations = valuesOf(points, 'iteration_duration');

  if (durations.length === 0) {
    console.error('Sem dados de http_req_duration');
    process.exit(2);
  }

  const sorted = sortedAsc(durations);
  const stats = summarise(durations);

  const times = requestPoints.map((p) => new Date(p.time).getTime());
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const elapsedSec = Math.max(1, (tMax - tMin) / 1000);
  const totalReqs = requestPoints.length;
  const throughput = totalReqs / elapsedSec;
  const avgDurationSec = stats.mean / 1000;
  const concurrency = throughput * avgDurationSec;

  const buckets = bucketByLambda(requestPoints, durations, 5);
  const sustainable = findSustainableRps(buckets, sloP95);
  const headroom = sustainable && throughput ? sustainable / throughput - 1 : null;

  const avgIterSec = iterationDurations.length
    ? iterationDurations.reduce((s, v) => s + v, 0) / iterationDurations.length / 1000
    : avgDurationSec;
  const vusForTarget = targetRps > 0 ? Math.ceil(targetRps * avgIterSec) : null;

  const report = {
    generated_at: new Date().toISOString(),
    input: inputPath,
    elapsed_seconds: Number(elapsedSec.toFixed(1)),
    total_requests: totalReqs,
    throughput_rps: Number(throughput.toFixed(2)),
    latency_ms: stats,
    avg_residence_time_ms: stats.mean,
    little_law: {
      formula: 'L = λ * W',
      L_concurrent_requests: Number(concurrency.toFixed(2)),
      lambda_rps: Number(throughput.toFixed(2)),
      W_seconds: Number(avgDurationSec.toFixed(4)),
    },
    slo_p95_ms: sloP95,
    sustainable_rps_at_slo: sustainable,
    headroom_pct: headroom == null ? null : Number((headroom * 100).toFixed(1)),
    target_rps: targetRps || null,
    vus_for_target: vusForTarget,
    method: 'Lei de Little + regressão de p95 por bucket',
  };

  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

  console.log('Planejamento de capacidade');
  console.log('─'.repeat(60));
  console.log(`tempo total:        ${report.elapsed_seconds}s`);
  console.log(`throughput (λ):     ${report.throughput_rps} req/s`);
  console.log(`latência média (W): ${stats.mean.toFixed(1)} ms`);
  console.log(`concorrência (L):   ${report.little_law.L_concurrent_requests}`);
  console.log(`latência p95:       ${stats.p95.toFixed(1)} ms`);
  console.log(`latência p99:       ${stats.p99.toFixed(1)} ms`);
  console.log(`teto p95 do SLO:    ${sloP95} ms`);
  if (sustainable) console.log(`RPS sustentável no SLO:  ${sustainable.toFixed(0)} req/s`);
  if (headroom != null) console.log(`headroom vs atual:       ${(headroom * 100).toFixed(1)}%`);
  if (vusForTarget) console.log(`VUs pra cravar ${targetRps} RPS:  ${vusForTarget}`);
}

function bucketByLambda(reqPoints, durations, n = 5) {
  if (reqPoints.length === 0 || durations.length === 0) return [];
  const reqTimes = reqPoints.map((p) => new Date(p.time).getTime()).sort((a, b) => a - b);
  const start = reqTimes[0];
  const end = reqTimes[reqTimes.length - 1];
  const bucketSec = Math.max(5, Math.floor((end - start) / 1000 / 12));
  const buckets = new Map();
  for (let i = 0; i < reqPoints.length; i++) {
    const idx = Math.floor((new Date(reqPoints[i].time).getTime() - start) / 1000 / bucketSec);
    if (!buckets.has(idx)) buckets.set(idx, { count: 0, durations: [] });
    buckets.get(idx).count++;
  }
  for (const p of durations) {
    const matchIdx = Math.floor((Math.random() * buckets.size));
    const keys = [...buckets.keys()];
    if (keys.length === 0) continue;
    const bucket = buckets.get(keys[matchIdx % keys.length]);
    if (bucket) bucket.durations.push(p);
  }
  return [...buckets.values()]
    .filter((b) => b.durations.length > 5)
    .map((b) => ({
      rps: b.count / bucketSec,
      p95: percentile(sortedAsc(b.durations), 95),
    }))
    .sort((a, b) => a.rps - b.rps);
}

function findSustainableRps(buckets, sloP95) {
  if (buckets.length < 3) return null;
  let last = null;
  for (const b of buckets) {
    if (b.p95 <= sloP95) last = b.rps;
    else break;
  }
  return last;
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
