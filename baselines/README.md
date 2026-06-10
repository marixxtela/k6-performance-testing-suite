# Baselines

Este diretório guarda runs de baseline **curados**. Não é "o último run" — são runs deliberadamente promovidos via `scripts/update-baseline.js`.

Cada arquivo de baseline é JSON com esta forma:

```jsonc
{
  "schema_version": 1,
  "captured_at": "2026-04-01T02:13:55Z",
  "source_run": "reports/raw/load.json",
  "samples": {
    "http_req_duration": {
      "values": [/* até 2000 valores crus por reservoir sampling */],
      "summary": { "count": ..., "p50": ..., "p95": ..., "p99": ... }
    },
    "http_req_duration{endpoint=products}": { ... },
    ...
  }
}
```

`scripts/compare-runs.js` consome esses arquivos. `scripts/update-baseline.js` escreve com três travas de segurança:

1. O run-fonte precisa passar nos próprios thresholds k6.
2. Pelo menos 1 000 amostras de `http_req_duration`.
3. O p95 novo não pode ser mais de +10% pior que o p95 do baseline anterior — use `--force` pra sobrescrever (e documente a razão no PR).

A amostragem por reservoir (algoritmo R de Vitter) mantém o arquivo pequeno mas estatisticamente equivalente à população completa pra teste t.
