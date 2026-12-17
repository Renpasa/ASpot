import request from 'supertest';
import app from '../app';
import { MetricsRegistry } from '../metrics';

describe('MetricsRegistry', () => {
  it('renders app_up, uptime, counters, and histogram buckets', () => {
    const registry = new MetricsRegistry();
    registry.record('GET', '/api/spots', 200, 0.003);
    registry.record('GET', '/api/spots', 200, 0.04);
    registry.record('POST', '/api/spots', 201, 0.12);

    const output = registry.render();

    expect(output).toContain('app_up 1');
    expect(output).toContain('process_uptime_seconds');
    expect(output).toContain('http_requests_total{method="GET",route="/api/spots",status="200"} 2');
    expect(output).toContain('http_requests_total{method="POST",route="/api/spots",status="201"} 1');
    expect(output).toContain('http_request_duration_seconds_bucket{route="/api/spots",le="0.005"} 1');
    expect(output).toContain('http_request_duration_seconds_bucket{route="/api/spots",le="0.05"} 2');
    expect(output).toContain('http_request_duration_seconds_bucket{route="/api/spots",le="+Inf"} 3');
    expect(output).toContain('http_request_duration_seconds_count{route="/api/spots"} 3');
  });
});

describe('GET /metrics', () => {
  it('serves Prometheus text and counts the health route', async () => {
    await request(app).get('/health').expect(200);

    const response = await request(app).get('/metrics').expect(200);

    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('app_up 1');
    expect(response.text).toContain('http_requests_total{method="GET",route="/health",status="200"}');
  });
});
