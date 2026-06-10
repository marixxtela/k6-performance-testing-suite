import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.2/index.js';

function junitReport(data) {
  const failures = [];
  const metrics = Object.entries(data.metrics);
  for (const [name, m] of metrics) {
    if (m.thresholds) {
      for (const [t, info] of Object.entries(m.thresholds)) {
        if (info.ok === false) failures.push({ metric: name, threshold: t });
      }
    }
  }
  const total = metrics.length;
  const failed = failures.length;
  const ts = new Date().toISOString();

  const cases = metrics
    .map(([name, m]) => {
      const thr = Object.entries(m.thresholds || {});
      if (thr.length === 0) return '';
      return thr
        .map(([t, info]) => {
          if (info.ok) return `    <testcase classname="k6.thresholds" name="${escape(name)} ${escape(t)}" />`;
          return `    <testcase classname="k6.thresholds" name="${escape(name)} ${escape(t)}"><failure message="threshold breached">${escape(t)}</failure></testcase>`;
        })
        .join('\n');
    })
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="k6" tests="${total}" failures="${failed}" timestamp="${ts}">
${cases}
  </testsuite>
</testsuites>`;
}

function escape(s) {
  return String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);
}

export function buildSummary(testName) {
  return (data) => ({
    [`reports/html/${testName}.html`]: htmlReport(data),
    [`reports/junit/${testName}.xml`]: junitReport(data),
    [`reports/raw/${testName}.summary.json`]: JSON.stringify(data, null, 2),
    stdout: textSummary(data, { indent: '  ', enableColors: true }),
  });
}
