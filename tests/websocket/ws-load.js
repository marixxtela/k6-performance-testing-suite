import ws from 'k6/ws';
import { check } from 'k6';
import { Trend, Counter } from 'k6/metrics';
import { getAuthHeaders } from '../../lib/auth.js';

const WS_URL = __ENV.WS_URL || 'ws://localhost:8080/ws';
const messageLatency = new Trend('ws_message_latency_ms', true);
const messagesReceived = new Counter('ws_messages_received');

export const options = {
  scenarios: {
    websocket_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 100 },
        { duration: '5m', target: 100 },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: {
    ws_session_duration: ['p(95)<10000'],
    ws_message_latency_ms: ['p(95)<200', 'p(99)<500'],
    ws_messages_received: ['count>10000'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const headers = getAuthHeaders();

  const res = ws.connect(WS_URL, { headers }, (socket) => {
    let lastSent = 0;

    socket.on('open', () => {
      socket.send(JSON.stringify({ type: 'subscribe', channel: 'orders' }));
      socket.setInterval(() => {
        lastSent = Date.now();
        socket.send(JSON.stringify({ type: 'ping', t: lastSent }));
      }, 1000);
    });

    socket.on('message', (data) => {
      messagesReceived.add(1);
      try {
        const msg = JSON.parse(data);
        if (msg.type === 'pong' && msg.t) messageLatency.add(Date.now() - msg.t);
      } catch {}
    });

    socket.setTimeout(() => socket.close(), 30_000);
  });

  check(res, { 'ws handshake 101': (r) => r && r.status === 101 });
}
