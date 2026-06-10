#!/usr/bin/env node
// API mock self-contained pra que a suite rode out of the box.
//
// Modelo de latência:
//   - Cada endpoint tem uma latência-base amostrada de uma distribuição log-normal
//     (realista pra serviços HTTP: maioria rápida, cauda longa).
//   - Concorrência acima de uma capacidade por endpoint adiciona penalidade de
//     queueing (estilo M/M/c).
//   - Uma fração aleatória pequena de requests recebe 5xx ou stall longo.
//
// Todos os botões são ajustáveis por env, então cenários de chaos só mexem em env vars.

import http from 'node:http';
import { performance } from 'node:perf_hooks';

const PORT = Number(process.env.PORT || 8080);
const FAIL_RATE = Number(process.env.MOCK_FAIL_RATE || 0.005);
const STALL_RATE = Number(process.env.MOCK_STALL_RATE || 0.001);

const ENDPOINTS = {
  'GET /api/products': { mean: 80, stddev: 30, capacity: 200, p99tail: 600 },
  'GET /api/products/:id': { mean: 50, stddev: 20, capacity: 300, p99tail: 400 },
  'POST /api/cart': { mean: 120, stddev: 50, capacity: 150, p99tail: 800 },
  'POST /api/checkout': { mean: 600, stddev: 250, capacity: 60, p99tail: 2500 },
  'POST /auth/login': { mean: 90, stddev: 40, capacity: 200, p99tail: 500 },
};

const inflight = new Map();
for (const k of Object.keys(ENDPOINTS)) inflight.set(k, 0);

const products = Array.from({ length: 500 }, (_, i) => ({
  id: `prod-${i.toString().padStart(4, '0')}`,
  name: `Product ${i}`,
  price: Math.round((5 + Math.random() * 495) * 100) / 100,
  category: ['electronics', 'apparel', 'books', 'home'][i % 4],
}));

function logNormal(meanMs, stddevMs) {
  const u1 = Math.random() || 1e-9;
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const mu = Math.log((meanMs * meanMs) / Math.sqrt(stddevMs * stddevMs + meanMs * meanMs));
  const sigma = Math.sqrt(Math.log(1 + (stddevMs * stddevMs) / (meanMs * meanMs)));
  return Math.max(1, Math.exp(mu + sigma * z));
}

function queueingPenalty(routeKey) {
  const cfg = ENDPOINTS[routeKey];
  if (!cfg) return 0;
  const n = inflight.get(routeKey) || 0;
  if (n <= cfg.capacity) return 0;
  const overload = (n - cfg.capacity) / cfg.capacity;
  return cfg.mean * overload * overload;
}

function matchRoute(method, pathname) {
  for (const key of Object.keys(ENDPOINTS)) {
    const [m, pattern] = key.split(' ');
    if (m !== method) continue;
    if (pattern === pathname) return key;
    const re = new RegExp('^' + pattern.replace(/:[^/]+/g, '[^/]+') + '$');
    if (re.test(pathname)) return key;
  }
  return null;
}

function sendJson(res, status, body, latencyMs) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Mock-Latency-Ms', String(Math.round(latencyMs)));
  res.end(JSON.stringify(body));
}

async function handle(req, res) {
  const t0 = performance.now();
  const url = new URL(req.url, `http://${req.headers.host}`);
  const route = matchRoute(req.method, url.pathname);

  if (!route) {
    sendJson(res, 404, { error: 'não encontrado' }, 0);
    return;
  }

  inflight.set(route, (inflight.get(route) || 0) + 1);
  const cfg = ENDPOINTS[route];
  const base = logNormal(cfg.mean, cfg.stddev);
  const longTail = Math.random() < 0.01 ? cfg.p99tail * (0.5 + Math.random()) : 0;
  const queue = queueingPenalty(route);
  const latency = base + longTail + queue;

  try {
    await sleep(latency);

    if (Math.random() < STALL_RATE) {
      await sleep(5000);
    }
    if (Math.random() < FAIL_RATE) {
      sendJson(res, 503, { error: 'falha simulada' }, performance.now() - t0);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/products') {
      sendJson(res, 200, { data: products.slice(0, 50) }, performance.now() - t0);
      return;
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/products/')) {
      const id = url.pathname.split('/').pop();
      const p = products.find((p) => p.id === id);
      if (!p) sendJson(res, 404, { error: 'não encontrado' }, performance.now() - t0);
      else sendJson(res, 200, p, performance.now() - t0);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/auth/login') {
      sendJson(
        res,
        200,
        { token: 'mock-' + Math.random().toString(36).slice(2), expires_in: 1800 },
        performance.now() - t0,
      );
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/cart') {
      const body = await readBody(req);
      sendJson(
        res,
        201,
        { id: 'cart-' + Math.random().toString(36).slice(2), total: body.total || 0 },
        performance.now() - t0,
      );
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/checkout') {
      sendJson(
        res,
        200,
        {
          orderId: 'ord-' + Math.random().toString(36).slice(2),
          total: Math.round((20 + Math.random() * 480) * 100) / 100,
        },
        performance.now() - t0,
      );
      return;
    }

    sendJson(res, 404, { error: 'não encontrado' }, performance.now() - t0);
  } finally {
    inflight.set(route, Math.max(0, (inflight.get(route) || 1) - 1));
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    let buf = '';
    req.on('data', (c) => (buf += c));
    req.on('end', () => {
      try { resolve(JSON.parse(buf || '{}')); } catch { resolve({}); }
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(e);
    sendJson(res, 500, { error: 'erro interno' }, 0);
  });
});

server.listen(PORT, () => {
  console.log(`Mock target ouvindo em http://localhost:${PORT}`);
  console.log(`  fail_rate=${FAIL_RATE}  stall_rate=${STALL_RATE}`);
});
