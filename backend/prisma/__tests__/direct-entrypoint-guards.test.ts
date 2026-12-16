import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CONTEXT_FIXTURE_SECRET,
  SAFE_CONTAINER_ID,
  SAFE_FIXTURE_SECRET,
  SAFE_OWNER_ID,
  buildContextScenarioOutput,
  buildScenarioOutput,
} from '../fixtures/disposable-container-fixtures';

const SECRET = 'direct-entrypoint-test-secret-do-not-print';
const LOOPBACK_URL = `postgresql://journey:${SECRET}@127.0.0.1:55432/aspot_journey`;

const backendDir = path.resolve(__dirname, '../..');
const seedPresocialPath = path.resolve(__dirname, '../seed-presocial-compat.ts');
const verifierPath = path.resolve(__dirname, '../verify-social-journey.ts');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aspot-direct-guards-'));
const stubDir = path.join(tempRoot, 'bin');
const fixtureDir = path.join(tempRoot, 'fixtures');
const dockerLog = path.join(tempRoot, 'docker.log');
const prismaLog = path.join(tempRoot, 'prisma.log');
const moduleLog = path.join(tempRoot, 'modules.log');

fs.mkdirSync(stubDir);
fs.mkdirSync(fixtureDir);
fs.writeFileSync(dockerLog, '');
fs.writeFileSync(prismaLog, '');
fs.writeFileSync(moduleLog, '');

const localContextFile = path.join(fixtureDir, 'context-local-default.json');
fs.writeFileSync(localContextFile, buildContextScenarioOutput('local-unix', 'default'));

const fakeDocker = path.join(stubDir, 'docker');
fs.writeFileSync(fakeDocker, `#!/bin/sh
printf '%s\\n' "$*" >> "\${ASPOT_TEST_DOCKER_LOG:?}"
if [ -n "\${DOCKER_HOST:-}" ] || [ -n "\${DOCKER_CONTEXT:-}" ]; then
  printf '%s\\n' 'fake docker received inherited Docker selection environment' >&2
  exit 99
fi
case "$*" in
  'context inspect'*)
    /bin/cat "\${ASPOT_TEST_DOCKER_CONTEXT_FIXTURE:?}"
    exit 0
    ;;
esac
if [ "\${ASPOT_TEST_DOCKER_EXIT:-0}" -ne 0 ]; then
  printf '%s\\n' 'fake docker failure ${SAFE_FIXTURE_SECRET}' >&2
  exit "\${ASPOT_TEST_DOCKER_EXIT}"
fi
/bin/cat "\${ASPOT_TEST_DOCKER_FIXTURE:?}"
`);
fs.chmodSync(fakeDocker, 0o755);

const prismaObserverPath = path.join(tempRoot, 'observe-prisma.js');
fs.writeFileSync(prismaObserverPath, `'use strict';
const Module = require('node:module');
const fs = require('node:fs');
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === '@prisma/client' && process.env.ASPOT_TEST_PRISMA_LOG) {
    return {
      PrismaClient: class FakePrismaClient {
        constructor() {
          fs.appendFileSync(process.env.ASPOT_TEST_PRISMA_LOG, 'construct\\n');
        }
        async $queryRawUnsafe() {
          fs.appendFileSync(process.env.ASPOT_TEST_PRISMA_LOG, 'query\\n');
          throw new Error('unexpected Prisma query');
        }
        async $disconnect() {}
      },
    };
  }
  return originalLoad.apply(this, arguments);
};
`);

const moduleObserverPath = path.join(tempRoot, 'observe-modules.js');
fs.writeFileSync(moduleObserverPath, `'use strict';
const Module = require('node:module');
const fs = require('node:fs');
const originalLoad = Module._load;
const watched = new Set(['../src/app', '../src/db', '../app', '../db']);
Module._load = function(request, parent, isMain) {
  if (process.env.ASPOT_TEST_MODULE_LOG && typeof request === 'string') {
    if (
      watched.has(request)
      || request.endsWith('/src/app')
      || request.endsWith('/src/db')
      || request.endsWith('/src/app.ts')
      || request.endsWith('/src/db.ts')
    ) {
      fs.appendFileSync(process.env.ASPOT_TEST_MODULE_LOG, request + '\\n');
    }
  }
  return originalLoad.apply(this, arguments);
};
`);

afterAll(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

function fixtureFile(scenario: string): string {
  const file = path.join(fixtureDir, `${scenario}.json`);
  fs.writeFileSync(file, buildScenarioOutput(scenario));
  return file;
}

function resetLogs(): void {
  fs.writeFileSync(dockerLog, '');
  fs.writeFileSync(prismaLog, '');
  fs.writeFileSync(moduleLog, '');
}

function readLog(file: string): string[] {
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
}

function childEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    'DATABASE_URL',
    'ASPOT_CORE_JOURNEY_DISPOSABLE',
    'ASPOT_CORE_JOURNEY_OWNER_ID',
    'ASPOT_CORE_JOURNEY_CONTAINER_ID',
    'DOCKER_HOST',
    'DOCKER_CONTEXT',
    'DOCKER_TLS_VERIFY',
    'DOCKER_CERT_PATH',
    'DOCKER_CONFIG',
    'ASPOT_TEST_DOCKER_FIXTURE',
    'ASPOT_TEST_DOCKER_CONTEXT_FIXTURE',
    'ASPOT_TEST_DOCKER_EXIT',
    'ASPOT_TEST_DOCKER_CONTEXT_EXIT',
  ]) {
    delete env[key];
  }
  env.PATH = `${stubDir}:/usr/bin:/bin`;
  env.JWT_SECRET = 'test_secret';
  env.ASPOT_TEST_DOCKER_LOG = dockerLog;
  env.ASPOT_TEST_DOCKER_FIXTURE = fixtureFile('safe');
  env.ASPOT_TEST_DOCKER_CONTEXT_FIXTURE = localContextFile;
  env.ASPOT_TEST_PRISMA_LOG = prismaLog;
  env.ASPOT_TEST_MODULE_LOG = moduleLog;
  return { ...env, ...overrides };
}

function safeGuardEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return childEnv({
    DATABASE_URL: LOOPBACK_URL,
    ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
    ASPOT_CORE_JOURNEY_OWNER_ID: SAFE_OWNER_ID,
    ASPOT_CORE_JOURNEY_CONTAINER_ID: SAFE_CONTAINER_ID,
    ...overrides,
  });
}

function expectRefusalOutput(stderr: string, expected: string): void {
  expect(stderr).toContain('refusing to reset the database');
  expect(stderr).toContain(expected);
  expect(stderr).not.toContain(SECRET);
  expect(stderr).not.toContain(SAFE_FIXTURE_SECRET);
  expect(stderr).not.toContain(CONTEXT_FIXTURE_SECRET);
  expect(stderr).not.toContain('unexpected Prisma query');
}

describe('direct presocial seed and social verifier guard ordering', () => {
  test('direct presocial seed refuses missing opt-in before constructing Prisma', () => {
    resetLogs();
    const result = spawnSync(
      process.execPath,
      ['-r', prismaObserverPath, '-r', 'ts-node/register/transpile-only', seedPresocialPath],
      {
        cwd: backendDir,
        encoding: 'utf8',
        timeout: 20_000,
        env: childEnv(),
      },
    );

    expect(result.status).toBe(1);
    expectRefusalOutput(result.stderr, 'ASPOT_CORE_JOURNEY_DISPOSABLE=1');
    expect(readLog(prismaLog)).toEqual([]);
    expect(readLog(dockerLog)).toEqual([]);
  });

  test('direct presocial seed refuses non-local Docker selection before constructing Prisma', () => {
    resetLogs();
    const result = spawnSync(
      process.execPath,
      ['-r', prismaObserverPath, '-r', 'ts-node/register/transpile-only', seedPresocialPath],
      {
        cwd: backendDir,
        encoding: 'utf8',
        timeout: 20_000,
        env: safeGuardEnv({ DOCKER_HOST: 'tcp://10.0.0.2:2375' }),
      },
    );

    expect(result.status).toBe(1);
    expectRefusalOutput(result.stderr, 'local Unix');
    expect(readLog(prismaLog)).toEqual([]);
    expect(readLog(dockerLog)).toEqual([]);
  });

  test('direct presocial seed refuses failed container attestation before constructing Prisma', () => {
    resetLogs();
    const result = spawnSync(
      process.execPath,
      ['-r', prismaObserverPath, '-r', 'ts-node/register/transpile-only', seedPresocialPath],
      {
        cwd: backendDir,
        encoding: 'utf8',
        timeout: 20_000,
        env: safeGuardEnv({ ASPOT_TEST_DOCKER_FIXTURE: fixtureFile('foreign-image') }),
      },
    );

    expect(result.status).toBe(1);
    expectRefusalOutput(result.stderr, 'postgres');
    expect(readLog(prismaLog)).toEqual([]);
    expect(readLog(dockerLog)).toEqual([
      'context inspect',
      `--context default inspect --type=container ${SAFE_CONTAINER_ID}`,
    ]);
  });

  const modes = ['clean-empty', 'pre-social-compat'];

  test.each(modes)(
    'direct social verifier mode %s refuses missing opt-in before importing app or Prisma',
    (mode) => {
      resetLogs();
      const result = spawnSync(
        process.execPath,
        [
          '-r', prismaObserverPath,
          '-r', moduleObserverPath,
          '-r', 'ts-node/register/transpile-only',
          verifierPath,
          '--mode', mode,
        ],
        {
          cwd: backendDir,
          encoding: 'utf8',
          timeout: 20_000,
          env: childEnv(),
        },
      );

      expect(result.status).toBe(1);
      expectRefusalOutput(result.stderr, 'ASPOT_CORE_JOURNEY_DISPOSABLE=1');
      expect(readLog(moduleLog)).toEqual([]);
      expect(readLog(prismaLog)).toEqual([]);
      expect(readLog(dockerLog)).toEqual([]);
    },
  );

  test.each(modes)(
    'direct social verifier mode %s refuses non-local Docker selection before importing app or Prisma',
    (mode) => {
      resetLogs();
      const result = spawnSync(
        process.execPath,
        [
          '-r', prismaObserverPath,
          '-r', moduleObserverPath,
          '-r', 'ts-node/register/transpile-only',
          verifierPath,
          '--mode', mode,
        ],
        {
          cwd: backendDir,
          encoding: 'utf8',
          timeout: 20_000,
          env: safeGuardEnv({ DOCKER_HOST: 'tcp://10.0.0.2:2375' }),
        },
      );

      expect(result.status).toBe(1);
      expectRefusalOutput(result.stderr, 'local Unix');
      expect(readLog(moduleLog)).toEqual([]);
      expect(readLog(prismaLog)).toEqual([]);
      expect(readLog(dockerLog)).toEqual([]);
    },
  );
});
