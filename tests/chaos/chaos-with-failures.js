import http from 'k6/http';
import { sleep } from 'k6';
import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { get, post } from '../../lib/http.js';
import { buildSummary } from '../../lib/reporting.js';
import { randomCart } from '../../lib/data.js';

const TOXIPROXY = __ENV.TOXIPROXY_HOST || 'localhost:8474';

export const options = {
  scenarios: {
    chaos: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 30 },
        { duration: '5m', target: 30 },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.20'],
    http_req_duration: ['p(95)<5000'],
    checks: ['rate>0.80'],
  },
  tags: { test_type: 'chaos' },
};

export function setup() {
  injectToxic('latency', { latency: 800, jitter: 400 });
  injectToxic('slow_close', { delay: 200 });
  return { startedAt: Date.now() };
}

export function teardown() {
  removeToxic('latency');
  removeToxic('slow_close');
}

export default function () {
  const headers = getAuthHeaders();
  get('ChaosList', 'products', `${BASE_URL}/api/products`, { headers });
  post('ChaosCart', 'cart', `${BASE_URL}/api/cart`, randomCart(), { headers });
  sleep(1);
}

function injectToxic(name, attrs) {
  http.post(
    `http://${TOXIPROXY}/proxies/api/toxics`,
    JSON.stringify({
      name,
      type: name === 'latency' ? 'latency' : 'slow_close',
      stream: 'downstream',
      toxicity: 0.6,
      attributes: attrs,
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
}

function removeToxic(name) {
  http.del(`http://${TOXIPROXY}/proxies/api/toxics/${name}`);
}

export const handleSummary = buildSummary('chaos');
