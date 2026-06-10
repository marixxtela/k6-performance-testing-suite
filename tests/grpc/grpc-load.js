import grpc from 'k6/net/grpc';
import { check, sleep } from 'k6';

const client = new grpc.Client();
client.load(['../../proto'], 'shop.proto');

const HOST = __ENV.GRPC_HOST || 'localhost:50051';

export const options = {
  scenarios: {
    grpc_load: {
      executor: 'constant-arrival-rate',
      rate: 200,
      timeUnit: '1s',
      duration: '5m',
      preAllocatedVUs: 50,
      maxVUs: 200,
    },
  },
  thresholds: {
    grpc_req_duration: ['p(95)<200', 'p(99)<500'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  client.connect(HOST, { plaintext: true });
  const r = client.invoke('shop.Catalog/GetProduct', { id: 'prod-0001' });
  check(r, {
    'grpc OK': (res) => res && res.status === grpc.StatusOK,
    'has product': (res) => res && res.message && res.message.id,
  });
  client.close();
  sleep(0.1);
}
