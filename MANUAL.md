# Projeto 03 — Performance Testing Suite

> Suite completa de testes de performance com k6, dashboards Grafana + InfluxDB, thresholds rígidos, detecção automática de regressão e comparação entre runs.

Performance testing é um diferencial enorme. Muitos QAs nunca tocaram k6 ou JMeter de verdade — só rodaram 1 vez no curso. Ter projeto com **dashboards reais, baseline e regressão automática** = nível sênior puro.

---

## 1. O que esse projeto demonstra

- **Cinco tipos de teste de performance** bem implementados (smoke, load, stress, spike, soak)
- **Thresholds** rígidos quebrando o CI quando degrada
- **Dashboard Grafana real** com InfluxDB
- **Comparação automática** entre runs (regressão de performance)
- **Relatórios HTML** publicados no GitHub Pages
- **Custom metrics** específicos do negócio
- **Modelagem realista de usuário** (think time, ramp up, etc.)
- **Dockerização completa** — sobe tudo em 1 comando

## 2. Por que k6 e não JMeter?

| | k6 | JMeter |
|---|----|--------|
| Linguagem | JavaScript (familiar) | XML/Java (verboso) |
| CI/CD | Nativo | Trabalhoso |
| Cloud | k6 Cloud / Grafana Cloud | Self-host |
| Output | Métricas estruturadas | Mais limitado |
| Curva | Suave | Íngreme |
| Moderno | ✅ | Legado |

**Decisão sênior:** k6 + JMeter (1 teste só, pra mostrar que conhece os dois) na pasta `legacy-jmeter/`.

## 3. Stack

| Ferramenta | Função |
|-----------|--------|
| **k6** | Engine de carga |
| **InfluxDB** | Storage de métricas |
| **Grafana** | Dashboards visuais |
| **k6-html-reporter** | Relatórios HTML |
| **JUnit XML output** | Integração com CI |
| **Docker + docker-compose** | Stack completa local |

## 4. Os 5 tipos de teste — quando usar cada um

```mermaid
graph LR
  Smoke[Smoke<br/>~1 VU, 1min] --> Load[Load<br/>VUs esperados]
  Load --> Stress[Stress<br/>além do esperado]
  Stress --> Spike[Spike<br/>pico súbito]
  Stress --> Soak[Soak<br/>longa duração]
```

| Teste | Objetivo | Duração | VUs |
|-------|----------|---------|-----|
| **Smoke** | Validar que o sistema responde | 1-2 min | 1-2 |
| **Load** | Comportamento sob carga normal | 15-30 min | Carga esperada |
| **Stress** | Encontrar o ponto de quebra | 30-60 min | Aumenta gradual |
| **Spike** | Resistência a picos súbitos | 5-10 min | 0 → muito alto → 0 |
| **Soak** | Memory leaks, degradação ao longo do tempo | 2-8h | Carga esperada |

## 5. Estrutura de pastas

```
performance-testing-suite/
├── .github/
│   └── workflows/
│       ├── perf-smoke.yml             # Roda em todo PR
│       ├── perf-nightly.yml           # Suite completa
│       └── perf-compare.yml           # Compara com baseline
├── docs/
│   ├── architecture.md
│   ├── methodology.md                 # Metodologia (smoke→load→stress→spike→soak)
│   ├── slo-and-thresholds.md          # SLOs definidos
│   ├── how-to-read-grafana.md
│   └── adr/
│       ├── 001-k6-vs-jmeter-vs-gatling.md
│       ├── 002-influx-vs-prometheus.md
│       └── 003-think-time-strategy.md
├── tests/
│   ├── smoke/
│   │   └── smoke.js
│   ├── load/
│   │   ├── api-load.js
│   │   └── checkout-load.js
│   ├── stress/
│   │   └── stress.js
│   ├── spike/
│   │   └── spike.js
│   ├── soak/
│   │   └── soak.js
│   └── scenarios/
│       └── full-user-journey.js       # Cenário composto
├── lib/                               # Módulos reutilizáveis
│   ├── auth.js
│   ├── http.js                        # Wrapper com tags + custom metrics
│   ├── thresholds.js                  # Thresholds compartilhados
│   ├── data.js                        # Geração de dados
│   └── checks.js                      # Validações padrão
├── config/
│   ├── environments.js                # dev, staging, prod
│   └── scenarios.js                   # Cenários parametrizados
├── reports/
│   ├── html/
│   └── junit/
├── dashboards/
│   ├── grafana-k6-dashboard.json
│   └── grafana-business-dashboard.json
├── docker/
│   ├── docker-compose.yml             # k6 + InfluxDB + Grafana
│   └── grafana/
│       ├── provisioning/
│       │   ├── datasources/
│       │   └── dashboards/
├── scripts/
│   ├── compare-runs.js                # Compara resultado com baseline
│   ├── publish-report.sh
│   └── threshold-from-baseline.js
├── baselines/
│   └── prod-baseline.json             # Métricas baseline da produção
├── .env.example
├── Makefile
├── CHANGELOG.md
└── README.md
```

## 6. Smoke test — base pra tudo

