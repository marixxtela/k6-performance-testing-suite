import http from 'k6/http';
import { Trend, Counter, Rate } from 'k6/metrics';
import { check } from 'k6';
import { traceparent } from './correlation.js';

const latencyByEndpoint = new Trend('endpoint_latency_ms', true);
const bytesIn = new Counter('endpoint_bytes_in');
const bytesOut = new Counter('endpoint_bytes_out');
const businessErrors = new Rate('business_error_rate');
const slowResponses = new Counter('slow_responses');

const SLOW_THRESHOLD_MS = Number(__ENV.SLOW_THRESHOLD_MS || 1500);

function instrument(name, endpoint, fn, expectStatus = [200, 201, 204]) {
  const start = Date.now();
  const params = {
    tags: {
      name,
      endpoint,
      env: __ENV.ENV || 'dev',
      release: __ENV.RELEASE || 'local',
    },
    headers: {
      traceparent: traceparent(),
    },
  };

  const res = fn(params);
  const duration = Date.now() - start;

  latencyByEndpoint.add(duration, { endpoint, name });
  bytesIn.add(res.body ? res.body.length : 0, { endpoint });
  if (res.request && res.request.body) bytesOut.add(res.request.body.length, { endpoint });

  const expected = Array.isArray(expectStatus) ? expectStatus : [expectStatus];
  const semanticOk = expected.includes(res.status);
  businessErrors.add(!semanticOk, { endpoint });
  if (duration > SLOW_THRESHOLD_MS) slowResponses.add(1, { endpoint, name });

  return res;
}

export function get(name, endpoint, url, extraParams = {}, expectStatus) {
  return instrument(name, endpoint, (p) => http.get(url, { ...p, ...extraParams, headers: { ...p.headers, ...(extraParams.headers || {}) } }), expectStatus);
}

export function post(name, endpoint, url, body, extraParams = {}, expectStatus) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return instrument(
    name,
    endpoint,
    (p) =>
      http.post(url, payload, {
        ...p,
        ...extraParams,
        headers: { 'Content-Type': 'application/json', ...p.headers, ...(extraParams.headers || {}) },
      }),
    expectStatus,
  );
}

export function put(name, endpoint, url, body, extraParams = {}, expectStatus) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return instrument(
    name,
    endpoint,
    (p) =>
      http.put(url, payload, {
        ...p,
        ...extraParams,
        headers: { 'Content-Type': 'application/json', ...p.headers, ...(extraParams.headers || {}) },
      }),
    expectStatus,
  );
}

export function del(name, endpoint, url, extraParams = {}, expectStatus = [200, 204]) {
  return instrument(name, endpoint, (p) => http.del(url, null, { ...p, ...extraParams, headers: { ...p.headers, ...(extraParams.headers || {}) } }), expectStatus);
}

export function assertOk(res, name) {
  return check(res, {
    [`${name} status 2xx`]: (r) => r.status >= 200 && r.status < 300,
    [`${name} has body`]: (r) => r.body && r.body.length > 0,
  });
}
