import { strict as assert } from 'node:assert';
import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import type supertest from 'supertest';
import { assertCoreJourneyDisposableTarget } from './core-journey-container-guard';
import { PRESOCIAL_FIXTURE } from './fixtures/presocial-fixture';

interface SocialJourneyDependencies {
  request: typeof supertest;
  app: Express;
  prisma: PrismaClient;
}

const SCENARIOS = {
  'clean-empty': {
    ownerUsername: 'journey_owner',
    username: 'journey_reader',
    email: 'journey.reader@example.test',
    password: 'JourneyPass123!',
    spotTitle: 'Core Journey Landscape',
    expectedPhotoUrl: '/core-journey-fixtures/landscape-600x400.png',
  },
  'pre-social-compat': {
    ownerUsername: PRESOCIAL_FIXTURE.username,
    username: PRESOCIAL_FIXTURE.username,
    email: PRESOCIAL_FIXTURE.email,
    password: PRESOCIAL_FIXTURE.password,
    spotTitle: PRESOCIAL_FIXTURE.title,
    expectedPhotoUrl: PRESOCIAL_FIXTURE.photo_url,
  },
} as const;

type ScenarioName = keyof typeof SCENARIOS;

const parseScenario = (args: string[] = process.argv.slice(2)): ScenarioName => {
  const modeIndex = args.indexOf('--mode');
  const mode = modeIndex >= 0 ? args[modeIndex + 1] : 'clean-empty';
  if (mode !== 'clean-empty' && mode !== 'pre-social-compat') {
    throw new Error('usage: verify-social-journey.ts [--mode clean-empty|pre-social-compat]');
  }
  return mode;
};

async function loadSocialJourneyDependencies(): Promise<SocialJourneyDependencies> {
  const [{ default: request }, { default: app }, { default: prisma }] = await Promise.all([
    import('supertest'),
    import('../src/app'),
    import('../src/db'),
  ]);
  return { request, app, prisma };
}

