import { check } from 'k6';

export function checkStatus(res, name, expected = 200) {
  return check(res, { [`${name} status ${expected}`]: (r) => r.status === expected });
}

export function checkJsonShape(res, name, shape) {
  return check(res, {
    [`${name} valid JSON`]: (r) => {
      try { r.json(); return true; } catch { return false; }
    },
    [`${name} has required keys`]: (r) => {
      const body = r.json();
      return shape.every((k) => k.split('.').reduce((o, p) => (o == null ? null : o[p]), body) !== undefined);
    },
  });
}

export function checkLatency(res, name, maxMs) {
  return check(res, { [`${name} under ${maxMs}ms`]: (r) => r.timings.duration < maxMs });
}

export function checkAll(res, name, expected, shape, maxMs) {
  const a = checkStatus(res, name, expected);
  const b = shape ? checkJsonShape(res, name, shape) : true;
  const c = maxMs ? checkLatency(res, name, maxMs) : true;
  return a && b && c;
}
