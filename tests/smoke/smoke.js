import { sleep } from 'k6';
import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { get, assertOk } from '../../lib/http.js';
import { smokeScenario } from '../../config/scenarios.js';
import { buildSummary } from '../../lib/reporting.js';
import { SLO_REGISTRY } from '../../lib/slo.js';

export const options = {
  scenarios: smokeScenario,
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    'http_req_duration{endpoint:products}': ['p(99)<800'],
    checks: ['rate>0.99'],
  },
  tags: { test_type: 'smoke' },
};

export function setup() {
  return { startedAt: Date.now() };
}

export default function () {
  const headers = getAuthHeaders();

  const products = get('GetProducts', 'products', `${BASE_URL}/api/products`, { headers });
  assertOk(products, 'products');
  SLO_REGISTRY.products.observe(products);

  if (products.status === 200) {
    const items = products.json('data') || [];
    if (items.length > 0) {
      const detail = get(
        'GetProductDetail',
        'products',
        `${BASE_URL}/api/products/${items[0].id}`,
        { headers },
      );
      assertOk(detail, 'product-detail');
      SLO_REGISTRY.products.observe(detail);
    }
  }

  sleep(1);
}

export const handleSummary = buildSummary('smoke');
