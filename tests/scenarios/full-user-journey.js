import { group } from 'k6';
import { BASE_URL, getAuthHeaders } from '../../lib/auth.js';
import { get, post, assertOk } from '../../lib/http.js';
import { thinkBrowse, thinkRead, thinkForm, thinkClick } from '../../lib/think-time.js';
import { popularProduct, randomCard, randomCart } from '../../lib/data.js';
import { buildSummary } from '../../lib/reporting.js';
import {
  conversionRate,
  checkoutsCompleted,
  checkoutsAbandoned,
  cartValue,
  revenuePerSecond,
  productsViewed,
  recordApdex,
} from '../../lib/metrics.js';
import { SLO_REGISTRY } from '../../lib/slo.js';

export const options = {
  scenarios: {
    journey: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 30 },
        { duration: '15m', target: 30 },
        { duration: '2m', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:products}': ['p(95)<400'],
    'http_req_duration{endpoint:cart}': ['p(95)<800'],
    'http_req_duration{endpoint:checkout}': ['p(95)<1500'],
    business_conversion_rate: ['rate>0.25'],
    business_checkouts_completed: ['count>500'],
  },
  tags: { test_type: 'journey' },
};

export default function () {
  const headers = getAuthHeaders();
  let purchased = false;
  const ABANDON_BROWSE = 0.2;
  const ABANDON_CART = 0.3;
  const ABANDON_CHECKOUT = 0.15;

  group('01 Land', () => {
    const home = get('Home', 'products', `${BASE_URL}/api/products?featured=true`, { headers });
    assertOk(home, 'home');
    recordApdex(home.timings.duration, 300);
    SLO_REGISTRY.products.observe(home);
    thinkBrowse();
  });

  if (Math.random() < ABANDON_BROWSE) {
    conversionRate.add(false);
    return;
  }

  let chosen;
  group('02 Browse', () => {
    const search = get('Search', 'products', `${BASE_URL}/api/products?q=${encodeURIComponent('shoes')}`, { headers });
    assertOk(search, 'search');
    productsViewed.add((search.json('data') || []).length);
    thinkBrowse();

    chosen = popularProduct();
    const detail = get('ProductDetail', 'products', `${BASE_URL}/api/products/${chosen.id}`, { headers });
    assertOk(detail, 'product-detail');
    SLO_REGISTRY.products.observe(detail);
    thinkRead();
  });

  group('03 Cart', () => {
    const cart = { ...randomCart(), items: [{ productId: chosen.id, quantity: 1, price: chosen.price }] };
    cartValue.add(cart.total);
    const created = post('AddToCart', 'cart', `${BASE_URL}/api/cart`, cart, { headers });
    assertOk(created, 'cart');
    thinkForm();
  });

  if (Math.random() < ABANDON_CART) {
    checkoutsAbandoned.add(1);
    conversionRate.add(false);
    return;
  }

  group('04 Checkout', () => {
    if (Math.random() < ABANDON_CHECKOUT) {
      checkoutsAbandoned.add(1);
      return;
    }
    const card = randomCard();
    thinkClick();
    const checkout = post(
      'Checkout',
      'checkout',
      `${BASE_URL}/api/checkout`,
      { paymentMethod: 'card', cardBrand: card.brand },
      { headers },
    );
    const ok = assertOk(checkout, 'checkout');
    recordApdex(checkout.timings.duration, 1200);
    SLO_REGISTRY.checkout.observe(checkout);
    if (ok) {
      purchased = true;
      checkoutsCompleted.add(1);
      revenuePerSecond.add(checkout.json('total') || chosen.price);
    } else {
      checkoutsAbandoned.add(1);
    }
  });

  conversionRate.add(purchased);
}

export const handleSummary = buildSummary('journey');
