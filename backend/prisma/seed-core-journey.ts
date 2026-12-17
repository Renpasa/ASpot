import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import {
  assertCoreJourneyDatabaseTarget,
  assertCoreJourneyDisposableTarget,
} from './core-journey-container-guard';

export { assertCoreJourneyDatabaseTarget, assertCoreJourneyDisposableTarget };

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
 * ASPOT_CORE_JOURNEY_DISPOSABLE=1, a loopback PostgreSQL DATABASE_URL whose
 * database is exactly `aspot_journey`, an explicit
 * ASPOT_CORE_JOURNEY_OWNER_ID, a full 64-hex ASPOT_CORE_JOURNEY_CONTAINER_ID,
 * and a positive read-only docker inspect attestation before any Prisma client
 * is created.
 */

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
  landscape: '/demo-photos/01-mountain-lake.jpg',
  portrait: '/demo-photos/portrait-forest.jpg',
  square: '/demo-photos/square-beach.jpg',
};

// Curated real photos bundled under frontend/public/demo-photos (Unsplash
// CDN downloads at capture time; served locally by Vite, no hotlink at demo
// runtime). Filler cards cycle through these so the feed looks like a real
// photo stream instead of repeated synthetic patterns.
const DEMO_PHOTOS = [
  '/demo-photos/01-mountain-lake.jpg',
  '/demo-photos/02-sunlit-valley.jpg',
  '/demo-photos/portrait-forest.jpg',
  '/demo-photos/04-foggy-sunrise.jpg',
  '/demo-photos/05-lake-sunset.jpg',
  '/demo-photos/06-ocean-wave.jpg',
  '/demo-photos/07-tropical-beach.jpg',
  '/demo-photos/08-alpine-meadow.jpg',
  '/demo-photos/09-green-lake.jpg',
  '/demo-photos/10-field-sunset.jpg',
  '/demo-photos/11-starry-peak.jpg',
  '/demo-photos/12-canoe-lake.jpg',
  '/demo-photos/13-mountain-river.jpg',
  '/demo-photos/14-waterfall-bridge.jpg',
  '/demo-photos/square-beach.jpg',
  '/demo-photos/16-lake-cabin.jpg',
];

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

  const fillerFixtures = DEMO_PHOTOS;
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
  assertCoreJourneyDisposableTarget(env);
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
