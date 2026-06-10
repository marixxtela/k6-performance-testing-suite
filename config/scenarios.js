import { ENV } from './environments.js';

export const smokeScenario = {
  smoke: {
    executor: 'constant-vus',
    vus: 1,
    duration: '1m',
    tags: { test_type: 'smoke' },
  },
};

export function loadScenario(targetVUs = ENV.concurrency.load) {
  return {
    load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: Math.floor(targetVUs / 2) },
        { duration: '5m', target: targetVUs },
        { duration: '10m', target: targetVUs },
        { duration: '2m', target: Math.floor(targetVUs * 1.5) },
        { duration: '5m', target: Math.floor(targetVUs * 1.5) },
        { duration: '3m', target: 0 },
      ],
      gracefulRampDown: '30s',
      tags: { test_type: 'load' },
    },
  };
}

export function stressScenario(maxVUs = ENV.concurrency.stress) {
  return {
    stress: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: Math.floor(maxVUs * 0.5),
      maxVUs,
      stages: [
        { duration: '5m', target: 100 },
        { duration: '5m', target: 200 },
        { duration: '5m', target: 400 },
        { duration: '5m', target: 800 },
        { duration: '5m', target: 1600 },
        { duration: '5m', target: 0 },
      ],
      tags: { test_type: 'stress' },
    },
  };
}

export function spikeScenario(peakVUs = ENV.concurrency.spike) {
  return {
    spike: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '30s', target: 10 },
        { duration: '10s', target: peakVUs },
        { duration: '1m', target: peakVUs },
        { duration: '10s', target: 10 },
        { duration: '30s', target: 10 },
      ],
      tags: { test_type: 'spike' },
    },
  };
}

export function soakScenario(vus = ENV.concurrency.soak, duration = '4h') {
  return {
    soak: {
      executor: 'constant-vus',
      vus,
      duration,
      tags: { test_type: 'soak' },
    },
  };
}
