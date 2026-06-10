export function mean(arr) {
  if (arr.length === 0) return 0;
  let s = 0;
  for (const v of arr) s += v;
  return s / arr.length;
}

export function variance(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  let s = 0;
  for (const v of arr) s += (v - m) * (v - m);
  return s / (arr.length - 1);
}

export function stddev(arr) {
  return Math.sqrt(variance(arr));
}

export function percentile(sortedAsc, p) {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (p / 100) * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

export function sortedAsc(arr) {
  return [...arr].sort((a, b) => a - b);
}

/**
 * Teste t de Welch para variâncias desiguais. Retorna a estatística t e o p-valor
 * bicaudal aproximado. Tamanhos de amostra podem diferir. Robusto a amostras
 * heterocedásticas — exatamente o caso entre runs.
 */
export function welchTTest(a, b) {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) return { t: 0, df: 0, p: 1, significant: false };
  const m1 = mean(a);
  const m2 = mean(b);
  const v1 = variance(a);
  const v2 = variance(b);
  const se = Math.sqrt(v1 / n1 + v2 / n2);
  if (se === 0) return { t: 0, df: 0, p: 1, significant: false };
  const t = (m1 - m2) / se;
  const num = (v1 / n1 + v2 / n2) ** 2;
  const den = (v1 * v1) / (n1 * n1 * (n1 - 1)) + (v2 * v2) / (n2 * n2 * (n2 - 1));
  const df = den === 0 ? n1 + n2 - 2 : num / den;
  const p = 2 * (1 - studentTCdf(Math.abs(t), df));
  return { t, df, p, significant: p < 0.05, mean1: m1, mean2: m2 };
}

/**
 * CDF do t de Student via integração numérica da cauda beta simétrica.
 * Preciso o suficiente para p-valores em [1e-6, 1] — bom para gates de regressão.
 */
function studentTCdf(t, df) {
  const x = df / (t * t + df);
  return 1 - 0.5 * regularizedIncompleteBeta(x, df / 2, 0.5);
}

function regularizedIncompleteBeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbeta = logGamma(a) + logGamma(b) - logGamma(a + b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lbeta) / a;
  return front * continuedFractionBeta(x, a, b);
}

function continuedFractionBeta(x, a, b) {
  const maxIter = 200;
  const eps = 1e-12;
  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < eps) d = eps;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < eps) d = eps;
    c = 1 + aa / c;
    if (Math.abs(c) < eps) c = eps;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < eps) d = eps;
    c = 1 + aa / c;
    if (Math.abs(c) < eps) c = eps;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-10) return h;
  }
  return h;
}

function logGamma(z) {
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Tamanho de efeito Cohen's d. Útil quando o p-valor é significante mas o
 * delta real é minúsculo — queremos um gate que ignore diferenças triviais.
 *   |d| < 0.2  trivial
 *   |d| < 0.5  pequeno
 *   |d| < 0.8  médio
 *   |d| ≥ 0.8  grande
 */
export function cohensD(a, b) {
  const n1 = a.length;
  const n2 = b.length;
  const m1 = mean(a);
  const m2 = mean(b);
  const v1 = variance(a);
  const v2 = variance(b);
  const pooled = Math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2));
  if (pooled === 0) return 0;
  return (m1 - m2) / pooled;
}

/**
 * EWMA — média móvel ponderada exponencial. Retorna a série suavizada.
 * Útil pra visualizar tendência separada do ruído cru.
 */
export function ewma(series, alpha = 0.1) {
  if (series.length === 0) return [];
  const out = [series[0]];
  for (let i = 1; i < series.length; i++) out.push(alpha * series[i] + (1 - alpha) * out[i - 1]);
  return out;
}

/**
 * CUSUM (Page 1954). Retorna a sequência das somas cumulativas e os índices
 * dos change points detectados (sinal excede h * sigma).
 *   k: folga (típico: 0.5 * shift esperado em unidades de sigma)
 *   h: intervalo de decisão (típico: 4-5 * sigma)
 */
export function cusum(series, { k = 0.5, h = 5 } = {}) {
  const mu = mean(series);
  const sigma = stddev(series) || 1;
  const upper = [0];
  const lower = [0];
  const alarms = [];
  for (let i = 0; i < series.length; i++) {
    const z = (series[i] - mu) / sigma;
    upper.push(Math.max(0, upper[i] + z - k));
    lower.push(Math.min(0, lower[i] + z + k));
    if (upper[i + 1] > h || lower[i + 1] < -h) alarms.push(i);
  }
  return { upper: upper.slice(1), lower: lower.slice(1), alarms, mu, sigma };
}
