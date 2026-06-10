const environments = {
  dev: {
    baseUrl: 'http://localhost:8080',
    slo: { latencyP95Ms: 500, latencyP99Ms: 1200, availability: 0.99 },
    concurrency: { load: 50, stress: 200, spike: 500, soak: 30 },
  },
  staging: {
    baseUrl: 'https://staging-api.example.com',
    slo: { latencyP95Ms: 400, latencyP99Ms: 1000, availability: 0.999 },
    concurrency: { load: 200, stress: 800, spike: 2000, soak: 100 },
  },
  prod: {
    baseUrl: 'https://api.example.com',
    slo: { latencyP95Ms: 300, latencyP99Ms: 800, availability: 0.9995 },
    concurrency: { load: 100, stress: 400, spike: 1000, soak: 50 },
  },
};

const selected = __ENV.ENV || 'dev';
if (!environments[selected]) throw new Error(`ENV desconhecido: ${selected}`);
export const ENV = { name: selected, ...environments[selected] };
