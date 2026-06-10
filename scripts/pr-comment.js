#!/usr/bin/env node
// Renderiza um resumo markdown do relatório de comparação pra postar como comentário em PR.
// Pode imprimir no stdout ou postar direto via API do GitHub quando GITHUB_TOKEN
// e GITHUB_REPOSITORY + PR_NUMBER estão setados.

import fs from 'node:fs';
import { parseK6Stream, parseArgs, valuesOf, summarise } from './lib/k6-parse.js';

const args = parseArgs(process.argv);
const currentPath = args.current || 'reports/raw/load.json';
const comparisonPath = args.comparison || 'reports/comparison.json';
const apdexPath = args.apdex || 'reports/apdex.json';
const budgetPath = args.budget || 'reports/error-budget.json';
const post = args.post === 'true' || args.post === true;

const verdictBadge = {
  regression: '🔴 regressão',
  improvement: '🟢 melhoria',
  'no-change': '⚪ sem mudança',
};

async function main() {
  const { points } = await parseK6Stream(currentPath);
  const overall = summarise(valuesOf(points, 'http_req_duration'));
  const reqs = (points.http_reqs || []).length;
  const fails = (points.http_req_failed || []).filter((p) => p.value === 1).length;
  const failureRate = reqs === 0 ? 0 : fails / reqs;

  const comparison = readJsonMaybe(comparisonPath);
  const apdex = readJsonMaybe(apdexPath);
  const budget = readJsonMaybe(budgetPath);

  let md = `## Relatório de performance\n\n`;
  md += `| métrica | valor |\n| --- | --- |\n`;
  md += `| Total de requests | ${reqs} |\n`;
  md += `| Taxa de falha | ${(failureRate * 100).toFixed(3)}% |\n`;
  md += `| Latência p50 | ${fmt(overall.p50)} ms |\n`;
  md += `| Latência p95 | ${fmt(overall.p95)} ms |\n`;
  md += `| Latência p99 | ${fmt(overall.p99)} ms |\n`;
  md += `| Latência máx | ${fmt(overall.max)} ms |\n\n`;

  if (comparison) {
    md += `### Comparação vs baseline (teste t de Welch, α=${comparison.alpha})\n\n`;
    md += `| métrica | p95 atual | p95 baseline | Δ% | p-valor | Cohen's d | veredicto |\n`;
    md += `| --- | --- | --- | --- | --- | --- | --- |\n`;
    for (const r of comparison.results) {
      if (r.skipped) continue;
      md += `| \`${r.key}\` | ${fmt(r.current.p95)} | ${fmt(r.baseline_p95)} | ${(r.relative_delta * 100).toFixed(1)}% | ${r.welch.p.toExponential(2)} | ${r.cohens_d.toFixed(2)} | ${verdictBadge[r.verdict] || r.verdict} |\n`;
    }
    md += `\n`;
    if (comparison.regressions.length > 0) {
      md += `> Encontradas **${comparison.regressions.length} regressão(ões)** — gate falhou.\n\n`;
    } else if (comparison.improvements.length > 0) {
      md += `> Detectadas ${comparison.improvements.length} melhoria(s). 🚀\n\n`;
    }
  }

  if (apdex) {
    md += `### APDEX (T=${apdex.target_ms}ms)\n\n`;
    md += `**Geral: ${apdex.overall.score.toFixed(3)}**\n\n`;
    md += `| endpoint | T (ms) | score | rating |\n| --- | --- | --- | --- |\n`;
    for (const [ep, a] of Object.entries(apdex.by_endpoint)) {
      md += `| ${ep} | ${a.target_ms} | ${a.score.toFixed(3)} | ${apdexRating(a.score)} |\n`;
    }
    md += `\n`;
  }

  if (budget) {
    md += `### Error budget\n\n`;
    md += `| SLO | objetivo | erro observado | burn rate | alerta |\n| --- | --- | --- | --- | --- |\n`;
    for (const r of budget.results) {
      if (r.skipped) continue;
      const alert = r.alerts_triggered.length
        ? r.alerts_triggered.map((a) => `${a.severity}@${a.window}`).join(', ')
        : '—';
      md += `| ${r.slo} | ${r.objective} | ${(r.observed_error_rate * 100).toFixed(3)}% | ${r.burn_rate.toFixed(2)}x | ${alert} |\n`;
    }
    md += `\n`;
  }

  md += `<details><summary>Metodologia</summary>\n\n`;
  md += `O gate estatístico de regressão usa o teste t de Welch (lida com variância desigual), tamanho de efeito Cohen's d (ignora diferenças trivialmente pequenas) e um limiar configurável de delta relativo. Anomalias dentro do run são escaneadas com EWMA + CUSUM. Capacidade é estimada via Lei de Little. Burn rates de error budget seguem o modelo de alertas multi-janela do SRE Workbook do Google.\n\n`;
  md += `</details>\n`;

  if (post) await postComment(md);
  else process.stdout.write(md);
}

function readJsonMaybe(p) {
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

function fmt(v) {
  if (v == null) return '—';
  return v < 10 ? v.toFixed(2) : Math.round(v).toString();
}

function apdexRating(s) {
  if (s >= 0.94) return 'Excelente';
  if (s >= 0.85) return 'Bom';
  if (s >= 0.7) return 'Razoável';
  if (s >= 0.5) return 'Ruim';
  return 'Inaceitável';
}

async function postComment(body) {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  const pr = process.env.PR_NUMBER || process.env.GITHUB_PR_NUMBER;
  if (!token || !repo || !pr) {
    console.error('Faltam GITHUB_TOKEN, GITHUB_REPOSITORY ou PR_NUMBER — imprimindo no stdout.');
    process.stdout.write(body);
    return;
  }
  const url = `https://api.github.com/repos/${repo}/issues/${pr}/comments`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/vnd.github+json',
    },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) {
    console.error(`Falha ao postar comentário: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  console.log('Comentário no PR postado.');
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
