import exec from 'k6/execution';

function hex(bytes) {
  let s = '';
  for (let i = 0; i < bytes; i++) s += Math.floor(Math.random() * 256).toString(16).padStart(2, '0');
  return s;
}

export function traceparent() {
  const traceId = hex(16);
  const spanId = hex(8);
  return `00-${traceId}-${spanId}-01`;
}

export function runId() {
  return __ENV.RUN_ID || `${__ENV.TEST_TYPE || 'run'}-${exec.test.startTime || Date.now()}`;
}
