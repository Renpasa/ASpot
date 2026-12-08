import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const mediaRoot = (): string =>
  path.resolve(process.env.MEDIA_ROOT || path.join(__dirname, '..', 'media'));

const seedMediaKey = (label: string): string =>
  `${crypto.createHash('sha256').update(label).digest('hex').slice(0, 32)}.png`;

interface FixtureSpec {
  number: number;
  lat: number | null;
  lng: number | null;
  orientation: string;
}

const FIXTURES: FixtureSpec[] = [
  { number: 1, lat: -10.1, lng: -20.1, orientation: 'open ocean, synthetic area A' },
  { number: 2, lat: -10.18, lng: -20.22, orientation: 'open ocean, synthetic area A' },
  { number: 3, lat: -10.72, lng: -20.1, orientation: 'open ocean, synthetic area B' },
  { number: 4, lat: -10.8, lng: -20.22, orientation: 'open ocean, synthetic area B' },
  { number: 5, lat: -11.32, lng: -20.1, orientation: 'open ocean, synthetic area C' },
  { number: 6, lat: -11.4, lng: -20.22, orientation: 'open ocean, synthetic area C' },
  { number: 7, lat: -10.1, lng: -20.72, orientation: 'open ocean, synthetic area D' },
  { number: 8, lat: -10.18, lng: -20.8, orientation: 'open ocean, synthetic area D' },
  { number: 9, lat: -10.1, lng: -21.32, orientation: 'open ocean, synthetic area E' },
  { number: 10, lat: -10.18, lng: -21.4, orientation: 'open ocean, synthetic area E' },
  { number: 11, lat: null, lng: null, orientation: 'no location attached' },
  { number: 12, lat: null, lng: null, orientation: 'no location attached' },
];

const fixtureNumber = (number: number): string => String(number).padStart(2, '0');

async function seedLegacyUser() {
  const password_hash = await bcrypt.hash('password123', 10);
  return prisma.user.upsert({
    where: { email: 'test@example.com' },
    update: {},
    create: {
      email: 'test@example.com',
      username: 'testuser',
      password_hash,
      photoSpots: {
        create: [
          {
            title: '台北 101 經典機位',
            lat: 25.033964,
            lng: 121.564468,
            photo_url:
              'https://images.unsplash.com/photo-1543884849-0abcb65c1973?auto=format&fit=crop&q=80&w=300&h=200',
            best_time: '黃昏或晚上點燈後',
            composition_tips: '使用廣角鏡頭，可帶入前景的車軌',
          },
          {
            title: '北車大廳黑白棋盤格',
            lat: 25.047924,
            lng: 121.517081,
            photo_url:
              'https://images.unsplash.com/photo-1572979261314-874e50eb9dd0?auto=format&fit=crop&q=80&w=300&h=200',
            best_time: '平假日皆可',
            composition_tips: '從二樓往下俯拍可以拍出幾何感',
          },
        ],
      },
    },
  });
}

async function seedFixtures() {
  const fixtureUser = await prisma.user.upsert({
    where: { email: 'fixture@aspot.local' },
    update: {},
    create: {
      email: 'fixture@aspot.local',
      username: 'fixture_demo',
      // Unknown random password: the fixture account is an attribution label,
      // not a login a person should use as a real user.
      password_hash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
    },
  });

  await fs.mkdir(mediaRoot(), { recursive: true });
  const keys: string[] = [];

  for (const spec of FIXTURES) {
    const label = `seed-${fixtureNumber(spec.number)}`;
    const source = path.join(__dirname, 'fixtures', 'seed-media', `${label}.png`);
    const key = seedMediaKey(`aspot-fixture-${label}`);
    keys.push(key);
    await fs.copyFile(source, path.join(mediaRoot(), key));

    const title = `[Fixture] Synthetic study ${fixtureNumber(spec.number)}`;
    const caption =
      spec.lat === null
        ? `[Fixture] Synthetic illustration ${fixtureNumber(spec.number)} generated for the ASpot demo. No location is attached; not a real photograph or place.`
        : `[Fixture] Synthetic illustration ${fixtureNumber(spec.number)} generated for the ASpot demo (${spec.orientation}). Not a real photograph or place.`;

    const data = {
      user_id: fixtureUser.id,
      place_id: null,
      lat: spec.lat,
      lng: spec.lng,
      title,
      caption,
      hashtags: '#fixture #synthetic',
      photo_url: `/api/media/${key}`,
      media_key: key,
      mime_type: 'image/png',
      is_fixture: true,
      best_time: null,
      composition_tips: 'Synthetic demo image; no camera, photographer or real place is implied.',
    };

    await prisma.photoSpot.upsert({
      where: { media_key: key },
      update: data,
      create: data,
    });
  }

  await prisma.photoSpot.deleteMany({
    where: {
      user_id: fixtureUser.id,
      is_fixture: true,
      media_key: { notIn: keys },
    },
  });

  return fixtureUser;
}

async function main() {
  const legacy = await seedLegacyUser();
  const fixture = await seedFixtures();
  const [spotCount, fixtureCount] = await Promise.all([
    prisma.photoSpot.count(),
    prisma.photoSpot.count({ where: { user_id: fixture.id } }),
  ]);
  console.log(
    `Seed complete: legacy user @${legacy.username}, fixture @${fixture.username}, ` +
      `${fixtureCount} fixture spots, ${spotCount} total spots, media root ${mediaRoot()}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
