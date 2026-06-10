import { group } from 'k6';
import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { get, post, assertOk } from '../../lib/http.js';
import { loadScenario } from '../../config/scenarios.js';
import { sloThresholds } from '../../lib/thresholds.js';
import { buildSummary } from '../../lib/reporting.js';
import { thinkBrowse, thinkForm, thinkClick } from '../../lib/think-time.js';
import { randomCart, popularProduct } from '../../lib/data.js';
import {
  revenuePerSecond,
  checkoutsCompleted,
  checkoutsAbandoned,
  conversionRate,
  cartValue,
  productsViewed,
  recordApdex,
} from '../../lib/metrics.js';
import { SLO_REGISTRY } from '../../lib/slo.js';

export const options = {
  scenarios: loadScenario(),
  thresholds: {
    ...sloThresholds,
    'http_req_duration{endpoint:products}': ['p(95)<400'],
    'http_req_duration{endpoint:checkout}': ['p(95)<1500'],
    'checks{group:::Browse}': ['rate>0.99'],
    'checks{group:::Checkout}': ['rate>0.98'],
    business_conversion_rate: ['rate>0.30'],
  },
  tags: { test_type: 'load' },
};

export default function () {
  const headers = getAuthHeaders();
  let bought = false;

  group('Browse', () => {
    const list = get('ListProducts', 'products', `${BASE_URL}/api/products`, { headers });
    assertOk(list, 'products');
    recordApdex(list.timings.duration, 300);
    SLO_REGISTRY.products.observe(list);
    productsViewed.add((list.json('data') || []).length);
    thinkBrowse();

    const popular = popularProduct();
    const detail = get(
      'ProductDetail',
      'products',
      `${BASE_URL}/api/products/${popular.id}`,
      { headers },
    );
    assertOk(detail, 'product-detail');
    recordApdex(detail.timings.duration, 300);
    SLO_REGISTRY.products.observe(detail);
    thinkBrowse();
  });

  group('Cart', () => {
    const cart = randomCart();
    cartValue.add(cart.total);

    const created = post('CreateCart', 'cart', `${BASE_URL}/api/cart`, cart, { headers });
    if (!assertOk(created, 'cart')) {
      checkoutsAbandoned.add(1);
      return;
    }
    thinkForm();
  });

  group('Checkout', () => {
    if (Math.random() < 0.4) {
      checkoutsAbandoned.add(1);
      return;
    }
    thinkClick();

    const checkout = post(
      'Checkout',
      'checkout',
      `${BASE_URL}/api/checkout`,
      { paymentMethod: 'card' },
      { headers },
    );
    const ok = assertOk(checkout, 'checkout');
    recordApdex(checkout.timings.duration, 1200);
    SLO_REGISTRY.checkout.observe(checkout);

    if (ok) {
      bought = true;
      checkoutsCompleted.add(1);
      revenuePerSecond.add(checkout.json('total') || 0);
    } else {
      checkoutsAbandoned.add(1);
    }
  });

  conversionRate.add(bought);
}

export const handleSummary = buildSummary('load');
