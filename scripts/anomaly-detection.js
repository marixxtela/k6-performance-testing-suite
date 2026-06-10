#!/usr/bin/env node
// Detecta anomalias de performance dentro de um único run k6 usando CUSUM + EWMA.
// Quebra o run em buckets de 30s e marca buckets onde a latência p95
// se distancia significativamente da própria baseline do run.
//
//   node scripts/anomaly-detection.js --input reports/raw/load.json [--bucket 30] [--metric http_req_duration]

import fs from 'node:fs';
import { parseK6Stream, parseArgs } from './lib/k6-parse.js';
import { cusum, ewma, sortedAsc, percentile } from './lib/stats.js';

const args = parseArgs(process.argv);
const inputPath = args.input || 'reports/raw/load.json';
const bucketSec = Number(args.bucket || 30);
const metric = args.metric || 'http_req_duration';
const outPath = args.out || 'reports/anomalies.json';

async function main() {
  const { points } = await parseK6Stream(inputPath);
  if (!points[metric]) {
    console.error(`Sem dados para a métrica ${metric} em ${inputPath}`);
    process.exit(2);
  }

  const start = Math.min(...points[metric].map((p) => new Date(p.time).getTime()));
  const buckets = new Map();
  for (const p of points[metric]) {
    const idx = Math.floor((new Date(p.time).getTime() - start) / 1000 / bucketSec);
    if (!buckets.has(idx)) buckets.set(idx, []);
    buckets.get(idx).push(p.value);
  }

  const series = [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([idx, values]) => ({
      bucket: idx,
      time_offset_sec: idx * bucketSec,
      count: values.length,
      p95: percentile(sortedAsc(values), 95),
      mean: values.reduce((s, v) => s + v, 0) / values.length,
    }));

  const p95Series = series.map((s) => s.p95);
  const smoothed = ewma(p95Series, 0.2);
  const detection = cusum(p95Series, { k: 0.5, h: 4.5 });

  const anomalies = detection.alarms.map((idx) => ({
    bucket: series[idx].bucket,
    time_offset_sec: series[idx].time_offset_sec,
    p95: series[idx].p95,
    baseline_mean: detection.mu,
    baseline_sigma: detection.sigma,
    z_score: (series[idx].p95 - detection.mu) / (detection.sigma || 1),
  }));

  const report = {
    generated_at: new Date().toISOString(),
    input: inputPath,
    metric,
    bucket_seconds: bucketSec,
    baseline_mean: detection.mu,
    baseline_sigma: detection.sigma,
    series,
    smoothed,
    cusum_upper: detection.upper,
    cusum_lower: detection.lower,
    anomalies,
  };

  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

  console.log(`Scan de anomalia em ${metric} (buckets de ${bucketSec}s, ${series.length} buckets)`);
  console.log(`média do baseline=${detection.mu.toFixed(1)}ms  sigma=${detection.sigma.toFixed(1)}ms`);
  if (anomalies.length === 0) {
    console.log('Nenhuma anomalia detectada.');
  } else {
    console.log(`${anomalies.length} bucket(s) anômalo(s):`);
    for (const a of anomalies) {
      console.log(
        `  t+${a.time_offset_sec}s  p95=${a.p95.toFixed(0)}ms  z=${a.z_score.toFixed(2)}`,
      );
    }
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
