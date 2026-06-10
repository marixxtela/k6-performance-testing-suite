#!/usr/bin/env node
// Checagem de burn rate de error budget com alertas multi-janela (SRE Workbook do Google).
// Pra cada SLO em slo/slos.yaml calculamos:
//   - taxa de erro observada no run atual
//   - burn rate implícito vs o error budget do SLO
//   - se algum alerta de janela curta/longa dispararia
//
//   node scripts/error-budget-check.js --slo slo/slos.yaml --input reports/raw/load.json

import fs from 'node:fs';
import { parseK6Stream, parseArgs, valuesOf, summarise } from './lib/k6-parse.js';

const args = parseArgs(process.argv);
const sloPath = args.slo || 'slo/slos.yaml';
const inputPath = args.input || 'reports/raw/load.json';
const outPath = args.out || 'reports/error-budget.json';

async function main() {
  const slos = parseSloYaml(fs.readFileSync(sloPath, 'utf8'));
  const { points } = await parseK6Stream(inputPath);

  const results = [];
  for (const slo of slos.slos) {
    const filter = slo.endpoint ? { endpoint: slo.endpoint } : {};
    const durations = valuesOf(points, 'http_req_duration', filter);
    const failureSeries = valuesOf(points, 'http_req_failed', filter);
    if (durations.length === 0) {
      results.push({ slo: slo.name, skipped: true, reason: 'sem dados' });
      continue;
    }

    let bad;
    if (slo.metric === 'availability') {
      const failures = failureSeries.filter((v) => v === 1).length;
      bad = failures / Math.max(1, failureSeries.length);
    } else if (slo.metric === 'latency' && slo.threshold_ms) {
      const violations = durations.filter((d) => d > slo.threshold_ms).length;
      bad = violations / durations.length;
    } else {
      results.push({ slo: slo.name, skipped: true, reason: 'métrica não suportada' });
      continue;
    }

    const budget = 1 - slo.objective;
    const burnRate = budget === 0 ? Infinity : bad / budget;
    const triggered = (slo.alerts || []).filter((a) => burnRate >= a.burn_rate);

    results.push({
      slo: slo.name,
      objective: slo.objective,
      observed_error_rate: bad,
      error_budget: budget,
      burn_rate: burnRate,
      alerts_triggered: triggered,
      latency_summary: slo.metric === 'latency' ? summarise(durations) : null,
    });
  }

  const breached = results.filter((r) => r.alerts_triggered && r.alerts_triggered.length > 0);
  const report = {
    generated_at: new Date().toISOString(),
    service: slos.service,
    window_days: slos.window_days,
    results,
    breached_count: breached.length,
  };

  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));

  console.log(`Checagem de error budget — ${slos.service}`);
  console.log('─'.repeat(80));
  for (const r of results) {
    if (r.skipped) {
      console.log(`${r.slo.padEnd(28)} pulado (${r.reason})`);
      continue;
    }
    const status =
      r.alerts_triggered.length === 0
        ? 'dentro do budget'
        : r.alerts_triggered.some((a) => a.severity === 'page')
        ? '[PAGE]'
        : '[ticket]';
    console.log(
      `${r.slo.padEnd(28)} objetivo=${r.objective.toFixed(4)} ` +
        `erro=${(r.observed_error_rate * 100).toFixed(3)}% ` +
        `burn=${r.burn_rate.toFixed(2)}x  ${status}`,
    );
  }
  console.log('─'.repeat(80));
  if (breached.length > 0) process.exit(1);
}

// Leitor de subset de YAML pros arquivos de SLO. Suporta mapeamentos aninhados,
// listas de mapeamentos, coerção de escalares e comentários. Não é parser YAML genérico.
function parseSloYaml(text) {
  const lines = [];
  for (const raw of text.split('\n')) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.match(/^ */)[0].length;
    lines.push({ indent, text: raw.trim() });
  }
  let i = 0;
  function parseBlock(parentIndent) {
    const out = {};
    while (i < lines.length && lines[i].indent > parentIndent) {
      const { indent, text: t } = lines[i];
      if (t.startsWith('- ')) return parseList(parentIndent);
      const colon = t.indexOf(':');
      if (colon === -1) { i++; continue; }
      const key = t.slice(0, colon).trim();
      const rest = t.slice(colon + 1).trim();
      i++;
      if (rest === '') {
        if (i < lines.length && lines[i].indent > indent) {
          const next = lines[i];
          if (next.text.startsWith('- ')) out[key] = parseList(indent);
          else out[key] = parseBlock(indent);
        } else out[key] = null;
      } else out[key] = coerce(rest);
    }
    return out;
  }
  function parseList(parentIndent) {
    const arr = [];
    while (i < lines.length && lines[i].indent > parentIndent && lines[i].text.startsWith('- ')) {
      const itemIndent = lines[i].indent;
      const inlineRest = lines[i].text.slice(2);
      const item = {};
      i++;
      if (inlineRest.includes(':')) {
        const colon = inlineRest.indexOf(':');
        const key = inlineRest.slice(0, colon).trim();
        const rest = inlineRest.slice(colon + 1).trim();
        item[key] = rest === '' ? null : coerce(rest);
      }
      while (i < lines.length && lines[i].indent > itemIndent && !lines[i].text.startsWith('- ')) {
        const { indent, text: t } = lines[i];
        const colon = t.indexOf(':');
        if (colon === -1) { i++; continue; }
        const key = t.slice(0, colon).trim();
        const rest = t.slice(colon + 1).trim();
        i++;
        if (rest === '') {
          if (i < lines.length && lines[i].indent > indent) {
            const next = lines[i];
            if (next.text.startsWith('- ')) item[key] = parseList(indent);
            else item[key] = parseBlock(indent);
          } else item[key] = null;
        } else item[key] = coerce(rest);
      }
      arr.push(item);
    }
    return arr;
  }
  return parseBlock(-1);
}

function coerce(v) {
  if (v === 'null' || v === '~') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v.replace(/^['"]|['"]$/g, '');
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
