import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { get, post } from '../../lib/http.js';
import { stressScenario } from '../../config/scenarios.js';
import { buildSummary } from '../../lib/reporting.js';
import { randomCart, randomProduct } from '../../lib/data.js';

export const options = {
  scenarios: stressScenario(),
  thresholds: {
    http_req_failed: ['rate<0.10'],
    http_req_duration: ['p(95)<3000'],
    http_reqs: ['count>50000'],
  },
  tags: { test_type: 'stress' },
};

export default function () {
  const headers = getAuthHeaders();
  const product = randomProduct();

  get('ListProducts', 'products', `${BASE_URL}/api/products`, { headers });
  get('ProductDetail', 'products', `${BASE_URL}/api/products/${product.id}`, { headers });
  post('CreateCart', 'cart', `${BASE_URL}/api/cart`, randomCart(), { headers });
}

export const handleSummary = buildSummary('stress');
