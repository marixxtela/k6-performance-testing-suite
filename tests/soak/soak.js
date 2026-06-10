import { sleep } from 'k6';
import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { get, post } from '../../lib/http.js';
import { soakScenario } from '../../config/scenarios.js';
import { buildSummary } from '../../lib/reporting.js';
import { randomCart, randomProduct } from '../../lib/data.js';

const SOAK_DURATION = __ENV.SOAK_DURATION || '4h';

export const options = {
  scenarios: soakScenario(undefined, SOAK_DURATION),
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1000'],
    'http_req_duration{soak_phase:warmup}': ['p(95)<1000'],
    'http_req_duration{soak_phase:final}': ['p(95)<1100'],
  },
  tags: { test_type: 'soak' },
};

export default function () {
  const headers = getAuthHeaders();
  const elapsedRatio = (Date.now() - __ENV.K6_START_TIME) / parseDurationMs(SOAK_DURATION);
  const phase = elapsedRatio > 0.8 ? 'final' : elapsedRatio < 0.2 ? 'warmup' : 'steady';
  const tags = { soak_phase: phase };

  get('SoakList', 'products', `${BASE_URL}/api/products`, { headers, tags });
  get('SoakDetail', 'products', `${BASE_URL}/api/products/${randomProduct().id}`, { headers, tags });
  post('SoakCart', 'cart', `${BASE_URL}/api/cart`, randomCart(), { headers, tags });

  sleep(2);
}

function parseDurationMs(s) {
  const m = s.match(/(\d+)([hms])/);
  if (!m) return 60_000;
  const n = Number(m[1]);
  return n * (m[2] === 'h' ? 3600_000 : m[2] === 'm' ? 60_000 : 1000);
}

export const handleSummary = buildSummary('soak');