async function verifySocialJourney(
  mode: ScenarioName,
  dependencies: SocialJourneyDependencies,
): Promise<void> {
  const { request, app, prisma } = dependencies;
  const config = SCENARIOS[mode];

  const spot = await prisma.photoSpot.findFirst({
    where: { title: config.spotTitle },
    include: { user: { select: { username: true } } },
  });
  if (!spot) throw new Error(`fixture spot not found: ${config.spotTitle}`);
  assert.equal(spot.photo_url, config.expectedPhotoUrl, 'fixture photo_url must be preserved');
  assert.equal(spot.user.username, config.ownerUsername, 'fixture spot owner must be preserved');

  const persistedPhotoBefore = {
    id: spot.id,
    user_id: spot.user_id,
    place_id: spot.place_id,
    lat: spot.lat,
    lng: spot.lng,
    title: spot.title,
    photo_url: spot.photo_url,
    best_time: spot.best_time,
    composition_tips: spot.composition_tips,
  };

  const before = {
    spotCount: await prisma.photoSpot.count(),
    likeCount: await prisma.spotLike.count({ where: { photo_spot_id: spot.id } }),
    commentCount: await prisma.comment.count({ where: { photo_spot_id: spot.id } }),
  };

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: config.email, password: config.password });
  assert.equal(login.status, 200, 'login should succeed');
  assert.equal(typeof login.body.token, 'string', 'login should return a bearer token');
  assert.equal(login.body.user?.username, config.username, 'login should return the fixture user');
  const token = login.body.token as string;
  const auth = { Authorization: `Bearer ${token}` };

  const spotsResponse = await request(app).get('/api/spots');
  assert.equal(spotsResponse.status, 200, 'GET /api/spots should return 200');
  assert.ok(Array.isArray(spotsResponse.body), 'GET /api/spots should return an array');
  const listedSpot = spotsResponse.body.find((item: { id: number }) => item.id === spot.id);
  assert.ok(listedSpot, 'fixture spot should be listed by GET /api/spots');
  assert.equal(listedSpot.title, config.spotTitle);
  assert.equal(listedSpot.photo_url, config.expectedPhotoUrl);
  assert.equal(listedSpot.user?.username, config.ownerUsername);

  const expectedFirstPage = Math.min(before.commentCount, 20);
  const socialPublic = await request(app).get(`/api/spots/${spot.id}/social`);
  assert.equal(socialPublic.status, 200, 'public GET social should return 200');
  assert.equal(socialPublic.body.likeCount, before.likeCount);
  assert.equal(socialPublic.body.likedByMe, false);
  assert.equal(socialPublic.body.comments.length, expectedFirstPage);
  assert.equal(socialPublic.body.nextCursor === null, before.commentCount <= 20);

  const likeResponse = await request(app)
    .post(`/api/spots/${spot.id}/likes`)
    .set(auth);
  assert.equal(likeResponse.status, 200, 'signed-in POST like should return 200');
  assert.equal(likeResponse.body.liked, true);
  assert.equal(likeResponse.body.likeCount, before.likeCount + 1);

  const persistedLike = await prisma.spotLike.findUnique({
    where: { user_id_photo_spot_id: { user_id: login.body.user.id, photo_spot_id: spot.id } },
    select: { id: true, user_id: true, photo_spot_id: true },
  });
  assert.ok(persistedLike, 'like should be persisted through Prisma');
  assert.equal(
    await prisma.spotLike.count({ where: { photo_spot_id: spot.id } }),
    before.likeCount + 1,
  );

  const socialAfterLike = await request(app)
    .get(`/api/spots/${spot.id}/social`)
    .set(auth);
  assert.equal(socialAfterLike.status, 200);
  assert.equal(socialAfterLike.body.likeCount, before.likeCount + 1);
  assert.equal(socialAfterLike.body.likedByMe, true);

  const commentContent = `Synthetic ${mode} proof comment`;
  const commentResponse = await request(app)
    .post(`/api/spots/${spot.id}/comments`)
    .set(auth)
    .send({ content: commentContent });
  assert.equal(commentResponse.status, 201, 'signed-in POST comment should return 201');
  assert.equal(commentResponse.body.content, commentContent);
  assert.equal(commentResponse.body.author?.id, login.body.user.id);
  assert.equal(commentResponse.body.author?.username, config.username);
  const commentId = commentResponse.body.id as number;
  assert.equal(typeof commentId, 'number');

  const persistedComment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { id: true, user_id: true, photo_spot_id: true, content: true },
  });
  assert.ok(persistedComment, 'comment should be persisted through Prisma');
  assert.equal(persistedComment.user_id, login.body.user.id);
  assert.equal(persistedComment.photo_spot_id, spot.id);
  assert.equal(persistedComment.content, commentContent);
  assert.equal(
    await prisma.comment.count({ where: { photo_spot_id: spot.id } }),
    before.commentCount + 1,
  );

  const totalCommentsAfter = before.commentCount + 1;
  const socialAfterComment = await request(app).get(`/api/spots/${spot.id}/social`);
  assert.equal(socialAfterComment.status, 200);
  assert.equal(socialAfterComment.body.likeCount, before.likeCount + 1);
  assert.equal(socialAfterComment.body.comments.length, Math.min(totalCommentsAfter, 20));
  assert.equal(socialAfterComment.body.comments[0].id, commentId);
  assert.equal(socialAfterComment.body.comments[0].content, commentContent);
  assert.equal(socialAfterComment.body.nextCursor === null, totalCommentsAfter <= 20);

  const persistedPhotoAfter = await prisma.photoSpot.findUnique({
    where: { id: spot.id },
    select: {
      id: true,
      user_id: true,
      place_id: true,
      lat: true,
      lng: true,
      title: true,
      photo_url: true,
      best_time: true,
      composition_tips: true,
    },
  });
  assert.deepEqual(persistedPhotoAfter, persistedPhotoBefore, 'pre-existing photo must be untouched');
  assert.equal(await prisma.photoSpot.count(), before.spotCount, 'photo count must stay constant');

  const spotsAfter = await request(app).get('/api/spots');
  assert.equal(spotsAfter.status, 200);
  assert.ok(spotsAfter.body.some((item: { id: number; photo_url: string }) => (
    item.id === spot.id && item.photo_url === config.expectedPhotoUrl
  )), 'pre-existing spot must remain readable after social writes');

  console.log(JSON.stringify({
    ok: true,
    mode,
    fixture: {
      userId: login.body.user.id,
      username: config.username,
      spotId: spot.id,
      spotTitle: config.spotTitle,
      photo_url: config.expectedPhotoUrl,
    },
    api: {
      login: { status: login.status, userId: login.body.user.id, username: login.body.user.username },
      getSpots: { status: spotsResponse.status, listedSpotCount: spotsResponse.body.length, foundSpotId: spot.id },
      getSocialPublic: {
        status: socialPublic.status,
        likeCount: socialPublic.body.likeCount,
        likedByMe: socialPublic.body.likedByMe,
        commentPageCount: socialPublic.body.comments.length,
        nextCursor: socialPublic.body.nextCursor,
      },
      postLike: { status: likeResponse.status, body: likeResponse.body },
      getSocialAfterLike: {
        status: socialAfterLike.status,
        likeCount: socialAfterLike.body.likeCount,
        likedByMe: socialAfterLike.body.likedByMe,
      },
      postComment: { status: commentResponse.status, body: commentResponse.body },
      getSocialAfterComment: {
        status: socialAfterComment.status,
        likeCount: socialAfterComment.body.likeCount,
        commentPageCount: socialAfterComment.body.comments.length,
        nextCursor: socialAfterComment.body.nextCursor,
        firstCommentId: socialAfterComment.body.comments[0].id,
      },
      getSpotsAfterWrites: {
        status: spotsAfter.status,
        foundSpotId: spot.id,
        listedSpotCount: spotsAfter.body.length,
      },
    },
    db: {
      before,
      after: {
        spotCount: await prisma.photoSpot.count(),
        likeCount: await prisma.spotLike.count({ where: { photo_spot_id: spot.id } }),
        commentCount: await prisma.comment.count({ where: { photo_spot_id: spot.id } }),
      },
      persistedPhotoSurvived: true,
      persistedSpot: persistedPhotoAfter,
      persistedLike,
      persistedComment,
    },
  }, null, 2));
}

export async function runSocialJourney(
  env: NodeJS.ProcessEnv = process.env,
  args: string[] = process.argv.slice(2),
  loadDependencies: () => Promise<SocialJourneyDependencies> = loadSocialJourneyDependencies,
): Promise<void> {
  const mode = parseScenario(args);
  assertCoreJourneyDisposableTarget(env);
  const dependencies = await loadDependencies();
  try {
    await verifySocialJourney(mode, dependencies);
  } finally {
    await dependencies.prisma.$disconnect();
  }
}

if (require.main === module) {
  runSocialJourney().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