```javascript
// tests/smoke/smoke.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';
import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';

export const options = {
  vus: 1,
  duration: '1m',
  thresholds: {
    http_req_failed: ['rate<0.01'],         // < 1% de erro
    http_req_duration: ['p(95)<500'],       // p95 < 500ms
    'http_req_duration{name:GetProducts}': ['p(99)<1000'],
  },
  tags: { test_type: 'smoke' },
};

const productResponseTime = new Trend('product_response_time');
const productsLoaded = new Counter('products_loaded');

export default function () {
  const headers = getAuthHeaders();

  const res = http.get(`${BASE_URL}/api/products`, {
    headers,
    tags: { name: 'GetProducts' },
  });

  check(res, {
    'status is 200': (r) => r.status === 200,
    'body has products': (r) => r.json('data').length > 0,
    'response time OK': (r) => r.timings.duration < 500,
  });

  productResponseTime.add(res.timings.duration);
  productsLoaded.add(res.json('data').length);

  sleep(1);
}
```

## 7. Load test com ramp up realista

```javascript
// tests/load/api-load.js
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { defaultThresholds } from '../../lib/thresholds.js';
import { randomUser } from '../../lib/data.js';

export const options = {
  scenarios: {
    browse_and_purchase: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 50 },   // ramp up
        { duration: '10m', target: 50 },  // stay
        { duration: '2m', target: 100 },  // peak
        { duration: '5m', target: 100 },  // peak hold
        { duration: '3m', target: 0 },    // ramp down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    ...defaultThresholds,
    'http_req_duration{group:::Browse}': ['p(95)<800'],
    'http_req_duration{group:::Purchase}': ['p(95)<1500'],
    'checks{group:::Browse}': ['rate>0.99'],
  },
  tags: { test_type: 'load' },
};

export default function () {
  const user = randomUser();
  const headers = getAuthHeaders(user);

  group('Browse', () => {
    const products = http.get(`${BASE_URL}/api/products`, { headers });
    check(products, { 'products loaded': (r) => r.status === 200 });
    sleep(Math.random() * 3 + 1);  // think time 1-4s

    const productId = products.json('data.0.id');
    const detail = http.get(`${BASE_URL}/api/products/${productId}`, { headers });
    check(detail, { 'detail loaded': (r) => r.status === 200 });
    sleep(Math.random() * 2 + 1);
  });

  group('Purchase', () => {
    const cart = http.post(
      `${BASE_URL}/api/cart`,
      JSON.stringify({ productId: 'prod-1', quantity: 1 }),
      { headers: { ...headers, 'Content-Type': 'application/json' } }
    );
    check(cart, { 'cart created': (r) => r.status === 201 });
    sleep(Math.random() * 5 + 2);  // think time 2-7s

    const checkout = http.post(`${BASE_URL}/api/checkout`, null, { headers });
    check(checkout, { 'checkout OK': (r) => r.status === 200 });
  });
}

export function handleSummary(data) {
  return {
    'reports/junit/load.xml': junitReport(data),
    'reports/html/load.html': htmlReport(data),
    stdout: textSummary(data, { indent: ' ', enableColors: true }),
  };
}
```

## 8. Spike test (pico súbito)

```javascript
// tests/spike/spike.js
export const options = {
  scenarios: {
    spike: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '30s', target: 10 },
        { duration: '10s', target: 500 },  // PICO!
        { duration: '1m', target: 500 },
        { duration: '10s', target: 10 },
        { duration: '30s', target: 10 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],          // tolera 5% erro no pico
    http_req_duration: ['p(95)<3000'],       // p95 < 3s no pico
    http_reqs: ['count>10000'],
  },
};
```

## 9. Soak test (longa duração) — caça memory leak

```javascript
// tests/soak/soak.js
export const options = {
  scenarios: {
    soak: {
      executor: 'constant-vus',
      vus: 50,
      duration: '4h',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1000'],
    // Detecta degradação ao longo do tempo:
    'http_req_duration{stage:final}': ['p(95)<1100'],
  },
};
```

## 10. Docker Compose — stack completa

```yaml
# docker/docker-compose.yml
version: '3.9'

services:
  influxdb:
    image: influxdb:1.8
    environment:
      - INFLUXDB_DB=k6
    ports: ["8086:8086"]
    volumes:
      - influx-data:/var/lib/influxdb

  grafana:
    image: grafana/grafana:latest
    ports: ["3001:3000"]
    environment:
      - GF_AUTH_ANONYMOUS_ENABLED=true
      - GF_AUTH_ANONYMOUS_ORG_ROLE=Admin
      - GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH=/var/lib/grafana/dashboards/k6.json
    volumes:
      - ./grafana/provisioning:/etc/grafana/provisioning
      - ../dashboards:/var/lib/grafana/dashboards
    depends_on: [influxdb]

  k6:
    image: grafana/k6:latest
    environment:
      - K6_OUT=influxdb=http://influxdb:8086/k6
    volumes:
      - ../:/scripts
    depends_on: [influxdb]
    command: run /scripts/tests/load/api-load.js

volumes:
  influx-data:
```

