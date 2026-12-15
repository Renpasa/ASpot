import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  assertCoreJourneyDatabaseTarget,
  runCoreJourneySeed,
} from '../seed-core-journey';

const SECRET = 'seed-guard-test-secret-do-not-print';
const LOOPBACK_URL = `postgresql://journey:${SECRET}@127.0.0.1:5432/aspot_journey`;
const SAFE_ENV = {
  ASPOT_CORE_JOURNEY_DISPOSABLE: '1',
  DATABASE_URL: LOOPBACK_URL,
} as NodeJS.ProcessEnv;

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
    let message = '';
    try {
      assertCoreJourneyDatabaseTarget(env);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('refusing to reset the database');
    expect(message).toContain(expected);
    expect(message).not.toContain(SECRET);
  });

  test.each(blockedCases)(
    'seed runner rejects %s before creating a Prisma client',
    async (_name, env) => {
      const createPrisma = jest.fn(() => createFakePrisma());

      await expect(runCoreJourneySeed(env, createPrisma)).rejects.toThrow('refusing to reset the database');
      expect(createPrisma).not.toHaveBeenCalled();
    },
  );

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

  test('seed runner accepts a safe target and runs the seed against the provided client', async () => {
    const prisma = createFakePrisma();
    const createPrisma = jest.fn(() => prisma);
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await expect(runCoreJourneySeed(SAFE_ENV, createPrisma)).resolves.toBeUndefined();
    } finally {
      logSpy.mockRestore();
    }

    expect(createPrisma).toHaveBeenCalledTimes(1);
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
});
