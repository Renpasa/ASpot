import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { assertCoreJourneyDisposableTarget } from './core-journey-container-guard';
import { PRESOCIAL_FIXTURE } from './fixtures/presocial-fixture';

/**
 * Deterministic synthetic fixture for the pre-social compatibility scenario.
 *
 * Must run while the database is at the exact pre-social schema from commit
 * 475dbf5, before `20261213120000_add_spot_social` is applied. It creates only
 * a pre-existing User and PhotoSpot through Prisma so the subsequent social
 * migration can be checked for data preservation and drift.
 */

async function seedPresocialCompat(prisma: PrismaClient): Promise<void> {
  const socialTables = await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('SpotLike', 'Comment') ORDER BY tablename",
  );
  if (socialTables.length > 0) {
    throw new Error('expected the pre-social schema before seeding, but social tables already exist');
  }

  const password_hash = await bcrypt.hash(PRESOCIAL_FIXTURE.password, 10);
  const user = await prisma.user.create({
    data: {
      username: PRESOCIAL_FIXTURE.username,
      email: PRESOCIAL_FIXTURE.email,
      password_hash,
    },
    select: { id: true, username: true, email: true },
  });
  const spot = await prisma.photoSpot.create({
    data: {
      user_id: user.id,
      title: PRESOCIAL_FIXTURE.title,
      photo_url: PRESOCIAL_FIXTURE.photo_url,
      lat: PRESOCIAL_FIXTURE.lat,
      lng: PRESOCIAL_FIXTURE.lng,
      best_time: PRESOCIAL_FIXTURE.best_time,
      composition_tips: PRESOCIAL_FIXTURE.composition_tips,
    },
    select: {
      id: true,
      user_id: true,
      title: true,
      photo_url: true,
      lat: true,
      lng: true,
      best_time: true,
      composition_tips: true,
    },
  });

  console.log(JSON.stringify({
    seed: 'presocial-compat',
    user,
    spot,
    userCount: await prisma.user.count(),
    photoSpotCount: await prisma.photoSpot.count(),
  }, null, 2));
}

export async function runPresocialCompatSeed(
  env: NodeJS.ProcessEnv = process.env,
  createPrisma: () => PrismaClient = () => new PrismaClient(),
): Promise<void> {
  assertCoreJourneyDisposableTarget(env);
  const prisma = createPrisma();
  try {
    await seedPresocialCompat(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runPresocialCompatSeed().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
