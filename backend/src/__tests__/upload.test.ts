import request from 'supertest';
import jwt from 'jsonwebtoken';
import type { Express } from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isValidPhotoSource } from '../utils/validation.util';

// Point uploads at a scratch directory before loading the app (the
// controller resolves its directory at module load).
const uploadsTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aspot-uploads-'));
process.env.ASPOT_UPLOADS_DIR = uploadsTmp;

let app: Express;

beforeAll(async () => {
  // Dynamic import is required here: ASPOT_UPLOADS_DIR must be set before
  // the app module (and its controller) loads, which a static import
  // cannot guarantee. This is the module-loading-boundary exception.
  app = (await import('../app')).default;
});

afterAll(() => {
  fs.rmSync(uploadsTmp, { recursive: true, force: true });
});

function signToken(): string {
  return jwt.sign({ id: 1, username: 'testuser' }, process.env.JWT_SECRET as string);
}

// Minimal byte sequences with correct magic numbers per format.
function fakeJpegBase64(): string {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]).toString('base64');
}
function fakePngBase64(): string {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(32, 2)]).toString('base64');
}

describe('POST /api/uploads', () => {
  it('returns 401 without a token', async () => {
    const response = await request(app)
      .post('/api/uploads')
      .send({ dataUrl: `data:image/jpeg;base64,${fakeJpegBase64()}` });

    expect(response.status).toBe(401);
  });

  it('stores a valid JPEG data URL and returns its /uploads path', async () => {
    const response = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${signToken()}`)
      .send({ dataUrl: `data:image/jpeg;base64,${fakeJpegBase64()}` });

    expect(response.status).toBe(201);
    expect(response.body.url).toMatch(/^\/uploads\/[A-Za-z0-9-]+\.jpg$/);
    expect(fs.existsSync(path.join(uploadsTmp, path.basename(response.body.url)))).toBe(true);
  });

  it('serves the stored file at the returned path', async () => {
    const created = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${signToken()}`)
      .send({ dataUrl: `data:image/png;base64,${fakePngBase64()}` });

    expect(created.status).toBe(201);
    const served = await request(app).get(created.body.url);
    expect(served.status).toBe(200);
    expect(served.body.length).toBeGreaterThan(0);
  });

  it('rejects content whose bytes do not match the declared type', async () => {
    const response = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${signToken()}`)
      .send({ dataUrl: `data:image/jpeg;base64,${fakePngBase64()}` });

    expect(response.status).toBe(400);
  });

  it('rejects non-image data URLs and missing dataUrl', async () => {
    const badMime = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${signToken()}`)
      .send({ dataUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' });
    expect(badMime.status).toBe(400);

    const missing = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${signToken()}`)
      .send({});
    expect(missing.status).toBe(400);
  });
});

describe('isValidPhotoSource', () => {
  it('accepts flat /uploads filenames and external image URLs', () => {
    expect(isValidPhotoSource('/uploads/abc-123.jpg')).toBe(true);
    expect(isValidPhotoSource('https://example.com/photo.jpg')).toBe(true);
  });

  it('rejects traversal, nested paths, and non-image sources', () => {
    expect(isValidPhotoSource('/uploads/../secret.jpg')).toBe(false);
    expect(isValidPhotoSource('/uploads/nested/x.jpg')).toBe(false);
    expect(isValidPhotoSource('/uploads/x.jpg?y=1')).toBe(false);
    expect(isValidPhotoSource('javascript:alert(1)')).toBe(false);
    expect(isValidPhotoSource('')).toBe(false);
  });
});