```bash
# Rodar
docker compose up -d influxdb grafana
docker compose run --rm k6
# Abrir http://localhost:3001 e ver dashboard ao vivo
```

## 11. Comparação automática com baseline

```javascript
// scripts/compare-runs.js
import fs from 'node:fs';

const current = JSON.parse(fs.readFileSync('reports/junit/results.json', 'utf8'));
const baseline = JSON.parse(fs.readFileSync('baselines/prod-baseline.json', 'utf8'));

const REGRESSION_THRESHOLD = 0.15;  // 15% pior já é regressão
const issues = [];

for (const metric of ['http_req_duration_p95', 'http_req_duration_p99', 'http_req_failed_rate']) {
  const diff = (current[metric] - baseline[metric]) / baseline[metric];
  if (diff > REGRESSION_THRESHOLD) {
    issues.push(`❌ ${metric}: ${(diff * 100).toFixed(1)}% pior que baseline`);
  }
}

if (issues.length > 0) {
  console.error('Regressão de performance detectada:');
  issues.forEach(i => console.error(i));
  process.exit(1);
}
console.log('✅ Sem regressão');
```

## 12. GitHub Actions

```yaml
# .github/workflows/perf-smoke.yml
name: Performance smoke
on:
  pull_request:

jobs:
  smoke:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run k6 smoke
        uses: grafana/k6-action@v0.3.1
        with:
          filename: tests/smoke/smoke.js
          flags: --out json=reports/smoke.json
        env:
          BASE_URL: ${{ secrets.STAGING_URL }}
      - name: Compare with baseline
        run: node scripts/compare-runs.js
      - uses: actions/upload-artifact@v4
        with: { name: smoke-report, path: reports/ }
```

```yaml
# .github/workflows/perf-nightly.yml
name: Performance nightly
on:
  schedule:
    - cron: '0 2 * * *'   # 2am UTC
  workflow_dispatch:

jobs:
  load:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: docker compose -f docker/docker-compose.yml up -d influxdb grafana
      - name: Load test
        run: docker compose -f docker/docker-compose.yml run --rm k6 run /scripts/tests/load/api-load.js
      - name: Publish HTML report
        uses: peaceiris/actions-gh-pages@v3
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
          publish_dir: ./reports/html
```

## 13. README do repo

```markdown
# Performance Testing Suite

[![Nightly](https://img.shields.io/github/actions/workflow/status/marixxtela/performance-testing-suite/perf-nightly.yml)]()
[![Report](https://img.shields.io/badge/report-latest-blue)](pages)

> Smoke · Load · Stress · Spike · Soak — com Grafana, baselines e detecção automática de regressão.

![Grafana](docs/dashboard.png)

## 📈 SLOs

| Endpoint | p95 | p99 | Error rate |
|----------|-----|-----|-----------|
| `GET /products` | < 300ms | < 600ms | < 0.1% |
| `POST /checkout` | < 1.2s | < 2.5s | < 0.5% |

## 🚀 Quick start

\`\`\`bash
make up        # sobe Grafana + InfluxDB
make smoke     # smoke test
make load      # load test (ver dashboard em http://localhost:3001)
make report    # gera HTML
\`\`\`
```

## 14. Roadmap

### Semana 1
- [ ] Setup k6 + estrutura de pastas
- [ ] Smoke test funcional
- [ ] Docker compose com Grafana + InfluxDB
- [ ] Importar dashboard k6 oficial no Grafana

### Semana 2
- [ ] Load test com ramp up e think time
- [ ] Stress + Spike
- [ ] Thresholds bem definidos
- [ ] Lib reutilizável (`lib/`)

### Semana 3
- [ ] Soak test (rodar 1 noite em servidor pessoal)
- [ ] Custom dashboard de negócio no Grafana
- [ ] HTML reporter
- [ ] Baseline + comparação automática

### Semana 4
- [ ] GitHub Actions (smoke + nightly)
- [ ] Publicar reports no GitHub Pages
- [ ] README com prints e GIFs
- [ ] ADRs

## 15. Pontos pra entrevista

1. **"Implementei os 5 tipos canônicos de teste de performance"** — vocabulário sênior.
2. **"Defini SLOs e thresholds que quebram o CI"** — pensa em SRE.
3. **"Dashboards Grafana com métricas técnicas e de negócio"** — observability mindset.
4. **"Comparação automática com baseline detecta regressão"** — automação inteligente.
5. **"Soak test descobriu memory leak em X"** — se for verdade, ouro puro pra contar.

## 16. Pegadinhas

- ❌ Rodar load test contra produção sem permissão.
- ❌ Esquecer think time (vira DDoS).
- ❌ Não tagear requests (impossível analisar depois).
- ❌ Threshold genérico (todo endpoint p95<200ms — sem sentido).
- ❌ Não documentar o ambiente do teste (mesmo teste em máquina diferente = resultado diferente).

---

**Próximo:** [04-mobile-testing-framework](../04-mobile-testing-framework/MANUAL.md) ou [05-visual-regression-accessibility](../05-visual-regression-accessibility/MANUAL.md).
