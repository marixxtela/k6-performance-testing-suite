import { ENV } from '../config/environments.js';

export const defaultThresholds = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: [
    `p(95)<${ENV.slo.latencyP95Ms}`,
    `p(99)<${ENV.slo.latencyP99Ms}`,
  ],
  http_reqs: ['rate>10'],
  checks: ['rate>0.99'],
  business_error_rate: ['rate<0.01'],
  iteration_duration: ['p(95)<5000'],
};

export function perEndpoint(endpoint, p95, p99) {
  return {
    [`http_req_duration{endpoint:${endpoint}}`]: [`p(95)<${p95}`, `p(99)<${p99}`],
    [`http_req_failed{endpoint:${endpoint}}`]: ['rate<0.01'],
  };
}

export function mergeThresholds(...sets) {
  return Object.assign({}, ...sets);
}

export const sloThresholds = mergeThresholds(
  defaultThresholds,
  perEndpoint('products', 300, 600),
  perEndpoint('checkout', 1200, 2500),
  perEndpoint('auth', 500, 1000),
);
