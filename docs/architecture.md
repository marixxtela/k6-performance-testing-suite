# Arquitetura

```mermaid
flowchart LR
  subgraph Runner
    k6[k6 engine]
    lib[lib/* módulos compartilhados]
    k6 --> lib
  end

  subgraph Alvos
    mock[Mock target]
    tox[Toxiproxy] --> mock
    real[Serviço real]
  end

  k6 -->|http/ws/grpc| mock
  k6 -.->|chaos| tox
  k6 --> real

  subgraph Observabilidade
    influx[(InfluxDB)]
    prom[(Prometheus)]
    graf[Grafana]
    influx --> graf
    prom --> graf
  end

  k6 -- stream de métricas --> influx
  mock -- /metrics --> prom
  real -- /metrics --> prom

  subgraph Análise
    cmp[compare-runs]
    anom[anomaly-detection]
    cap[capacity-planning]
    apd[apdex]
    eb[error-budget]
    pr[pr-comment]
  end

  k6 -- json stream --> cmp & anom & cap & apd & eb
  cmp --> pr

  subgraph CI/CD
    gha[GitHub Actions]
  end

  pr --> gha
  cmp --> gha
```

## Componentes

### Runner
- Cada cenário k6 escolhe o executor certo (`ramping-vus`, `ramping-arrival-rate`, `constant-arrival-rate`, `constant-vus`) pra cada tipo de teste.
- O `lib/http.js` compartilhado embrulha `http.*` pra injetar tags de endpoint, um `traceparent` pra correlação com tracing distribuído e pra registrar métricas de negócio (taxa de cache hit, slow responses, contadores de bytes).
- Auth é cacheada em memória por VU com TTL; nunca relogamos a cada iteração.

### Observabilidade
- Dois TSDBs de propósito: o InfluxDB guarda o stream client-side do k6; o Prometheus faz scrape do lado servidor. Cruzar os dois no Grafana mostra se a latência observada está no fio ou dentro do servidor.
- Três dashboards provisionados: técnico (latência/throughput/erro), negócio (conversão, receita, APDEX), SLO (disponibilidade, burn rate).

### Análise
- Todos os scripts de análise consomem o stream JSON line-delimited do `k6 --out json=` — sem dependência de banco.
- `compare-runs.js` é o gate de regressão (Welch + Cohen's d + delta relativo).
- `anomaly-detection.js` acha change-points dentro de um run só (CUSUM com suavização EWMA).
- `capacity-planning.js` aplica Lei de Little e regressão de p95 por bucket pra estimar RPS sustentável.
- `error-budget-check.js` avalia alertas de burn rate multi-janela contra `slo/slos.yaml`.

### Fluxo de CI
- `perf-smoke` roda em todo PR — o gate só quebra com regressão significativa estatística *e* praticamente.
- `perf-nightly` roda a suite completa, publica o relatório HTML no GitHub Pages, abre issue de regressão se for o caso.
- `perf-soak` roda sexta à noite, faz scan de tendência (assinatura de memory leak).
- `perf-chaos` roda segunda de manhã via Toxiproxy.
- `perf-baseline-refresh` propõe PR de baseline mensalmente, com travas de segurança.
