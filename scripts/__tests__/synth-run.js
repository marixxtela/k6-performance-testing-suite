#!/usr/bin/env node
// Generate a synthetic k6 JSON stream so we can smoke-test the analysis pipeline
// without actually running k6.

import fs from 'node:fs';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] || 'reports/raw/load.json';
mkdirSync('reports/raw', { recursive: true });

const startMs = Date.now() - 15 * 60 * 1000;
const totalSec = 900;

const lines = [];

function emitMetric(name, type, contains) {
  lines.push(JSON.stringify({ type: 'Metric', metric: name, data: { type, contains } }));
}
emitMetric('http_req_duration', 'trend', 'time');
emitMetric('http_req_failed', 'rate', 'default');
emitMetric('http_reqs', 'counter', 'default');
emitMetric('iteration_duration', 'trend', 'time');

function lognormal(mean, sigma) {
  const u1 = Math.random() || 1e-9;
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const mu = Math.log((mean * mean) / Math.sqrt(sigma * sigma + mean * mean));
  const s = Math.sqrt(Math.log(1 + (sigma * sigma) / (mean * mean)));
  return Math.max(1, Math.exp(mu + s * z));
}

const endpoints = [
  { name: 'products', mean: 85, sigma: 35, weight: 5 },
  { name: 'cart', mean: 140, sigma: 60, weight: 2 },
  { name: 'checkout', mean: 620, sigma: 250, weight: 1 },
];

for (let s = 0; s < totalSec; s++) {
  const ramp = s < 60 ? s / 60 : s > 840 ? Math.max(0, (900 - s) / 60) : 1;
  const rps = Math.floor(120 * ramp);
  for (let r = 0; r < rps; r++) {
    const t = new Date(startMs + s * 1000 + Math.random() * 1000).toISOString();
    const ep = pickWeighted(endpoints);
    const slowSpike = s > 600 && s < 660 ? 1.6 : 1;
    const value = lognormal(ep.mean, ep.sigma) * slowSpike;
    lines.push(JSON.stringify({
      type: 'Point', metric: 'http_req_duration',
      data: { time: t, value, tags: { endpoint: ep.name, name: capitalise(ep.name), env: 'dev' } },
    }));
    lines.push(JSON.stringify({
      type: 'Point', metric: 'http_reqs',
      data: { time: t, value: 1, tags: { endpoint: ep.name } },
    }));
    const failed = Math.random() < 0.005 ? 1 : 0;
    lines.push(JSON.stringify({
      type: 'Point', metric: 'http_req_failed',
      data: { time: t, value: failed, tags: { endpoint: ep.name } },
    }));
  }
}

for (let i = 0; i < 1000; i++) {
  const t = new Date(startMs + Math.random() * totalSec * 1000).toISOString();
  lines.push(JSON.stringify({
    type: 'Point', metric: 'iteration_duration',
    data: { time: t, value: 2500 + Math.random() * 1500, tags: {} },
  }));
}

fs.writeFileSync(out, lines.join('\n'));
console.log(`Synthesised ${lines.length} lines → ${out}`);

function pickWeighted(arr) {
  const total = arr.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (const x of arr) {
    r -= x.weight;
    if (r <= 0) return x;
  }
  return arr[arr.length - 1];
}

function capitalise(s) { return s[0].toUpperCase() + s.slice(1); }
