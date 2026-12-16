import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  assertCoreJourneyDatabaseTarget,
  assertCoreJourneyDisposableTarget,
  runCoreJourneySeed,
} from '../seed-core-journey';
import {
  CONTEXT_FIXTURE_SECRET,
  SAFE_CONTAINER_ID,
  SAFE_FIXTURE_SECRET,
  SAFE_OWNER_ID,
  buildContextScenarioOutput,
  buildScenarioOutput,
} from '../fixtures/disposable-container-fixtures';

const SECRET = 'seed-guard-test-secret-do-not-print';
const URL_PORT = '55432';
const LOOPBACK_URL = `postgresql://journey:${SECRET}@127.0.0.1:${URL_PORT}/aspot_journey`;

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aspot-seed-guard-'));
const stubDir = path.join(tempRoot, 'bin');
const fixtureDir = path.join(tempRoot, 'fixtures');
const noDockerPath = path.join(tempRoot, 'no-docker');
const dockerLog = path.join(tempRoot, 'docker.log');
const fakePath = `${stubDir}:/usr/bin:/bin`;

fs.mkdirSync(stubDir);
fs.mkdirSync(fixtureDir);
fs.mkdirSync(noDockerPath);
const localContextFile = path.join(fixtureDir, 'context-local-unix-default.json');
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
    if [ "\${ASPOT_TEST_DOCKER_CONTEXT_EXIT:-0}" -ne 0 ]; then
      printf '%s\\n' 'fake docker context failure ${SAFE_FIXTURE_SECRET}' >&2
      exit "\${ASPOT_TEST_DOCKER_CONTEXT_EXIT}"
    fi
    if [ -n "\${ASPOT_TEST_DOCKER_CONTEXT_FIXTURE:-}" ]; then
      /bin/cat "\${ASPOT_TEST_DOCKER_CONTEXT_FIXTURE:?}"
    else
      printf '%s' '[{"Name":"default","Endpoints":{"docker":{"Host":"unix:///var/run/docker.sock"}}}]'
    fi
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
fs.writeFileSync(dockerLog, '');

