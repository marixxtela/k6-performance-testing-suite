import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { get } from '../../lib/http.js';
import { spikeScenario } from '../../config/scenarios.js';
import { buildSummary } from '../../lib/reporting.js';
import { popularProduct } from '../../lib/data.js';

export const options = {
  scenarios: spikeScenario(),
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<3000'],
    http_reqs: ['count>10000'],
  },
  tags: { test_type: 'spike' },
};

export default function () {
  const headers = getAuthHeaders();
  const p = popularProduct();
  get('SpikeRead', 'products', `${BASE_URL}/api/products/${p.id}`, { headers });
}

export const handleSummary = buildSummary('spike');
