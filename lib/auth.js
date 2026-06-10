import http from 'k6/http';
import { check, fail } from 'k6';
import { SharedArray } from 'k6/data';
import { ENV } from '../config/environments.js';

export const BASE_URL = __ENV.BASE_URL || ENV.baseUrl;

const users = new SharedArray('users', () => {
  const pool = [];
  for (let i = 0; i < 200; i++) {
    pool.push({
      username: `perf-user-${i}`,
      password: `perf-pass-${i}`,
      tier: i % 10 === 0 ? 'premium' : 'standard',
    });
  }
  return pool;
});

// Cache de token por VU com TTL — evita relogar em toda iteração.
const tokenCache = new Map();

export function pickUser() {
  return users[Math.floor(Math.random() * users.length)];
}

export function login(user = pickUser()) {
  const cached = tokenCache.get(user.username);
  if (cached && cached.expiresAt > Date.now()) return cached.token;

  const res = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ username: user.username, password: user.password }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'Login', endpoint: 'auth' },
    },
  );

  const ok = check(res, {
    'login 200': (r) => r.status === 200,
    'login has token': (r) => !!r.json('token'),
  });

  if (!ok) fail(`login falhou para ${user.username}: ${res.status}`);

  const token = res.json('token');
  tokenCache.set(user.username, { token, expiresAt: Date.now() + 25 * 60 * 1000 });
  return token;
}

export function getAuthHeaders(user) {
  return {
    Authorization: `Bearer ${login(user)}`,
    'X-Test-Run-Id': __ENV.RUN_ID || 'local',
    'X-Test-Type': __ENV.TEST_TYPE || 'unspecified',
  };
}
