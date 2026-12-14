import request from 'supertest';
import app from '../app';
import prisma from '../db';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';

jest.mock('../db', () => {
  const { mockDeep } = require('jest-mock-extended');
  return {
    __esModule: true,
    default: mockDeep(),
  };
});

const SPOT_ID = 5;
const socialPrisma = prisma as unknown as DeepMockProxy<PrismaClient> & {
  spotLike: {
    upsert: jest.Mock;
    count: jest.Mock;
    findUnique: jest.Mock;
    deleteMany: jest.Mock;
  };
  comment: {
    findMany: jest.Mock;
    create: jest.Mock;
    findUnique: jest.Mock;
    deleteMany: jest.Mock;
  };
};

const withToken = (id: number) => ({
  Authorization: `Bearer ${jwt.sign({ id, username: `user-${id}` }, process.env.JWT_SECRET as string)}`,
});

const existingSpot = () => {
  socialPrisma.photoSpot.findUnique.mockResolvedValue({
    id: SPOT_ID,
    user_id: 1,
    place_id: null,
    lat: 0,
    lng: 0,
    title: 'Test spot',
    photo_url: 'https://example.test/spot.jpg',
    best_time: null,
    composition_tips: null,
  });
};

describe('Photo spot social routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requires authentication for all social writes', async () => {
    const responses = await Promise.all([
      request(app).post(`/api/spots/${SPOT_ID}/likes`),
      request(app).delete(`/api/spots/${SPOT_ID}/likes`),
      request(app).post(`/api/spots/${SPOT_ID}/comments`).send({ content: 'Nice light' }),
      request(app).delete(`/api/spots/${SPOT_ID}/comments/9`),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([401, 401, 401, 401]);
    expect(socialPrisma.spotLike.upsert).not.toHaveBeenCalled();
    expect(socialPrisma.comment.create).not.toHaveBeenCalled();
    expect(socialPrisma.comment.deleteMany).not.toHaveBeenCalled();
  });

  it('derives the like actor from the verified JWT, not the request body', async () => {
    existingSpot();
    socialPrisma.spotLike.upsert.mockResolvedValue({ id: 11 });
    socialPrisma.spotLike.count.mockResolvedValue(3);

    const response = await request(app)
      .post(`/api/spots/${SPOT_ID}/likes`)
      .set(withToken(42))
      .send({ user_id: 9001 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ liked: true, likeCount: 3 });
    expect(socialPrisma.spotLike.upsert).toHaveBeenCalledWith({
      where: { user_id_photo_spot_id: { user_id: 42, photo_spot_id: SPOT_ID } },
      update: {},
      create: { user_id: 42, photo_spot_id: SPOT_ID },
    });
  });

  it('keeps duplicate likes and unlikes idempotent and returns persisted counts', async () => {
    existingSpot();
    socialPrisma.spotLike.upsert.mockResolvedValue({ id: 11 });
    socialPrisma.spotLike.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);
    socialPrisma.spotLike.deleteMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const firstLike = await request(app).post(`/api/spots/${SPOT_ID}/likes`).set(withToken(42));
    const repeatedLike = await request(app).post(`/api/spots/${SPOT_ID}/likes`).set(withToken(42));
    const unlike = await request(app).delete(`/api/spots/${SPOT_ID}/likes`).set(withToken(42));
    const repeatedUnlike = await request(app).delete(`/api/spots/${SPOT_ID}/likes`).set(withToken(42));

    expect([firstLike.body, repeatedLike.body, unlike.body, repeatedUnlike.body]).toEqual([
      { liked: true, likeCount: 1 },
      { liked: true, likeCount: 1 },
      { liked: false, likeCount: 0 },
      { liked: false, likeCount: 0 },
    ]);
    expect(socialPrisma.spotLike.upsert).toHaveBeenCalledTimes(2);
    expect(socialPrisma.spotLike.deleteMany).toHaveBeenCalledTimes(2);
  });

  it('returns not found for a missing spot and rejects non-positive spot IDs', async () => {
    socialPrisma.photoSpot.findUnique.mockResolvedValue(null);

    const missing = await request(app)
      .post(`/api/spots/${SPOT_ID}/likes`)
      .set(withToken(42));
    const invalid = await request(app)
      .post('/api/spots/0/likes')
      .set(withToken(42));

    expect(missing.status).toBe(404);
    expect(invalid.status).toBe(400);
    expect(socialPrisma.spotLike.upsert).not.toHaveBeenCalled();
  });

  it('rejects blank, non-string, and over-limit comments', async () => {
    existingSpot();
    const invalidContent: unknown[] = ['   \n  ', 42, 'x'.repeat(1001)];

    const responses = await Promise.all(invalidContent.map((content) =>
      request(app)
        .post(`/api/spots/${SPOT_ID}/comments`)
        .set(withToken(42))
        .send({ content }),
    ));

    expect(responses.map(({ status }) => status)).toEqual([400, 400, 400]);
    expect(socialPrisma.comment.create).not.toHaveBeenCalled();
  });

  it('trims comments and returns only public author fields', async () => {
    existingSpot();
    socialPrisma.comment.create.mockResolvedValue({
      id: 17,
      content: 'Good composition',
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      user: {
        id: 42,
        username: 'photographer',
        email: 'private@example.test',
        password_hash: 'private-hash',
      },
    });

    const response = await request(app)
      .post(`/api/spots/${SPOT_ID}/comments`)
      .set(withToken(42))
      .send({ content: '  Good composition  ', user_id: 9001 });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: 17,
      content: 'Good composition',
      author: { id: 42, username: 'photographer' },
    });
    expect(JSON.stringify(response.body)).not.toContain('private@example.test');
    expect(JSON.stringify(response.body)).not.toContain('private-hash');
    expect(socialPrisma.comment.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { content: 'Good composition', user_id: 42, photo_spot_id: SPOT_ID },
      select: expect.objectContaining({
        user: { select: { id: true, username: true } },
      }),
    }));
  });

  it('allows only the JWT comment author to delete their comment', async () => {
    existingSpot();
    socialPrisma.comment.findUnique.mockResolvedValue({
      id: 17,
      photo_spot_id: SPOT_ID,
      user_id: 42,
    });
    socialPrisma.comment.deleteMany.mockResolvedValue({ count: 1 });

    const response = await request(app)
      .delete(`/api/spots/${SPOT_ID}/comments/17`)
      .set(withToken(42))
      .send({ user_id: 9001 });

    expect(response.status).toBe(204);
    expect(socialPrisma.comment.deleteMany).toHaveBeenCalledWith({
      where: { id: 17, photo_spot_id: SPOT_ID, user_id: 42 },
    });
  });

  it('rejects a non-positive comment ID before querying comments', async () => {
    const response = await request(app)
      .delete(`/api/spots/${SPOT_ID}/comments/0`)
      .set(withToken(42));

    expect(response.status).toBe(400);
    expect(socialPrisma.comment.findUnique).not.toHaveBeenCalled();
    expect(socialPrisma.comment.deleteMany).not.toHaveBeenCalled();
  });

  it('forbids deleting another author’s comment without changing it', async () => {
    existingSpot();
    socialPrisma.comment.findUnique.mockResolvedValue({
      id: 17,
      photo_spot_id: SPOT_ID,
      user_id: 7,
    });

    const response = await request(app)
      .delete(`/api/spots/${SPOT_ID}/comments/17`)
      .set(withToken(42));

    expect(response.status).toBe(403);
    expect(socialPrisma.comment.deleteMany).not.toHaveBeenCalled();
  });

  it('allows public social reads when an optional bearer token is expired', async () => {
    existingSpot();
    socialPrisma.spotLike.count.mockResolvedValue(3);
    socialPrisma.comment.findMany.mockResolvedValue([]);
    jest.spyOn(jwt, 'verify').mockImplementationOnce(((
      _token: string,
      _secret: jwt.Secret,
      callback: jwt.VerifyCallback,
    ) => {
      callback(new jwt.TokenExpiredError('jwt expired', new Date()));
      return undefined as never;
    }) as unknown as typeof jwt.verify);

    const response = await request(app)
      .get(`/api/spots/${SPOT_ID}/social`)
      .set('Authorization', 'Bearer expired.optional.token');

    expect(response.status).toBe(200);
    expect(response.body.likeCount).toBe(3);
    expect(response.body.likedByMe).toBe(false);
    expect(socialPrisma.spotLike.findUnique).not.toHaveBeenCalled();
  });

  it('still rejects an expired bearer token on required social writes', async () => {
    jest.spyOn(jwt, 'verify').mockImplementationOnce(((
      _token: string,
      _secret: jwt.Secret,
      callback: jwt.VerifyCallback,
    ) => {
      callback(new jwt.TokenExpiredError('jwt expired', new Date()));
      return undefined as never;
    }) as unknown as typeof jwt.verify);

    const response = await request(app)
      .post(`/api/spots/${SPOT_ID}/likes`)
      .set('Authorization', 'Bearer expired.required.token');

    expect(response.status).toBe(403);
    expect(socialPrisma.spotLike.upsert).not.toHaveBeenCalled();
  });

  it('serves public comments in bounded pages without private user fields', async () => {
    existingSpot();
    socialPrisma.spotLike.count.mockResolvedValue(6);
    socialPrisma.comment.findMany.mockResolvedValue(Array.from({ length: 21 }, (_, index) => ({
      id: 21 - index,
      content: `Comment ${index + 1}`,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      user: {
        id: 8,
        username: 'public-author',
        email: 'private@example.test',
        password_hash: 'private-hash',
      },
    })));

    const response = await request(app).get(`/api/spots/${SPOT_ID}/social`);

    expect(response.status).toBe(200);
    expect(response.body.likeCount).toBe(6);
    expect(response.body.likedByMe).toBe(false);
    expect(response.body.comments).toHaveLength(20);
    expect(response.body.comments[0].author).toEqual({ id: 8, username: 'public-author' });
    expect(response.body.nextCursor).toBe(2);
    expect(JSON.stringify(response.body)).not.toContain('private@example.test');
    expect(JSON.stringify(response.body)).not.toContain('private-hash');
    expect(socialPrisma.comment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { photo_spot_id: SPOT_ID },
      orderBy: { id: 'desc' },
      take: 21,
      select: expect.objectContaining({
        user: { select: { id: true, username: true } },
      }),
    }));
    expect(socialPrisma.spotLike.findUnique).not.toHaveBeenCalled();
  });

  it('returns the authenticated viewer’s persisted like state', async () => {
    existingSpot();
    socialPrisma.spotLike.count.mockResolvedValue(2);
    socialPrisma.spotLike.findUnique.mockResolvedValue({ id: 11 });
    socialPrisma.comment.findMany.mockResolvedValue([]);

    const response = await request(app)
      .get(`/api/spots/${SPOT_ID}/social`)
      .set(withToken(42));

    expect(response.status).toBe(200);
    expect(response.body.likedByMe).toBe(true);
    expect(socialPrisma.spotLike.findUnique).toHaveBeenCalledWith({
      where: { user_id_photo_spot_id: { user_id: 42, photo_spot_id: SPOT_ID } },
      select: { id: true },
    });
  });
});
