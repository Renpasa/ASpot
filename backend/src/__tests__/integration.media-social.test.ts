import request from 'supertest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import app from '../app';
import prisma from '../db';
import { MAX_IMAGE_BYTES } from '../utils/image.util';

// The oversized-body negative case serializes a >10 MiB base64 payload.
jest.setTimeout(30_000);

/**
 * Real-PostgreSQL integration suite. It is skipped unless TEST_DATABASE_URL or
 * DATABASE_URL is present, so the default mocked unit suite still runs without
 * a database. Run against the disposable instance with:
 *
 *   TEST_DATABASE_URL=postgresql://... pnpm test:db
 */
const hasDb = Boolean(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
const describeDb = hasDb ? describe : describe.skip;

// Static imports still construct a Prisma client when this suite is skipped.
// Close it so the mocked unit run exits cleanly without a database.
afterAll(async () => {
  if (!hasDb) await prisma.$disconnect();
});

const JPEG =
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAPTGF2YzYzLjEuMTAyAP/bAEMACAQEBAQEBQUFBQUFBgYGBgYGBgYGBgYGBgcHBwgICAcHBwYGBwcICAgICQkJCAgICAkJCgoKDAwLCw4ODhERFP/EAEwAAQEAAAAAAAAAAAAAAAAAAAAEAQEBAAAAAAAAAAAAAAAAAAAFBhABAAAAAAAAAAAAAAAAAAAAABEBAAAAAAAAAAAAAAAAAAAAAP/AABEIAAYACAMBIgACEQADEQD/2gAMAwEAAhEDEQA/AIQAC4f/2Q==';
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAFElEQVR4nGPU93RkwAZYsIrSSQIAceoAz5gzLvsAAAAASUVORK5CYII=';
const WEBP = 'UklGRiIAAABXRUJQVlA4TBYAAAAvB0ABAAfQpL40qP8BgCD8b5uI6H8I';

const imageBuffer = (base64: string): Buffer => Buffer.from(base64, 'base64');

const withJpegExif = (jpeg: Buffer): Buffer => {
  const payload = Buffer.concat([
    Buffer.from('Exif\0\0', 'binary'),
    Buffer.from('GPSLatitude=51.5074;GPSLongitude=-0.1278;Camera=SecretModel', 'ascii'),
  ]);
  const segment = Buffer.alloc(4 + payload.length);
  segment[0] = 0xff;
  segment[1] = 0xe1;
  segment.writeUInt16BE(payload.length + 2, 2);
  payload.copy(segment, 4);
  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
};

const pngChunk = (type: string, data: Buffer): Buffer => {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 'ascii');
  data.copy(chunk, 8);
  return chunk;
};

const withPngMetadata = (png: Buffer): Buffer => {
  const text = pngChunk('tEXt', Buffer.from('Comment\0private note', 'ascii'));
  const exif = pngChunk('eXIf', Buffer.from('GPSLatitude=51.5', 'ascii'));
  return Buffer.concat([png.subarray(0, 33), text, exif, png.subarray(33)]);
};

const withWebpExif = (webp: Buffer): Buffer => {
  const chunk = Buffer.alloc(12);
  chunk.write('EXIF', 0, 'ascii');
  chunk.writeUInt32LE(4, 4);
  chunk.write('GPS!', 8, 'ascii');
  const output = Buffer.concat([webp, chunk]);
  output.writeUInt32LE(output.length - 8, 4);
  return output;
};

const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const accounts = {
  alice: {
    username: `alice_${runId}`,
    email: `alice_${runId}@aspot.test`,
    password: 'test-password-alice',
  },
  bob: {
    username: `bob_${runId}`,
    email: `bob_${runId}@aspot.test`,
    password: 'test-password-bob',
  },
};

