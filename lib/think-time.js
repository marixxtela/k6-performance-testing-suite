import { sleep } from 'k6';

function logNormal(mean, stddev) {
  const u1 = Math.random();
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const mu = Math.log(mean * mean / Math.sqrt(stddev * stddev + mean * mean));
  const sigma = Math.sqrt(Math.log(1 + (stddev * stddev) / (mean * mean)));
  return Math.exp(mu + sigma * z);
}

export function thinkBrowse() {
  sleep(clamp(logNormal(2.5, 1.5), 0.5, 8));
}

export function thinkRead() {
  sleep(clamp(logNormal(6, 3), 1, 20));
}

export function thinkForm() {
  sleep(clamp(logNormal(4, 2), 1, 15));
}

export function thinkClick() {
  sleep(clamp(logNormal(0.4, 0.2), 0.1, 1.5));
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
