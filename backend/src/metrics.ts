import type { NextFunction, Request, Response } from 'express';

// Minimal hand-rolled Prometheus exporter (no new dependency): RED-style
// metrics only — request counter by method/route/status, duration histogram
// per route template, process uptime, and an app_up gauge for scrapers.
const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

interface RouteStats {
  count: number;
  sumSeconds: number;
  buckets: number[];
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export class MetricsRegistry {
  private readonly startedAt = Date.now();
  private readonly requestCounters = new Map<string, number>();
  private readonly routeStats = new Map<string, RouteStats>();

  record(method: string, route: string, statusCode: number, durationSeconds: number): void {
    const counterKey = `${method}|${route}|${statusCode}`;
    this.requestCounters.set(counterKey, (this.requestCounters.get(counterKey) ?? 0) + 1);

    let stats = this.routeStats.get(route);
    if (!stats) {
      stats = { count: 0, sumSeconds: 0, buckets: DURATION_BUCKETS.map(() => 0) };
      this.routeStats.set(route, stats);
    }
    stats.count += 1;
    stats.sumSeconds += durationSeconds;
    DURATION_BUCKETS.forEach((bound, index) => {
      if (durationSeconds <= bound) stats.buckets[index] += 1;
    });
  }

  render(): string {
    const lines: string[] = [
      '# HELP app_up 1 when this process serves metrics',
      '# TYPE app_up gauge',
      'app_up 1',
      '# HELP process_uptime_seconds Process uptime in seconds',
      '# TYPE process_uptime_seconds gauge',
      `process_uptime_seconds ${((Date.now() - this.startedAt) / 1000).toFixed(3)}`,
      '# HELP http_requests_total Total HTTP requests by method, route template, and status',
      '# TYPE http_requests_total counter',
    ];

    for (const key of [...this.requestCounters.keys()].sort()) {
      const [method, route, status] = key.split('|');
      lines.push(
        `http_requests_total{method="${escapeLabel(method)}",route="${escapeLabel(route)}",status="${escapeLabel(status)}"} ${this.requestCounters.get(key)}`,
      );
    }

    lines.push(
      '# HELP http_request_duration_seconds HTTP request duration in seconds by route template',
      '# TYPE http_request_duration_seconds histogram',
    );
    for (const route of [...this.routeStats.keys()].sort()) {
      const stats = this.routeStats.get(route) as RouteStats;
      DURATION_BUCKETS.forEach((bound, index) => {
        lines.push(
          `http_request_duration_seconds_bucket{route="${escapeLabel(route)}",le="${bound}"} ${stats.buckets[index]}`,
        );
      });
      lines.push(
        `http_request_duration_seconds_bucket{route="${escapeLabel(route)}",le="+Inf"} ${stats.count}`,
        `http_request_duration_seconds_sum{route="${escapeLabel(route)}"} ${stats.sumSeconds.toFixed(6)}`,
        `http_request_duration_seconds_count{route="${escapeLabel(route)}"} ${stats.count}`,
      );
    }

    return `${lines.join('\n')}\n`;
  }
}

export const metricsRegistry = new MetricsRegistry();

function routeTemplate(req: Request): string {
  const routePath = (req as Request & { route?: { path?: string } }).route?.path;
  if (!routePath) return 'unmatched';
  const full = `${req.baseUrl ?? ''}${routePath}`;
  return full.length > 1 && full.endsWith('/') ? full.slice(0, -1) : full;
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const startedAt = Date.now();
  res.on('finish', () => {
    metricsRegistry.record(req.method, routeTemplate(req), res.statusCode, (Date.now() - startedAt) / 1000);
  });
  next();
}

export function metricsHandler(_req: Request, res: Response): void {
  res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.status(200).send(metricsRegistry.render());
}
