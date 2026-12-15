import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Deterministic synthetic seed for the core-journey harness.
 *
 * The database must already be at the committed schema (see
 * `prisma/core-journey-db.sh`). The seed truncates only the demo tables and
 * recreates fixed fixture data: two users, landscape/portrait/square photos,
 * one deliberately broken source, filler photos that make the feed scrollable,
 * and 25 comments (more than one page) on the landscape photo.
 *
 * Direct invocation is guarded like `core-journey-db.sh`: it requires
 * ASPOT_CORE_JOURNEY_DISPOSABLE=1 and a loopback PostgreSQL DATABASE_URL whose
 * database is exactly `aspot_journey`, checked before any Prisma client is
 * created.
 */

// Mirror prisma/core-journey-db-guard.sh: refuse every other target.
const TARGET_REFUSAL_PREFIX = 'error: refusing to reset the database: ';
const DATABASE_URL_PATTERN =
  /^postgres(?:ql)?:\/\/(?:[^@/]*@)?(\[[^\]]+\]|[^:/?#@]+)(?::[0-9]+)?\/([^/?#]+)(?:\?([^#]*))?$/;
const LOOPBACK_HOSTS: Record<string, true> = {
  '127.0.0.1': true,
  localhost: true,
  '[::1]': true,
};
const ALLOWED_QUERY_PARAMETERS: Record<string, true> = {
  schema: true,
  connection_limit: true,
  connect_timeout: true,
  pool_timeout: true,
  socket_timeout: true,
  sslmode: true,
  pgbouncer: true,
  statement_cache_size: true,
};

function refuseDatabaseTarget(reason: string): never {
  throw new Error(`${TARGET_REFUSAL_PREFIX}${reason}`);
}

export function assertCoreJourneyDatabaseTarget(env: NodeJS.ProcessEnv = process.env): void {
  if (env.ASPOT_CORE_JOURNEY_DISPOSABLE !== '1') {
    refuseDatabaseTarget('set ASPOT_CORE_JOURNEY_DISPOSABLE=1 to confirm a disposable target');
  }

  const url = env.DATABASE_URL ?? '';
  if (url === '') {
    refuseDatabaseTarget('DATABASE_URL is not set');
  }

  if (/[\s\u0000-\u001f\u007f]/.test(url)) {
    refuseDatabaseTarget('DATABASE_URL is not a valid PostgreSQL URL');
  }

  const match = DATABASE_URL_PATTERN.exec(url);
  if (!match) {
    refuseDatabaseTarget('DATABASE_URL is not a valid PostgreSQL URL');
  }

  const [, host, database, query] = match;
  if (!Object.prototype.hasOwnProperty.call(LOOPBACK_HOSTS, host)) {
    refuseDatabaseTarget('DATABASE_URL host must be loopback (127.0.0.1, localhost, or [::1])');
  }

  if (database !== 'aspot_journey') {
    refuseDatabaseTarget('DATABASE_URL database must be exactly "aspot_journey"');
  }

  if (query) {
    for (const pair of query.split('&')) {
      const name = pair.split('=', 1)[0];
      if (!Object.prototype.hasOwnProperty.call(ALLOWED_QUERY_PARAMETERS, name)) {
        refuseDatabaseTarget('DATABASE_URL query parameters may not change the connection target');
      }
    }
  }
}

const OWNER = {
  username: 'journey_owner',
  email: 'journey.owner@example.test',
  password: 'JourneyPass123!',
};

const READER = {
  username: 'journey_reader',
  email: 'journey.reader@example.test',
  password: 'JourneyPass123!',
};

const FIXTURES = {
  landscape: '/core-journey-fixtures/landscape-600x400.png',
  portrait: '/core-journey-fixtures/portrait-400x600.png',
  square: '/core-journey-fixtures/square-500x500.png',
};

// This port is intentionally not listening: the request fails immediately.
const BROKEN_PHOTO_URL = 'http://127.0.0.1:59087/broken-source.png';
const FILLER_COUNT = 36;
const COMMENT_COUNT = 25;

async function seedCoreJourney(prisma: PrismaClient): Promise<void> {
  const passwordHash = await bcrypt.hash(OWNER.password, 10);

  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "Comment", "SpotLike", "PhotoSpot", "User" RESTART IDENTITY CASCADE',
  );

  const owner = await prisma.user.create({
    data: { username: OWNER.username, email: OWNER.email, password_hash: passwordHash },
  });
  const reader = await prisma.user.create({
    data: { username: READER.username, email: READER.email, password_hash: passwordHash },
  });

  const namedSpots = [
    {
      title: 'Core Journey Landscape',
      photo_url: FIXTURES.landscape,
      best_time: 'Golden hour',
      composition_tips: 'Place the horizon on the lower third.',
    },
    {
      title: 'Core Journey Portrait',
      photo_url: FIXTURES.portrait,
      best_time: 'Early morning',
      composition_tips: 'Keep the subject centred for a vertical frame.',
    },
    {
      title: 'Core Journey Square',
      photo_url: FIXTURES.square,
      best_time: 'Midday',
      composition_tips: 'Symmetry works well in a square crop.',
    },
    {
      title: 'Core Journey Broken Source',
      photo_url: BROKEN_PHOTO_URL,
      best_time: 'Blue hour',
      composition_tips: 'The original source deliberately fails.',
    },
  ];

  await prisma.photoSpot.createMany({
    data: namedSpots.map((spot, index) => ({
      ...spot,
      user_id: owner.id,
      lat: 25.033 + index * 0.002,
      lng: 121.565 + index * 0.002,
    })),
  });

  const fillerFixtures = [FIXTURES.portrait, FIXTURES.landscape, FIXTURES.square];
  await prisma.photoSpot.createMany({
    data: Array.from({ length: FILLER_COUNT }, (_, index) => ({
      user_id: index % 2 === 0 ? owner.id : reader.id,
      lat: 25.05 + index * 0.001,
      lng: 121.58 + index * 0.001,
      title: `Core Journey Fill ${String(index + 1).padStart(2, '0')}`,
      photo_url: fillerFixtures[index % fillerFixtures.length],
      best_time: index % 3 === 0 ? 'Sunset' : null,
      composition_tips: index % 4 === 0 ? 'Filler composition note.' : null,
    })),
  });

  const landscape = await prisma.photoSpot.findFirstOrThrow({
    where: { title: 'Core Journey Landscape' },
    select: { id: true },
  });

  const baseTime = Date.UTC(2026, 11, 14, 10, 0, 0);
  await prisma.comment.createMany({
    data: Array.from({ length: COMMENT_COUNT }, (_, index) => ({
      user_id: index % 2 === 0 ? reader.id : owner.id,
      photo_spot_id: landscape.id,
      content: `Synthetic comment ${String(index + 1).padStart(2, '0')}`,
      created_at: new Date(baseTime + index * 60_000),
    })),
  });

  const spotCount = await prisma.photoSpot.count();
  const commentCount = await prisma.comment.count();

  console.log(JSON.stringify({
    seed: 'core-journey',
    owner: { id: owner.id, username: owner.username, email: owner.email },
    reader: { id: reader.id, username: reader.username, email: reader.email },
    landscapeSpotId: landscape.id,
    spotCount,
    commentCount,
    brokenPhotoUrl: BROKEN_PHOTO_URL,
  }, null, 2));
}

export async function runCoreJourneySeed(
  env: NodeJS.ProcessEnv = process.env,
  createPrisma: () => PrismaClient = () => new PrismaClient(),
): Promise<void> {
  assertCoreJourneyDatabaseTarget(env);
  const prisma = createPrisma();
  try {
    await seedCoreJourney(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runCoreJourneySeed().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
