import { Trend, Counter, Rate, Gauge } from 'k6/metrics';

export const revenuePerSecond = new Trend('business_revenue_per_iteration');
export const checkoutsCompleted = new Counter('business_checkouts_completed');
export const checkoutsAbandoned = new Counter('business_checkouts_abandoned');
export const conversionRate = new Rate('business_conversion_rate');
export const cartValue = new Trend('business_cart_value');
export const productsViewed = new Counter('business_products_viewed');
export const activeSessions = new Gauge('business_active_sessions');

export const cacheHitRate = new Rate('infra_cache_hit_rate');
export const dbLatency = new Trend('infra_db_query_ms', true);
export const queueDepth = new Gauge('infra_queue_depth');

export const apdexSatisfied = new Counter('apdex_satisfied');
export const apdexTolerating = new Counter('apdex_tolerating');
export const apdexFrustrated = new Counter('apdex_frustrated');

export function recordApdex(durationMs, targetMs = 500) {
  if (durationMs <= targetMs) apdexSatisfied.add(1);
  else if (durationMs <= 4 * targetMs) apdexTolerating.add(1);
  else apdexFrustrated.add(1);
}
