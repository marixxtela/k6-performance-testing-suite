import { Rate, Trend } from 'k6/metrics';

const goodLatency = new Rate('slo_good_latency');
const goodAvailability = new Rate('slo_good_availability');
const errorBudgetBurn = new Trend('slo_error_budget_burn');

export class SLO {
  constructor({ name, latencyTargetMs, availabilityTarget, windowDays = 30 }) {
    this.name = name;
    this.latencyTargetMs = latencyTargetMs;
    this.availabilityTarget = availabilityTarget;
    this.windowDays = windowDays;
    this.errorBudget = 1 - availabilityTarget;
  }

  observe(res) {
    const okStatus = res.status >= 200 && res.status < 500;
    const okLatency = res.timings.duration <= this.latencyTargetMs;
    goodAvailability.add(okStatus, { slo: this.name });
    goodLatency.add(okLatency, { slo: this.name });
    return okStatus && okLatency;
  }

  recordBurn(currentErrorRate) {
    if (this.errorBudget <= 0) return;
    const burnRate = currentErrorRate / this.errorBudget;
    errorBudgetBurn.add(burnRate, { slo: this.name });
  }
}

// Registro central — instâncias compartilhadas usadas por todos os cenários.
export const SLO_REGISTRY = {
  products: new SLO({ name: 'products', latencyTargetMs: 300, availabilityTarget: 0.9995 }),
  checkout: new SLO({ name: 'checkout', latencyTargetMs: 1200, availabilityTarget: 0.999 }),
  auth: new SLO({ name: 'auth', latencyTargetMs: 500, availabilityTarget: 0.9999 }),
};
