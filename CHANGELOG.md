# Changelog

Todas as mudanças notáveis desta suite ficam registradas aqui.

## [1.0.0] — 2026-05-26
### Adicionado
- Cinco tipos canônicos de teste: smoke, load, stress, spike, soak.
- Cenário composto de jornada completa de usuário.
- Teste de browser real medindo Web Vitals (LCP, FCP, CLS, TTFB).
- Testes de carga WebSocket e gRPC.
- Teste de chaos via Toxiproxy.
- `lib/` compartilhada: cache de auth, wrapper http com propagação de trace, think-time, observadores de SLO, métricas de negócio, gravador de APDEX, reporting.
- Gate estatístico de regressão: teste t de Welch, Cohen's d, delta relativo — os três precisam concordar pra quebrar o CI.
- Scan de anomalia intra-run: CUSUM suavizado por EWMA com z-score.
- Capacity planning: Lei de Little + regressão de p95 por bucket pra estimar RPS sustentável.
- Error budget: alertas de burn rate multi-janela alimentados por `slo/slos.yaml`.
- APDEX por endpoint com alvos sobrescrevíveis.
- Auto-thresholds derivados do baseline (com slack configurável).
- Promoção de baseline com travas de segurança (contagem de amostras, teto de regressão).
- Renderizador de comentário pra PR com tabela markdown + auto-post opcional.
- Mock target Node.js self-contained com latência log-normal e modelo de queueing.
- Stack docker-compose: InfluxDB + Grafana + Prometheus + mock target, mais overlay de chaos.
- Três dashboards Grafana provisionados: técnico, negócio, SLO.
- Workflows do GitHub: smoke, nightly, soak, chaos, baseline-refresh, compare.
- Manifestos do k6 Operator pra teste distribuído.
- ADRs sobre escolha de engine, divisão de TSDB, modelo de think-time, gate de regressão, error budget e estratégia distribuída.
- Testes unitários da lib de estatística.