describeDb('C2 media, ownership and social integration', () => {
  let mediaRoot = '';
  const tokens: Record<'alice' | 'bob', string> = { alice: '', bob: '' };

  const register = async (account: { username: string; email: string; password: string }) => {
    const created = await request(app).post('/api/auth/register').send(account);
    expect(created.status).toBe(201);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: account.email, password: account.password });
    expect(login.status).toBe(200);
    return login.body.token as string;
  };

  const uploadImage = async (
    token: string,
    bytes: Buffer,
    photo_mime: string,
    extra: Record<string, unknown> = {},
  ) =>
    request(app)
      .post('/api/spots')
      .set('Authorization', `Bearer ${token}`)
      .send({ photo_base64: bytes.toString('base64'), photo_mime, ...extra });

  beforeAll(async () => {
    mediaRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'aspot-media-'));
    process.env.MEDIA_ROOT = mediaRoot;
    await prisma.$connect();
    tokens.alice = await register(accounts.alice);
    tokens.bob = await register(accounts.bob);
  });

  afterAll(async () => {
    if (!hasDb) return;
    const users = await prisma.user.findMany({
      where: { email: { in: [accounts.alice.email, accounts.bob.email] } },
      select: { id: true },
    });
    const ids = users.map((user) => user.id);
    if (ids.length > 0) {
      await prisma.photoSpot.deleteMany({ where: { user_id: { in: ids } } });
      await prisma.comment.deleteMany({ where: { user_id: { in: ids } } });
      await prisma.like.deleteMany({ where: { user_id: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.$disconnect();
    await fs.rm(mediaRoot, { recursive: true, force: true });
  });

  it('uploads a JPEG, strips EXIF/GPS and serves only the sanitized derivative', async () => {
    const response = await uploadImage(tokens.alice, withJpegExif(imageBuffer(JPEG)), 'image/jpeg', {
      caption: 'A plain caption',
      hashtags: ['#one', 'two'],
      lat: 25.03,
      lng: 121.56,
    });

    expect(response.status).toBe(201);
    expect(response.body.media_key).toMatch(/^[a-f0-9]{32}\.jpg$/);
    expect(response.body.photo_url).toBe(`/api/media/${response.body.media_key}`);
    expect(response.body.mime_type).toBe('image/jpeg');
    expect(response.body.hashtags).toBe('#one #two');
    expect(response.body.likeCount).toBe(0);
    expect(response.body.commentCount).toBe(0);
    expect(response.body.isOwner).toBe(true);

    const media = await request(app).get(response.body.photo_url);
    expect(media.status).toBe(200);
    expect(media.headers['content-type']).toContain('image/jpeg');
    expect(media.headers['x-content-type-options']).toBe('nosniff');
    const served = media.body as Buffer;
    expect(Buffer.isBuffer(served)).toBe(true);
    expect(served.includes(Buffer.from('Exif'))).toBe(false);
    expect(served.includes(Buffer.from('GPS'))).toBe(false);
    expect(served.includes(Buffer.from('SecretModel'))).toBe(false);

    const row = await prisma.photoSpot.findUnique({ where: { id: response.body.id } });
    expect(row?.media_key).toBe(response.body.media_key);
    const onDisk = await fs.readFile(path.join(mediaRoot, response.body.media_key as string));
    expect(onDisk.equals(served)).toBe(true);
  });

  it('uploads PNG and WebP with no location and strips ancillary chunks', async () => {
    const png = await uploadImage(tokens.alice, withPngMetadata(imageBuffer(PNG)), 'image/png', {
      caption: 'Locationless fixture',
    });
    expect(png.status).toBe(201);
    expect(png.body.lat).toBeNull();
    expect(png.body.lng).toBeNull();
    expect(png.body.title).toBeNull();
    expect(png.body.media_key).toMatch(/\.png$/);

    const pngMedia = await request(app).get(png.body.photo_url);
    expect(pngMedia.status).toBe(200);
    expect(pngMedia.headers['content-type']).toContain('image/png');
    const pngBytes = pngMedia.body as Buffer;
    expect(pngBytes.includes(Buffer.from('eXIf'))).toBe(false);
    expect(pngBytes.includes(Buffer.from('tEXt'))).toBe(false);
    expect(pngBytes.includes(Buffer.from('private note'))).toBe(false);

    const webp = await uploadImage(tokens.alice, withWebpExif(imageBuffer(WEBP)), 'image/webp');
    expect(webp.status).toBe(201);
    expect(webp.body.media_key).toMatch(/\.webp$/);
    const webpMedia = await request(app).get(webp.body.photo_url);
    expect(webpMedia.status).toBe(200);
    expect(webpMedia.headers['content-type']).toContain('image/webp');
    expect((webpMedia.body as Buffer).includes(Buffer.from('EXIF'))).toBe(false);
  });

  it('rejects wrong types, malformed bytes, oversized images and unsafe paths', async () => {
    const wrongType = await uploadImage(tokens.alice, imageBuffer(PNG), 'image/jpeg');
    expect(wrongType.status).toBe(400);

    const declaredUnsupported = await uploadImage(tokens.alice, imageBuffer(PNG), 'image/svg+xml');
    expect(declaredUnsupported.status).toBe(400);

    const malformed = await uploadImage(
      tokens.alice,
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('garbage')]),
      'image/png',
    );
    expect(malformed.status).toBe(400);

    const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1, 0xff);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    const tooLarge = await uploadImage(tokens.alice, oversized, 'image/jpeg');
    expect(tooLarge.status).toBe(413);

    const guest = await request(app).post('/api/spots').send({
      photo_base64: imageBuffer(PNG).toString('base64'),
      photo_mime: 'image/png',
    });
    expect(guest.status).toBe(401);

    for (const key of [
      '..%2f..%2fetc%2fpasswd',
      '..%2f..%2fpackage.json',
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg',
      'not-a-key.jpg',
    ]) {
      const response = await request(app).get(`/api/media/${key}`);
      expect(response.status).toBe(404);
    }
  });

  it('enforces owner-only edit/delete and removes public media on delete', async () => {
    const created = await uploadImage(tokens.alice, imageBuffer(PNG), 'image/png', {
      caption: 'Owner test',
      lat: 1.5,
      lng: 2.5,
    });
    expect(created.status).toBe(201);
    const id = created.body.id as number;

    const guestEdit = await request(app).put(`/api/spots/${id}`).send({ caption: 'nope' });
    expect(guestEdit.status).toBe(401);
    const otherEdit = await request(app)
      .put(`/api/spots/${id}`)
      .set('Authorization', `Bearer ${tokens.bob}`)
      .send({ caption: 'nope' });
    expect(otherEdit.status).toBe(403);
    const otherDelete = await request(app)
      .delete(`/api/spots/${id}`)
      .set('Authorization', `Bearer ${tokens.bob}`);
    expect(otherDelete.status).toBe(403);

    const clearLocation = await request(app)
      .put(`/api/spots/${id}`)
      .set('Authorization', `Bearer ${tokens.alice}`)
      .send({ caption: 'Edited caption', lat: null, lng: null, hashtags: '#edited' });
    expect(clearLocation.status).toBe(200);
    expect(clearLocation.body.caption).toBe('Edited caption');
    expect(clearLocation.body.hashtags).toBe('#edited');
    expect(clearLocation.body.lat).toBeNull();

    const mediaUrl = created.body.photo_url as string;
    expect((await request(app).get(mediaUrl)).status).toBe(200);
    const deleted = await request(app)
      .delete(`/api/spots/${id}`)
      .set('Authorization', `Bearer ${tokens.alice}`);
    expect(deleted.status).toBe(204);
    expect((await request(app).get(mediaUrl)).status).toBe(404);
    await expect(prisma.photoSpot.findUnique({ where: { id } })).resolves.toBeNull();
    await expect(fs.stat(path.join(mediaRoot, created.body.media_key as string))).rejects.toThrow();
  });

  it('leaves no visible orphan when the database insert fails', async () => {
    const before = await fs.readdir(mediaRoot);
    const createSpy = jest
      .spyOn(prisma.photoSpot, 'create')
      .mockRejectedValueOnce(new Error('forced insert failure'));

    const response = await uploadImage(tokens.alice, imageBuffer(PNG), 'image/png', {
      caption: 'must not persist',
    });
    createSpy.mockRestore();

    expect(response.status).toBe(500);
    const after = await fs.readdir(mediaRoot);
    expect(after.sort()).toEqual(before.sort());
    const leaked = await prisma.photoSpot.findFirst({ where: { caption: 'must not persist' } });
    expect(leaked).toBeNull();
  });

  it('keeps legacy URL spots and locationless rows readable', async () => {
    const legacy = await prisma.photoSpot.create({
      data: {
        user_id: (await prisma.user.findUniqueOrThrow({ where: { email: accounts.alice.email } })).id,
        title: 'Legacy URL row',
        lat: 25,
        lng: 121,
        photo_url: 'https://example.com/legacy.jpg',
      },
    });
    const detail = await request(app).get(`/api/spots/${legacy.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.photo_url).toBe('https://example.com/legacy.jpg');
    expect(detail.body.likeCount).toBe(0);

    const listing = await request(app).get('/api/spots');
    expect(listing.status).toBe(200);
    const ids = (listing.body as Array<{ id: number }>).map((spot) => spot.id);
    expect(ids).toContain(legacy.id);

    const noLocation = await prisma.photoSpot.create({
      data: {
        user_id: legacy.user_id,
        title: null,
        lat: null,
        lng: null,
        photo_url: 'https://example.com/no-location.jpg',
      },
    });
    const noLocationDetail = await request(app).get(`/api/spots/${noLocation.id}`);
    expect(noLocationDetail.status).toBe(200);
    expect(noLocationDetail.body.lat).toBeNull();
    expect(noLocationDetail.body.lng).toBeNull();
  });

  it('persists idempotent likes and reports real counts / likedByMe', async () => {
    const created = await uploadImage(tokens.alice, imageBuffer(PNG), 'image/png');
    const spotId = created.body.id as number;

    const guestLike = await request(app).post(`/api/spots/${spotId}/like`);
    expect(guestLike.status).toBe(401);

    const first = await request(app)
      .post(`/api/spots/${spotId}/like`)
      .set('Authorization', `Bearer ${tokens.alice}`);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ liked: true, likeCount: 1 });
    const duplicate = await request(app)
      .post(`/api/spots/${spotId}/like`)
      .set('Authorization', `Bearer ${tokens.alice}`);
    expect(duplicate.body).toEqual({ liked: true, likeCount: 1 });

    const second = await request(app)
      .post(`/api/spots/${spotId}/like`)
      .set('Authorization', `Bearer ${tokens.bob}`);
    expect(second.body).toEqual({ liked: true, likeCount: 2 });

    const viewer = await request(app)
      .get(`/api/spots/${spotId}`)
      .set('Authorization', `Bearer ${tokens.alice}`);
    expect(viewer.body.likeCount).toBe(2);
    expect(viewer.body.likedByMe).toBe(true);
    const guestView = await request(app).get(`/api/spots/${spotId}`);
    expect(guestView.body.likeCount).toBe(2);
    expect(guestView.body.likedByMe).toBe(false);

    const unlike = await request(app)
      .delete(`/api/spots/${spotId}/like`)
      .set('Authorization', `Bearer ${tokens.alice}`);
    expect(unlike.body).toEqual({ liked: false, likeCount: 1 });
    const unlikeAgain = await request(app)
      .delete(`/api/spots/${spotId}/like`)
      .set('Authorization', `Bearer ${tokens.alice}`);
    expect(unlikeAgain.body).toEqual({ liked: false, likeCount: 1 });

    const reconnected = await prisma.like.count({ where: { spot_id: spotId } });
    expect(reconnected).toBe(1);
  });

  it('supports bounded plain-text comments, pagination and delete-own', async () => {
    const created = await uploadImage(tokens.alice, imageBuffer(PNG), 'image/png');
    const spotId = created.body.id as number;

    const guestList = await request(app).get(`/api/spots/${spotId}/comments`);
    expect(guestList.status).toBe(200);
    expect(guestList.body).toEqual({ comments: [], nextCursor: null, total: 0 });

    const guestCreate = await request(app)
      .post(`/api/spots/${spotId}/comments`)
      .send({ body: 'hello' });
    expect(guestCreate.status).toBe(401);

    const empty = await request(app)
      .post(`/api/spots/${spotId}/comments`)
      .set('Authorization', `Bearer ${tokens.alice}`)
      .send({ body: '   ' });
    expect(empty.status).toBe(400);
    const tooLong = await request(app)
      .post(`/api/spots/${spotId}/comments`)
      .set('Authorization', `Bearer ${tokens.alice}`)
      .send({ body: 'x'.repeat(501) });
    expect(tooLong.status).toBe(400);

    const literal = '<b>not html</b>';
    const first = await request(app)
      .post(`/api/spots/${spotId}/comments`)
      .set('Authorization', `Bearer ${tokens.alice}`)
      .send({ body: literal });
    expect(first.status).toBe(201);
    expect(first.body.body).toBe(literal);
    expect(first.body.isMine).toBe(true);
    expect(first.body.user).toEqual({ username: accounts.alice.username });

    const ids: number[] = [first.body.id];
    for (const body of ['second', 'third', 'fourth']) {
      const response = await request(app)
        .post(`/api/spots/${spotId}/comments`)
        .set('Authorization', `Bearer ${tokens.alice}`)
        .send({ body });
      expect(response.status).toBe(201);
      ids.push(response.body.id);
    }

    const pageOne = await request(app).get(`/api/spots/${spotId}/comments?limit=2`);
    expect(pageOne.body.comments).toHaveLength(2);
    expect(pageOne.body.total).toBe(4);
    expect(pageOne.body.nextCursor).toBe(ids[1]);
    const pageTwo = await request(app).get(
      `/api/spots/${spotId}/comments?limit=2&cursor=${pageOne.body.nextCursor}`,
    );
    expect(pageTwo.body.comments).toHaveLength(2);
    expect(pageTwo.body.nextCursor).toBeNull();

    const otherDelete = await request(app)
      .delete(`/api/spots/${spotId}/comments/${first.body.id}`)
      .set('Authorization', `Bearer ${tokens.bob}`);
    expect(otherDelete.status).toBe(403);
    const ownerDelete = await request(app)
      .delete(`/api/spots/${spotId}/comments/${first.body.id}`)
      .set('Authorization', `Bearer ${tokens.alice}`);
    expect(ownerDelete.status).toBe(204);
    const afterDelete = await request(app).get(`/api/spots/${spotId}/comments`);
    expect(afterDelete.body.total).toBe(3);
  });

  it('keeps uploaded bytes and rows after a database reconnect', async () => {
    const created = await uploadImage(tokens.alice, imageBuffer(JPEG), 'image/jpeg', {
      caption: 'restart persistence',
    });
    expect(created.status).toBe(201);
    const url = created.body.photo_url as string;

    await prisma.$disconnect();
    await prisma.$connect();

    const detail = await request(app).get(`/api/spots/${created.body.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.caption).toBe('restart persistence');
    const media = await request(app).get(url);
    expect(media.status).toBe(200);
    expect(media.headers['content-type']).toContain('image/jpeg');
  });
});
