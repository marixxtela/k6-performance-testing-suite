import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { post, assertOk } from '../../lib/http.js';
import { buildSummary } from '../../lib/reporting.js';
import { randomCart, randomCard } from '../../lib/data.js';
import { checkoutsCompleted, revenuePerSecond, recordApdex } from '../../lib/metrics.js';
import { SLO_REGISTRY } from '../../lib/slo.js';
import { thinkForm } from '../../lib/think-time.js';

export const options = {
  scenarios: {
    checkout_only: {
      executor: 'constant-arrival-rate',
      rate: 30,
      timeUnit: '1s',
      duration: '10m',
      preAllocatedVUs: 50,
      maxVUs: 200,
      tags: { test_type: 'load', flow: 'checkout' },
    },
  },
  thresholds: {
    'http_req_duration{endpoint:checkout}': ['p(95)<1200', 'p(99)<2500'],
    'http_req_failed{endpoint:checkout}': ['rate<0.005'],
    business_checkouts_completed: ['count>10000'],
  },
};

export default function () {
  const headers = getAuthHeaders();
  const cart = randomCart();
  const card = randomCard();

  post('CreateCart', 'cart', `${BASE_URL}/api/cart`, cart, { headers });
  thinkForm();

  const res = post(
    'Checkout',
    'checkout',
    `${BASE_URL}/api/checkout`,
    { paymentMethod: 'card', cardBrand: card.brand },
    { headers },
  );

  if (assertOk(res, 'checkout')) {
    checkoutsCompleted.add(1);
    revenuePerSecond.add(cart.total);
  }
  recordApdex(res.timings.duration, 1200);
  SLO_REGISTRY.checkout.observe(res);
}

export const handleSummary = buildSummary('checkout-load');
