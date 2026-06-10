# Performance Testing Suite

[![perf-smoke](https://img.shields.io/github/actions/workflow/status/marixxtela/performance-testing-suite/perf-smoke.yml?label=smoke)](.github/workflows/perf-smoke.yml)
[![perf-nightly](https://img.shields.io/github/actions/workflow/status/marixxtela/performance-testing-suite/perf-nightly.yml?label=nightly)](.github/workflows/perf-nightly.yml)
[![perf-soak](https://img.shields.io/github/actions/workflow/status/marixxtela/performance-testing-suite/perf-soak.yml?label=soak)](.github/workflows/perf-soak.yml)
[![perf-chaos](https://img.shields.io/github/actions/workflow/status/marixxtela/performance-testing-suite/perf-chaos.yml?label=chaos)](.github/workflows/perf-chaos.yml)
[![perf-compare](https://img.shields.io/github/actions/workflow/status/marixxtela/performance-testing-suite/perf-compare.yml?label=compare)](.github/workflows/perf-compare.yml)
[![perf-baseline-refresh](https://img.shields.io/github/actions/workflow/status/marixxtela/performance-testing-suite/perf-baseline-refresh.yml?label=baseline-refresh)](.github/workflows/perf-baseline-refresh.yml)

![k6](https://img.shields.io/badge/k6-load%20testing-7d64ff?logo=k6&logoColor=white)
![Grafana](https://img.shields.io/badge/Grafana-observability-F46800?logo=grafana&logoColor=white)
![InfluxDB](https://img.shields.io/badge/InfluxDB-1.8-22ADF6?logo=influxdb&logoColor=white)
![Prometheus](https://img.shields.io/badge/Prometheus-metrics-E6522C?logo=prometheus&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

A self-contained, senior-level k6 performance-testing suite for an e-commerce-style shop API. It goes well beyond a default k6 setup: it covers the five canonical load-test types (smoke, load, stress, spike, soak) plus a composite user journey, real-browser Web Vitals, WebSocket, gRPC, and chaos testing. Its QA value is a statistically rigorous regression gate, intra-run anomaly detection, capacity planning, per-endpoint APDEX, SLOs-as-code with multi-window error-budget burn-rate alerts, automated PR comments, and a bundled mock target so the entire suite runs with `make full` and no external dependencies.

## What it covers

- Five canonical load-test types (smoke, load, stress, spike, soak) plus a composite full-user-journey scenario, real-browser Web Vitals, WebSocket, gRPC, and chaos.
- Statistical regression gate that requires all three of Welch t-test significance (p under 0.05), Cohen d effect size (absolute d at least 0.5), and relative p95 delta (at least 15%) before CI fails.
- Hand-written stats library (`scripts/lib/stats.js`) implementing the Welch t-test via the regularized incomplete beta function, Cohen d, EWMA, and CUSUM, covered by `node:test` unit tests.
- Intra-run anomaly detection (EWMA plus CUSUM) over time buckets, to catch degradation that a whole-run p95 hides.
- Capacity planning via Little's Law and sustainable-RPS regression.
- Per-endpoint APDEX scoring.
- SLOs-as-code in `slo/slos.yaml` with multi-window burn-rate alerts following the Google SRE Workbook model.
- Self-contained Node mock target with log-normal latency, a queueing penalty, and configurable fail/stall injection.
- Automated PR comment with a full markdown report, plus a GitHub-issue-on-regression flow.
- Chaos testing through Toxiproxy (latency and `slow_close` toxics).
- Dashboards-as-code: Grafana JSON plus jsonnet source.
- k6-operator and InfluxDB/Grafana Kubernetes manifests for distributed runs.
- Safety-gated baseline promotion and auto-threshold generation.
- Six ADRs plus methodology and statistics docs under `docs/`.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Load engine | k6 | JavaScript scripts, native CI, structured metrics, built-in browser/WebSocket/gRPC |
| Client time-series | InfluxDB 1.8 | First-class k6 output target, simple to operate |
| Visualization | Grafana | Provisioned, anonymous-read dashboards as code |
| Target metrics | Prometheus | Independent scrape of the service under test |
| Chaos | Toxiproxy | Programmatic injection of network faults |
| Analysis runtime | Node.js (>=20, ES modules) | Standard-library-only analysis scripts and the mock target |
| Distributed runs | Kubernetes (k6-operator) | Sharded k6 execution across pods |
| Build/orchestration | Makefile, Docker Compose | Reproducible local stack and task targets |
| Dashboard source | jsonnet, YAML | Generated Grafana dashboards and provisioning |

The only declared npm dependency is the `@types/k6` devDependency. The analysis scripts and the mock target rely on the Node standard library, with no runtime npm dependencies.

## Getting started

### Prerequisites

- k6 installed locally, or use the bundled `grafana/k6` Docker image.
- Node.js 20 or newer (analysis scripts and mock target).
- Docker plus Docker Compose (InfluxDB/Grafana/Prometheus/mock-target stack and the chaos overlay).
- Optional: Kubernetes plus k6-operator for distributed runs.
- Optional: jsonnet to regenerate dashboards from source.

### Quick start

```bash
make up         # InfluxDB + Grafana + Prometheus + mock target
make smoke      # smoke test
make load       # load test against the mock; watch Grafana at http://localhost:3001
make compare    # statistical comparison vs baseline
make full       # all of the above, end to end
```

## Usage and running tests

### Test profiles

| Profile | Command | What it does |
|---|---|---|
| Smoke | `npm run smoke` | 1 VU baseline sanity, with thresholds and APDEX |
| Load | `npm run load` | Steady-state load (`api-load`; `checkout-load` also present) |
| Stress | `npm run stress` | Push past expected capacity to find the breaking point |
| Spike | `npm run spike` | Sudden surge in arrival rate |
| Soak | `npm run soak` | Multi-hour endurance run with an anomaly scan |
| Browser | `npm run browser` | Real Chromium Web Vitals (LCP, FCP, TTFB, CLS) |
| Chaos | `npm run chaos` | Load under network chaos via Toxiproxy |

Additional k6 tests run through Make targets and CI: the composite `make journey` (full user journey with abandonment and business metrics), the WebSocket load test (`tests/websocket/ws-load.js`, ping/pong latency with ramping VUs), and the gRPC load test (`tests/grpc/grpc-load.js`, constant-arrival-rate; it loads `proto/shop.proto`, which is not bundled in this repository).

### Analysis scripts

```bash
npm run compare         # statistical regression gate
npm run anomaly         # EWMA plus CUSUM intra-run anomaly detection
npm run capacity        # capacity planning via Little's Law
npm run apdex           # per-endpoint APDEX
npm run error-budget    # burn-rate check vs slo/slos.yaml
npm run pr-comment      # render or post the PR markdown report
npm run baseline:update # safety-gated baseline promotion
npm run threshold:auto  # derive thresholds from a stored baseline
```

### Mock target and tests

```bash
npm run mock:start      # start the self-contained mock API
npm test                # node:test unit tests for the stats library
```

The stats unit tests cover Welch, Cohen d, CUSUM, EWMA, and percentile computations.

### Make targets

```bash
make up          # bring up the Compose stack
make up-chaos    # bring up the stack with the Toxiproxy overlay
make down        # tear down the stack
make journey     # run the composite full-user-journey scenario
make full        # up, smoke, load, compare, apdex, capacity, error-budget
make ci-smoke    # CI: smoke plus the comparison gate
make ci-nightly  # CI: load, stress, spike, then full analysis
```

## The regression gate

A naive `p95 > baseline * 1.15` check produces both false positives (noisy CI) and false negatives (small regressions slipping through). This suite uses a triple check, and all three must agree before CI fails:

1. Statistical significance: Welch t-test (default p under 0.05). Welch handles the unequal variances that every real run has.
2. Effect size: Cohen d. A statistically significant difference can still be tiny when N is large, so the gate requires absolute d at least 0.5.
3. Practical delta: relative p95 delta at least 15%, which rejects changes a user would not feel.

See `scripts/compare-runs.js` and `docs/adr/004-statistical-regression-detection.md`.

## Continuous integration

| Workflow | Trigger | What it gates |
|---|---|---|
| `perf-smoke.yml` | Pull request to `main` plus manual | Boots the mock target, runs the k6 smoke test, statistical comparison vs `baselines/dev-baseline.json`, APDEX, anomaly scan, posts an automated PR comment, uploads the reports artifact. |
| `perf-nightly.yml` | Nightly cron (02:00 UTC) plus manual | Brings up the full Compose stack, runs the smoke gate, load, stress, and spike via the k6 container, then compare/APDEX/capacity/anomaly/error-budget, publishes an HTML report to GitHub Pages, uploads artifacts. |
| `perf-soak.yml` | Weekly cron (Fri 22:00 UTC) plus manual with a duration input | Runs the long soak test, then anomaly detection and capacity planning, uploads the soak report. |
| `perf-chaos.yml` | Weekly cron (Mon 04:00 UTC) plus manual | Starts the mock target plus Toxiproxy, runs the chaos test through the proxy, anomaly scan, uploads the chaos report. |
| `perf-compare.yml` | On successful `perf-nightly` | Downloads nightly artifacts, compares vs `baselines/staging-baseline.json`, opens a GitHub issue (labels `performance`, `regression`) on regression. |
| `perf-baseline-refresh.yml` | Monthly cron (1st, 06:00 UTC) plus manual | Captures a fresh load run, promotes it to `baselines/dev-baseline.json` with a max-regression safety lock, opens a PR with the refreshed baseline. |

## Project structure

```
performance-testing-suite/
├── tests/        smoke, load, stress, spike, soak, chaos, browser, grpc, websocket, scenarios
├── lib/          shared k6 modules: http, auth, slo, metrics, think-time, reporting, checks, thresholds, correlation, data
├── scripts/      Node analysis: compare-runs, anomaly-detection, capacity-planning, apdex, error-budget-check, pr-comment, update-baseline, threshold-from-baseline, publish-report.sh
│   ├── lib/      stats.js, k6-parse.js
│   └── __tests__/ stats unit tests
├── config/       environments and scenarios
├── slo/          slos.yaml
├── mock-target/  Node server plus Dockerfile
├── dashboards/   Grafana JSON plus jsonnet/
├── docker/       compose, chaos overlay, provisioning
├── k8s/          k6-operator and influxdb-grafana manifests
├── baselines/    dev and staging baseline JSON
├── reports/      raw, html, junit
└── docs/         architecture, methodology, statistical-methods, capacity-planning, slo-and-thresholds, how-to-read-grafana, adr/ (6 ADRs)
```

Root files: `README.md`, `MANUAL.md`, `CHANGELOG.md`, `Makefile`, `package.json`, `.env.example`, `.gitignore`. Note: `tests/grpc/grpc-load.js` references `proto/shop.proto`, but no `proto/` directory is present in this repository.

## Documentation

- [Architecture](docs/architecture.md)
- [Methodology](docs/methodology.md)
- [SLOs and thresholds](docs/slo-and-thresholds.md)
- [Statistical methods](docs/statistical-methods.md)
- [Capacity planning](docs/capacity-planning.md)
- [How to read Grafana](docs/how-to-read-grafana.md)
- ADRs in [docs/adr/](docs/adr): k6 vs jmeter/gatling, influx vs prometheus, think-time strategy, statistical regression detection, error-budget policy, distributed testing.

## Operating principles

- Never run load against production without explicit authorization.
- Never skip think time. That is a denial-of-service test, not a load test.
- Never promote a slow run as the new baseline. `update-baseline.js` refuses by default.
- Never trust p95 alone. Soak tests need an anomaly scan, not just the final summary.
