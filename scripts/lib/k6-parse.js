import fs from 'node:fs';
import readline from 'node:readline';

/**
 * Faz parse do stream JSON line-delimited produzido por `k6 run --out json=...`.
 * Cada linha é {type: "Metric", ...} ou {type: "Point", data: {...}}.
 * Coletamos os pontos crus por métrica e agrupamos por tags.
 */
export async function parseK6Stream(filePath) {
  const metrics = {};
  const points = {};

  const rl = readline.createInterface({
    input: fs.createReadStream(filePath),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line) continue;
    let evt;
    try {
      evt = JSON.parse(line);
    } catch {
      continue;
    }
    if (evt.type === 'Metric') {
      metrics[evt.metric] = { type: evt.data.type, contains: evt.data.contains };
    } else if (evt.type === 'Point') {
      const m = evt.metric;
      if (!points[m]) points[m] = [];
      points[m].push({
        time: evt.data.time,
        value: evt.data.value,
        tags: evt.data.tags || {},
      });
    }
  }
  return { metrics, points };
}

export function valuesOf(points, metric, tagFilter = {}) {
  if (!points[metric]) return [];
  return points[metric]
    .filter((p) => Object.entries(tagFilter).every(([k, v]) => p.tags[k] === v))
    .map((p) => p.value);
}

export function summarise(values) {
  if (values.length === 0) return { count: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((s, v) => s + v, 0);
  return {
    count: values.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean: sum / values.length,
    p50: sorted[Math.floor(values.length * 0.5)],
    p90: sorted[Math.floor(values.length * 0.9)],
    p95: sorted[Math.floor(values.length * 0.95)],
    p99: sorted[Math.floor(values.length * 0.99)],
  };
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}
