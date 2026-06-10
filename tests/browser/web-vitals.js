import { browser } from 'k6/browser';
import { check } from 'k6';
import { Trend } from 'k6/metrics';

const lcp = new Trend('web_vital_lcp_ms', true);
const fid = new Trend('web_vital_fid_ms', true);
const cls = new Trend('web_vital_cls', false);
const ttfb = new Trend('web_vital_ttfb_ms', true);
const fcp = new Trend('web_vital_fcp_ms', true);

const BASE = __ENV.BASE_URL || 'http://localhost:8080';

export const options = {
  scenarios: {
    web_vitals: {
      executor: 'shared-iterations',
      vus: 3,
      iterations: 30,
      options: { browser: { type: 'chromium' } },
    },
  },
  thresholds: {
    'web_vital_lcp_ms': ['p(75)<2500'],
    'web_vital_fcp_ms': ['p(75)<1800'],
    'web_vital_ttfb_ms': ['p(75)<800'],
    'web_vital_cls': ['p(75)<0.1'],
    checks: ['rate>0.99'],
  },
};

export default async function () {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();

  try {
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });

    const metrics = await page.evaluate(() =>
      new Promise((resolve) => {
        const result = { lcp: null, fid: null, cls: 0, ttfb: null, fcp: null };
        try {
          const nav = performance.getEntriesByType('navigation')[0];
          if (nav) result.ttfb = nav.responseStart - nav.requestStart;
          new PerformanceObserver((list) => {
            const entries = list.getEntries();
            result.lcp = entries[entries.length - 1].startTime;
          }).observe({ type: 'largest-contentful-paint', buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.name === 'first-contentful-paint') result.fcp = entry.startTime;
            }
          }).observe({ type: 'paint', buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!entry.hadRecentInput) result.cls += entry.value;
            }
          }).observe({ type: 'layout-shift', buffered: true });
        } catch {}
        setTimeout(() => resolve(result), 3000);
      }),
    );

    if (metrics.lcp != null) lcp.add(metrics.lcp);
    if (metrics.fid != null) fid.add(metrics.fid);
    if (metrics.cls != null) cls.add(metrics.cls);
    if (metrics.ttfb != null) ttfb.add(metrics.ttfb);
    if (metrics.fcp != null) fcp.add(metrics.fcp);

    check(metrics, {
      'lcp under 2.5s': (m) => m.lcp == null || m.lcp < 2500,
      'cls under 0.1': (m) => m.cls == null || m.cls < 0.1,
      'ttfb under 800ms': (m) => m.ttfb == null || m.ttfb < 800,
    });
  } finally {
    await page.close();
    await ctx.close();
  }
}
