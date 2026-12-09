import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({
  root,
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
  logLevel: 'error',
});

const discovery = await server.ssrLoadModule('/src/discovery/ordering.ts');

test.after(async () => {
  await server.close();
});

const post = (id, lat, lng) => ({ id, lat, lng });
const ids = (posts) => posts.map((entry) => entry.id ?? entry.spot.id);

test('Nearby is nearest-first and breaks equal-distance ties by post ID', () => {
  const posts = [
    post(4, 0, 0.02),
    post(9, 0, 0),
    post(3, 0, 0),
    post(2, 1, 0),
  ];
  const ranked = discovery.orderNearby(posts, { lat: 0, lng: 0 });

  assert.deepEqual(
    ranked.map((entry) => entry.spot.id),
    [3, 9, 4, 2],
  );
  assert.ok(ranked[0].distanceKm < 0.01);
  assert.ok(Math.abs(ranked[2].distanceKm - 2.224) < 0.05);
  assert.ok(ranked[3].distanceKm > 111);
});

test('a counterfactual viewer changes Nearby order without mutating input', () => {
  const posts = [post(1, 0, 0), post(2, 1, 1)];
  const snapshot = structuredClone(posts);

  const fromA = discovery.orderNearby(posts, { lat: 0, lng: 0 });
  const fromB = discovery.orderNearby(posts, { lat: 1, lng: 1 });

  assert.deepEqual(fromA.map((entry) => entry.spot.id), [1, 2]);
  assert.deepEqual(fromB.map((entry) => entry.spot.id), [2, 1]);
  assert.deepEqual(posts, snapshot);
});

test('posts without coordinates are not Nearby candidates and sit in the unknown bucket', () => {
  const posts = [post(1, 10, 20), post(2, null, 20), post(3, 10, null), post(4, null, null)];

  const nearby = discovery.orderNearby(posts, { lat: 10, lng: 20 });
  assert.deepEqual(nearby.map((entry) => entry.spot.id), [1]);

  const inspired = discovery.orderInspiration(posts, 7);
  assert.deepEqual(inspired.map((entry) => entry.id).sort((a, b) => a - b), [1, 2, 3, 4]);
  for (const unknown of [2, 3, 4]) {
    assert.ok(inspired.some((entry) => entry.id === unknown));
    assert.equal(discovery.bucketKeyFor(posts.find((entry) => entry.id === unknown)), discovery.UNKNOWN_LOCATION_KEY);
  }
});

test('Inspiration interleaves distinct populated buckets and includes the unknown bucket', () => {
  const posts = [
    post(1, 10.1, 20.1),
    post(2, 10.2, 20.2),
    post(3, 10.7, 20.1),
    post(4, 10.8, 20.2),
    post(5, null, null),
  ];
  const ordered = discovery.orderInspiration(posts, 123);
  assert.equal(ordered.length, posts.length);
  assert.equal(new Set(ordered.map((entry) => entry.id)).size, posts.length);

  const firstPass = ordered.slice(0, 3);
  const firstKeys = new Set(firstPass.map((entry) => discovery.bucketKeyFor(entry)));
  assert.equal(firstKeys.size, 3);
  assert.ok(firstKeys.has(discovery.UNKNOWN_LOCATION_KEY));
});

test('same seed and frozen IDs reproduce the exact order with no duplicates or skips', () => {
  const posts = [
    post(1, 10.1, 20.1),
    post(2, 10.2, 20.2),
    post(3, 10.7, 20.1),
    post(4, 10.8, 20.2),
    post(5, null, null),
    post(6, -5.1, 3.2),
    post(7, -5.2, 3.3),
    post(8, null, null),
  ];
  const snapshot = structuredClone(posts);
  const first = discovery.orderInspiration(posts, 'session-alpha');
  const second = discovery.orderInspiration(posts, 'session-alpha');

  assert.deepEqual(first, second);
  assert.equal(first.length, posts.length);
  assert.equal(new Set(first.map((entry) => entry.id)).size, posts.length);
  assert.deepEqual(posts, snapshot);
});

test('refresh with a new seed may change order, but load does not silently reshuffle', () => {
  const posts = [
    post(1, 10.1, 20.1),
    post(2, 10.2, 20.2),
    post(3, 10.7, 20.1),
    post(4, 10.8, 20.2),
    post(5, -5.1, 3.2),
    post(6, -5.2, 3.3),
    post(7, null, null),
    post(8, null, null),
  ];

  const pageLoad = discovery.orderInspiration(posts, 20261209);
  for (let reload = 0; reload < 5; reload += 1) {
    assert.deepEqual(discovery.orderInspiration(posts, 20261209), pageLoad);
  }

  let changed = false;
  for (let seed = 1; seed <= 40 && !changed; seed += 1) {
    const refreshed = discovery.orderInspiration(posts, seed);
    changed = JSON.stringify(refreshed) !== JSON.stringify(pageLoad);
  }
  assert.equal(changed, true);
});

test('viewer coordinates are rounded in memory and ordering touches no network, storage or log', () => {
  const calls = [];
  const original = {
    fetch: globalThis.fetch,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    log: console.log,
    warn: console.warn,
    error: console.error,
  };

  try {
    globalThis.fetch = (...args) => {
      calls.push(['fetch', args]);
      throw new Error('network must not be used by ordering');
    };
    globalThis.localStorage = new Proxy(
      {},
      {
        get(_target, key) {
          calls.push(['localStorage', key]);
          return () => undefined;
        },
      },
    );
    globalThis.sessionStorage = new Proxy(
      {},
      {
        get(_target, key) {
          calls.push(['sessionStorage', key]);
          return () => undefined;
        },
      },
    );
    console.log = (...args) => calls.push(['log', args]);
    console.warn = (...args) => calls.push(['warn', args]);
    console.error = (...args) => calls.push(['error', args]);

    const raw = { lat: 12.3456, lng: -45.6789 };
    const rounded = discovery.roundViewerCoords(raw);
    assert.deepEqual(rounded, { lat: 12.35, lng: -45.68 });
    assert.deepEqual(raw, { lat: 12.3456, lng: -45.6789 });

    discovery.orderNearby([post(1, 12.34, -45.67)], rounded);
    discovery.orderInspiration([post(1, 12.34, -45.67), post(2, null, null)], 1);
    discovery.buildAreaAnchors([post(1, 12.34, -45.67)]);

    assert.deepEqual(calls, []);
  } finally {
    globalThis.fetch = original.fetch;
    globalThis.localStorage = original.localStorage;
    globalThis.sessionStorage = original.sessionStorage;
    console.log = original.log;
    console.warn = original.warn;
    console.error = original.error;
  }
});