afterAll(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

function fixtureFile(scenario: string): string {
  const file = path.join(fixtureDir, `${scenario}.json`);
  fs.writeFileSync(file, buildScenarioOutput(scenario));
  return file;
}

function contextFixtureFile(scenario: string, name = 'default'): string {
  const file = path.join(fixtureDir, `context-${scenario}-${name}.json`);
  fs.writeFileSync(file, buildContextScenarioOutput(scenario, name));
  return file;
}

function safeEnv(
  scenario = 'safe',
  overrides: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv {
  return {
    PATH: fakePath,
    ASPOT_TEST_DOCKER_LOG: dockerLog,
    ASPOT_TEST_DOCKER_FIXTURE: fixtureFile(scenario),
    ASPOT_TEST_DOCKER_CONTEXT_FIXTURE: localContextFile,
    ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
    ASPOT_CORE_JOURNEY_OWNER_ID: SAFE_OWNER_ID,
    ASPOT_CORE_JOURNEY_CONTAINER_ID: SAFE_CONTAINER_ID,
    DATABASE_URL: LOOPBACK_URL,
    ...overrides,
  };
}

function expectSafeRefusal(
  run: () => void,
  expected: string,
): string {
  let message = '';
  try {
    run();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  expect(message).toContain('refusing to reset the database');
  if (expected) expect(message).toContain(expected);
  expect(message).not.toContain(SECRET);
  expect(message).not.toContain(SAFE_FIXTURE_SECRET);
  expect(message).not.toContain(CONTEXT_FIXTURE_SECRET);
  return message;
}

function readDockerLog(): string[] {
  return fs.readFileSync(dockerLog, 'utf8').split('\n').filter(Boolean);
}

function resetDockerLog(): void {
  fs.writeFileSync(dockerLog, '');
}

const DEFAULT_SAFE_DOCKER_LOG = [
  'context inspect',
  `--context default inspect --type=container ${SAFE_CONTAINER_ID}`,
];

function createFakePrisma() {
  const user = {
    create: jest.fn()
      .mockResolvedValueOnce({ id: 1, username: 'journey_owner', email: 'journey.owner@example.test' })
      .mockResolvedValueOnce({ id: 2, username: 'journey_reader', email: 'journey.reader@example.test' }),
  };
  const photoSpot = {
    createMany: jest.fn(async () => ({ count: 0 })),
    findFirstOrThrow: jest.fn(async () => ({ id: 42 })),
    count: jest.fn(async () => 40),
  };
  const comment = {
    createMany: jest.fn(async () => ({ count: 0 })),
    count: jest.fn(async () => 25),
  };
  const prisma = {
    $executeRawUnsafe: jest.fn(async () => 0),
    $disconnect: jest.fn(async () => undefined),
    user,
    photoSpot,
    comment,
  };
  return prisma as unknown as PrismaClient;
}

describe('core-journey seed disposable target guard', () => {
  const blockedCases: Array<[string, NodeJS.ProcessEnv, string]> = [
    [
      'missing opt-in',
      { DATABASE_URL: LOOPBACK_URL } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_DISPOSABLE=1',
    ],
    [
      'opt-in other than 1',
      { ASPOT_CORE_JOURNEY_DISPOSABLE: 'true', DATABASE_URL: LOOPBACK_URL } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_DISPOSABLE=1',
    ],
    [
      'missing DATABASE_URL',
      { ASPOT_CORE_JOURNEY_DISPOSABLE: '1' } as NodeJS.ProcessEnv,
      'DATABASE_URL',
    ],
    [
      'malformed URL',
      { ASPOT_CORE_JOURNEY_DISPOSABLE: '1', DATABASE_URL: 'not-a-postgres-url' } as NodeJS.ProcessEnv,
      'PostgreSQL URL',
    ],
    [
      'non-PostgreSQL scheme',
      {
        ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
        DATABASE_URL: `mysql://journey:${SECRET}@127.0.0.1:3306/aspot_journey`,
      } as NodeJS.ProcessEnv,
      'PostgreSQL URL',
    ],
    [
      'non-loopback host',
      {
        ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
        DATABASE_URL: `postgresql://journey:${SECRET}@db.invalid:5432/aspot_journey`,
      } as NodeJS.ProcessEnv,
      'loopback',
    ],
    [
      'wrong database name',
      {
        ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
        DATABASE_URL: `postgresql://journey:${SECRET}@127.0.0.1:5432/aesthetic_spot`,
      } as NodeJS.ProcessEnv,
      'aspot_journey',
    ],
    [
      'database name with suffix',
      {
        ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
        DATABASE_URL: `postgresql://journey:${SECRET}@127.0.0.1:5432/aspot_journey_shadow`,
      } as NodeJS.ProcessEnv,
      'aspot_journey',
    ],
    [
      'query parameter host override',
      {
        ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
        DATABASE_URL: `postgresql://journey:${SECRET}@127.0.0.1:5432/aspot_journey?host=db.invalid`,
      } as NodeJS.ProcessEnv,
      'query',
    ],
    [
      'whitespace in URL',
      {
        ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
        DATABASE_URL: `postgresql://journey:${SECRET}@127.0.0.1:5432/aspot_journey schema=public`,
      } as NodeJS.ProcessEnv,
      'PostgreSQL URL',
    ],
  ];

  test.each(blockedCases)('rejects %s without leaking credentials', (_name, env, expected) => {
    expectSafeRefusal(() => assertCoreJourneyDatabaseTarget(env), expected);
  });

  test.each(blockedCases)(
    'seed runner rejects %s before creating a Prisma client',
    async (_name, env) => {
      const createPrisma = jest.fn(() => createFakePrisma());

      await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
      expect(createPrisma).not.toHaveBeenCalled();
    },
  );

  const missingAttestationEnvCases: Array<[string, NodeJS.ProcessEnv, string]> = [
    [
      'missing owner ID',
      { ...safeEnv(), ASPOT_CORE_JOURNEY_OWNER_ID: undefined } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_OWNER_ID',
    ],
    [
      'empty owner ID',
      { ...safeEnv(), ASPOT_CORE_JOURNEY_OWNER_ID: '' } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_OWNER_ID',
    ],
    [
      'whitespace owner ID',
      { ...safeEnv(), ASPOT_CORE_JOURNEY_OWNER_ID: '   ' } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_OWNER_ID',
    ],
    [
      'missing container ID',
      { ...safeEnv(), ASPOT_CORE_JOURNEY_CONTAINER_ID: undefined } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_CONTAINER_ID',
    ],
    [
      'short container ID',
      { ...safeEnv(), ASPOT_CORE_JOURNEY_CONTAINER_ID: 'a'.repeat(63) } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_CONTAINER_ID',
    ],
    [
      'overlong container ID',
      { ...safeEnv(), ASPOT_CORE_JOURNEY_CONTAINER_ID: 'a'.repeat(65) } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_CONTAINER_ID',
    ],
    [
      'non-hex container ID',
      { ...safeEnv(), ASPOT_CORE_JOURNEY_CONTAINER_ID: 'g'.repeat(64) } as NodeJS.ProcessEnv,
      'ASPOT_CORE_JOURNEY_CONTAINER_ID',
    ],
  ];

  test.each(missingAttestationEnvCases)(
    'rejects %s before invoking docker inspect or Prisma',
    async (_name, env, expected) => {
      resetDockerLog();
      expectSafeRefusal(() => assertCoreJourneyDisposableTarget(env), expected);
      expect(readDockerLog()).toEqual([]);

      const createPrisma = jest.fn(() => createFakePrisma());
      await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
      expect(createPrisma).not.toHaveBeenCalled();
      expect(readDockerLog()).toEqual([]);
    },
  );

  const inspectFailureCases: Array<[string, string]> = [
    ['wrong-id', 'container ID'],
    ['not-running', 'not running'],
    ['paused', 'not running'],
    ['foreign-image', 'postgres'],
    ['wrong-image', 'postgres'],
    ['missing-labels', 'labels'],
    ['label-test-only-false', 'test-only'],
    ['label-test-only-missing', 'test-only'],
    ['label-owner-mismatch', 'owner'],
    ['label-database-mismatch', 'database'],
    ['missing-postgres-db', 'POSTGRES_DB'],
    ['wrong-postgres-db', 'POSTGRES_DB'],
    ['duplicate-postgres-db', 'POSTGRES_DB'],
    ['wrong-port', 'port'],
    ['missing-port-binding', 'publish'],
    ['port-ambiguous', 'exactly one'],
    ['wildcard-host-ip', '127.0.0.1'],
    ['ipv6-host-ip', '127.0.0.1'],
    ['malformed-host-port', 'port'],
    ['extra-published-port', 'additional ports'],
    ['missing-tmpfs', 'tmpfs'],
    ['tmpfs-wrong-path', 'tmpfs'],
    ['tmpfs-unbounded', 'tmpfs'],
    ['tmpfs-zero-size', 'tmpfs'],
    ['tmpfs-oversized', 'tmpfs'],
    ['bind-mount', 'bind'],
    ['volumes-from', 'volumesFrom'],
    ['hostconfig-volume-mount', 'mount'],
    ['top-level-volume-mount', 'persistent'],
    ['top-level-bind-mount', 'persistent'],
    ['restart-always', 'restart policy'],
    ['restart-on-failure', 'restart policy'],
    ['missing-restart-policy', 'restart policy'],
    ['missing-hostconfig', 'host configuration'],
    ['malformed-json', 'malformed'],
    ['empty-output', 'metadata'],
    ['not-array', 'exactly one'],
    ['empty-array', 'exactly one'],
    ['two-containers', 'exactly one'],
    ['non-object-entry', 'malformed'],
  ];

  test.each(inspectFailureCases)(
    'inspect fixture %s is refused before creating a Prisma client',
    async (scenario, expected) => {
      const env = safeEnv(scenario);
      resetDockerLog();
      expectSafeRefusal(() => assertCoreJourneyDisposableTarget(env), expected);
      expect(readDockerLog()).toEqual(DEFAULT_SAFE_DOCKER_LOG);

      resetDockerLog();
      const createPrisma = jest.fn(() => createFakePrisma());
      await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
      expect(createPrisma).not.toHaveBeenCalled();
      expect(readDockerLog()).toEqual(DEFAULT_SAFE_DOCKER_LOG);
    },
  );

  test('refuses nonzero docker inspect before Prisma without leaking output', async () => {
    const env = safeEnv('safe', { ASPOT_TEST_DOCKER_EXIT: '1' });
    resetDockerLog();
    expectSafeRefusal(() => assertCoreJourneyDisposableTarget(env), 'docker inspect');
    expect(readDockerLog()).toEqual(DEFAULT_SAFE_DOCKER_LOG);

    const createPrisma = jest.fn(() => createFakePrisma());
    await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
    expect(createPrisma).not.toHaveBeenCalled();
  });

  test('refuses missing Docker before Prisma without leaking credentials', async () => {
    const env = safeEnv('safe', { PATH: noDockerPath });
    expectSafeRefusal(() => assertCoreJourneyDisposableTarget(env), 'docker context inspect');

    const createPrisma = jest.fn(() => createFakePrisma());
    await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
    expect(createPrisma).not.toHaveBeenCalled();
  });

  const safeUrls = [
    LOOPBACK_URL,
    `postgresql://journey:${SECRET}@localhost:5432/aspot_journey`,
    `postgres://journey:${SECRET}@[::1]:5432/aspot_journey`,
    `postgresql://journey:${SECRET}@127.0.0.1:5432/aspot_journey?schema=public&connection_limit=1`,
  ];

  test.each(safeUrls)('accepts safe target %s without connecting', (url) => {
    expect(() => assertCoreJourneyDatabaseTarget({
      ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
      DATABASE_URL: url,
    } as NodeJS.ProcessEnv)).not.toThrow();
  });

  test.each([
    [
      '127.0.0.1 custom port',
      safeEnv('safe'),
    ],
    [
      'localhost custom port',
      safeEnv('safe', {
        DATABASE_URL: `postgresql://journey:${SECRET}@localhost:${URL_PORT}/aspot_journey?schema=public`,
      }),
    ],
    [
      'IPv6 loopback custom port',
      safeEnv('safe', {
        DATABASE_URL: `postgres://journey:${SECRET}@[::1]:${URL_PORT}/aspot_journey`,
      }),
    ],
    [
      'default 5432 port',
      safeEnv('safe-default-port', {
        DATABASE_URL: `postgresql://journey:${SECRET}@127.0.0.1/aspot_journey`,
      }),
    ],
  ])('accepts full container attestation for %s', (_name, env) => {
    resetDockerLog();
    expect(() => assertCoreJourneyDisposableTarget(env)).not.toThrow();
    expect(readDockerLog()).toEqual(DEFAULT_SAFE_DOCKER_LOG);
  });

  test('seed runner accepts a safe target and runs the seed against the provided client', async () => {
    const prisma = createFakePrisma();
    const createPrisma = jest.fn(() => prisma);
    resetDockerLog();
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await expect(runCoreJourneySeed(safeEnv('safe'), createPrisma)).resolves.toBeUndefined();
    } finally {
      logSpy.mockRestore();
    }

    expect(createPrisma).toHaveBeenCalledTimes(1);
    expect(readDockerLog()).toEqual(DEFAULT_SAFE_DOCKER_LOG);
    expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith(
      'TRUNCATE TABLE "Comment", "SpotLike", "PhotoSpot", "User" RESTART IDENTITY CASCADE',
    );
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  test('direct entrypoint refuses a missing opt-in without reaching Prisma', () => {
    const backendDir = path.resolve(__dirname, '../..');
    const seedPath = path.resolve(__dirname, '../seed-core-journey.ts');
    const {
      ASPOT_CORE_JOURNEY_DISPOSABLE: _optIn,
      ASPOT_CORE_JOURNEY_OWNER_ID: _ownerId,
      ASPOT_CORE_JOURNEY_CONTAINER_ID: _containerId,
      DATABASE_URL: _databaseUrl,
      ...baseEnv
    } = process.env;
    const result = spawnSync(
      process.execPath,
      ['-r', 'ts-node/register/transpile-only', seedPath],
      {
        cwd: backendDir,
        encoding: 'utf8',
        timeout: 20_000,
        env: baseEnv,
      },
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ASPOT_CORE_JOURNEY_DISPOSABLE=1');
    expect(result.stderr).not.toContain('PrismaClient');
  });

  test('direct entrypoint refuses failed container attestation before Prisma', () => {
    const backendDir = path.resolve(__dirname, '../..');
    const seedPath = path.resolve(__dirname, '../seed-core-journey.ts');
    resetDockerLog();
    const result = spawnSync(
      process.execPath,
      ['-r', 'ts-node/register/transpile-only', seedPath],
      {
        cwd: backendDir,
        encoding: 'utf8',
        timeout: 20_000,
        env: safeEnv('foreign-image'),
      },
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('refusing to reset the database');
    expect(result.stderr).toContain('postgres');
    expect(result.stderr).not.toContain(SECRET);
    expect(result.stderr).not.toContain(SAFE_FIXTURE_SECRET);
    expect(result.stderr).not.toContain('PrismaClient');
    expect(readDockerLog()).toEqual(DEFAULT_SAFE_DOCKER_LOG);
  });

  const remoteHostCases: Array<[string, string]> = [
    ['tcp remote host', 'tcp://10.0.0.2:2375'],
    ['loopback tcp host', 'tcp://127.0.0.1:2375'],
    ['ssh remote host', 'ssh://docker@remote.example'],
    ['npipe host', 'npipe:////./pipe/docker_engine'],
    ['unix host with remote authority', 'unix://remote.example/var/run/docker.sock'],
    ['malformed unix path', 'unix:///'],
  ];

  test.each(remoteHostCases)(
    'rejects %s in DOCKER_HOST before docker inspect or Prisma',
    async (_name, dockerHost) => {
      const env = safeEnv('safe', { DOCKER_HOST: dockerHost });
      resetDockerLog();
      expectSafeRefusal(() => assertCoreJourneyDisposableTarget(env), 'local Unix');
      expect(readDockerLog()).toEqual([]);

      const createPrisma = jest.fn(() => createFakePrisma());
      await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
      expect(createPrisma).not.toHaveBeenCalled();
      expect(readDockerLog()).toEqual([]);
    },
  );

  test('rejects ambiguous DOCKER_HOST and DOCKER_CONTEXT before any docker call or Prisma', async () => {
    const env = safeEnv('safe', {
      DOCKER_HOST: 'unix:///var/run/docker.sock',
      DOCKER_CONTEXT: 'default',
    });
    resetDockerLog();
    expectSafeRefusal(() => assertCoreJourneyDisposableTarget(env), 'ambiguous');
    expect(readDockerLog()).toEqual([]);

    const createPrisma = jest.fn(() => createFakePrisma());
    await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
    expect(createPrisma).not.toHaveBeenCalled();
    expect(readDockerLog()).toEqual([]);
  });

  test.each([
    ['remote-tcp', 'remote-ctx'],
    ['remote-ssh', 'remote-ssh-ctx'],
    ['unix-remote-authority', 'authority-ctx'],
    ['missing-endpoint', 'missing-endpoint-ctx'],
  ])('rejects non-local DOCKER_CONTEXT %s before container inspect or Prisma', async (scenario, contextName) => {
    const env = safeEnv('safe', {
      DOCKER_CONTEXT: contextName,
      ASPOT_TEST_DOCKER_CONTEXT_FIXTURE: contextFixtureFile(scenario, contextName),
    });
    resetDockerLog();
    expectSafeRefusal(() => assertCoreJourneyDisposableTarget(env), 'local Unix');
    expect(readDockerLog()).toEqual([`context inspect ${contextName}`]);

    resetDockerLog();
    const createPrisma = jest.fn(() => createFakePrisma());
    await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
    expect(createPrisma).not.toHaveBeenCalled();
    expect(readDockerLog()).toEqual([`context inspect ${contextName}`]);
  });

  test('rejects a non-local currently selected Docker context before container inspect or Prisma', async () => {
    const env = safeEnv('safe', {
      ASPOT_TEST_DOCKER_CONTEXT_FIXTURE: contextFixtureFile('remote-tcp', 'corp-remote'),
    });
    resetDockerLog();
    expectSafeRefusal(() => assertCoreJourneyDisposableTarget(env), 'local Unix');
    expect(readDockerLog()).toEqual(['context inspect']);

    resetDockerLog();
    const createPrisma = jest.fn(() => createFakePrisma());
    await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
    expect(createPrisma).not.toHaveBeenCalled();
    expect(readDockerLog()).toEqual(['context inspect']);
  });

  test('accepts DOCKER_HOST selecting a local Unix socket endpoint', () => {
    const env = safeEnv('safe', { DOCKER_HOST: 'unix:///var/run/docker.sock' });
    resetDockerLog();
    expect(() => assertCoreJourneyDisposableTarget(env)).not.toThrow();
    expect(readDockerLog()).toEqual([
      `--host unix:///var/run/docker.sock inspect --type=container ${SAFE_CONTAINER_ID}`,
    ]);
  });

  test.each([
    ['local-unix', 'local-ctx'],
    ['local-custom-unix', 'rootless-ctx'],
  ])('accepts local Unix DOCKER_CONTEXT %s', (scenario, contextName) => {
    const env = safeEnv('safe', {
      DOCKER_CONTEXT: contextName,
      ASPOT_TEST_DOCKER_CONTEXT_FIXTURE: contextFixtureFile(scenario, contextName),
    });
    resetDockerLog();
    expect(() => assertCoreJourneyDisposableTarget(env)).not.toThrow();
    expect(readDockerLog()).toEqual([
      `context inspect ${contextName}`,
      `--context ${contextName} inspect --type=container ${SAFE_CONTAINER_ID}`,
    ]);
  });
});
