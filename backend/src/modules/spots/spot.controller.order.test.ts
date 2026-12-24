import request from 'supertest';
import app from '../../app';
import prisma from '../../shared/db';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';

jest.mock('../../shared/db', () => {
  const { mockDeep } = require('jest-mock-extended');
  return {
    __esModule: true,
    default: mockDeep(),
  };
});

const prismaMock = prisma as unknown as DeepMockProxy<PrismaClient>;

function tokenFor(id: number): string {
  return jwt.sign({ id, username: 'testuser' }, process.env.JWT_SECRET as string);
}

describe('Spot check order', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('PUT /api/spots/:id', () => {
    it('returns 403 for a non-owner even when the body is invalid', async () => {
      prismaMock.photoSpot.findUnique.mockResolvedValue({ id: 1, user_id: 2 } as never);

      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lat: 'not-a-number', title: 123, photo_url: 'not-a-url' });

      expect(response.status).toBe(403);
      expect(response.body).toHaveProperty('error', 'Forbidden: You can only edit your own spots');
      expect(prismaMock.photoSpot.update).not.toHaveBeenCalled();
    });

    it('returns 404 for a missing spot even when the body is invalid', async () => {
      prismaMock.photoSpot.findUnique.mockResolvedValue(null as never);

      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lat: 'not-a-number' });

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'Spot not found');
      expect(prismaMock.photoSpot.findUnique).toHaveBeenCalledTimes(1);
      expect(prismaMock.photoSpot.update).not.toHaveBeenCalled();
    });

    it('returns 400 for an invalid id before looking up the spot', async () => {
      const response = await request(app)
        .put('/api/spots/abc')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lat: 'not-a-number' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid spot ID');
      expect(prismaMock.photoSpot.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.photoSpot.update).not.toHaveBeenCalled();
    });

    it('checks latitude before longitude, title, and photo_url', async () => {
      prismaMock.photoSpot.findUnique.mockResolvedValue({ id: 1, user_id: 1 } as never);

      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lat: 91, lng: 181, title: 123, photo_url: 'not-a-url' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid latitude');
      expect(prismaMock.photoSpot.update).not.toHaveBeenCalled();
    });

    it('checks longitude before title and photo_url', async () => {
      prismaMock.photoSpot.findUnique.mockResolvedValue({ id: 1, user_id: 1 } as never);

      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lng: 181, title: 123, photo_url: 'not-a-url' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid longitude');
      expect(prismaMock.photoSpot.update).not.toHaveBeenCalled();
    });

    it('checks title before photo_url', async () => {
      prismaMock.photoSpot.findUnique.mockResolvedValue({ id: 1, user_id: 1 } as never);

      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ title: '   ', photo_url: 'not-a-url' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'title cannot be empty or whitespace only');
      expect(prismaMock.photoSpot.update).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/spots', () => {
    it('checks required fields before latitude validity', async () => {
      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lat: 91, lng: 20 });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'lat, lng, title, and photo_url are required');
      expect(prismaMock.photoSpot.create).not.toHaveBeenCalled();
    });

    it('checks title before latitude', async () => {
      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lat: 91, lng: 20, title: 123, photo_url: 'http://example.com/1.jpg' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'title must be a string');
      expect(prismaMock.photoSpot.create).not.toHaveBeenCalled();
    });

    it('converts both coordinates before it judges the latitude', async () => {
      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lat: 91, lng: { toString: 0 }, title: 'New Spot', photo_url: 'http://example.com/1.jpg' });

      expect(response.status).toBe(500);
      expect(prismaMock.photoSpot.create).not.toHaveBeenCalled();
    });

    it('checks latitude before longitude and photo_url', async () => {
      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({ lat: 91, lng: 181, title: 'New Spot', photo_url: 'not-a-url' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid latitude');
      expect(prismaMock.photoSpot.create).not.toHaveBeenCalled();
    });

    it('parses coordinates with parseFloat semantics', async () => {
      prismaMock.photoSpot.create.mockResolvedValue({ id: 1 } as never);

      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({
          place_id: 'place1',
          lat: '12abc',
          lng: '20xyz',
          title: 'New Spot',
          photo_url: 'http://example.com/1.jpg',
        });

      expect(response.status).toBe(201);
      expect(prismaMock.photoSpot.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ lat: 12, lng: 20 }),
        }),
      );
    });

    it('stores title.trim() while the zero-width strip is only used for the empty check', async () => {
      prismaMock.photoSpot.create.mockResolvedValue({ id: 1 } as never);

      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send({
          place_id: 'place1',
          lat: 10,
          lng: 20,
          title: '  hello\u200Bworld  ',
          photo_url: 'http://example.com/1.jpg',
        });

      expect(response.status).toBe(201);
      expect(prismaMock.photoSpot.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ title: 'hello\u200Bworld' }),
        }),
      );
    });
  });

  describe('GET /api/spots bounds', () => {
    it('parses bounds with parseFloat semantics', async () => {
      prismaMock.photoSpot.findMany.mockResolvedValue([] as never);

      const response = await request(app).get(
        '/api/spots?ne_lat=12abc&sw_lat=1&ne_lng=25&sw_lng=2',
      );

      expect(response.status).toBe(200);
      expect(prismaMock.photoSpot.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            lat: { lte: 12, gte: 1 },
            lng: { lte: 25, gte: 2 },
          },
        }),
      );
    });
  });

  describe('request body shapes', () => {
    it('POST with no body and no content type returns the required-fields error', async () => {
      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`);

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'lat, lng, title, and photo_url are required');
      expect(prismaMock.photoSpot.create).not.toHaveBeenCalled();
    });

    it('POST with a JSON array body returns the required-fields error', async () => {
      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send([]);

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'lat, lng, title, and photo_url are required');
      expect(prismaMock.photoSpot.create).not.toHaveBeenCalled();
    });

    it('POST with invalid JSON is rejected by the JSON parser before the controller', async () => {
      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .set('Content-Type', 'application/json')
        .send('{invalid');

      expect(response.status).toBe(400);
      expect(response.text).toContain('SyntaxError');
      expect(prismaMock.photoSpot.create).not.toHaveBeenCalled();
    });

    it('POST with a non-object JSON body is rejected by the JSON parser before the controller', async () => {
      const response = await request(app)
        .post('/api/spots')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .set('Content-Type', 'application/json')
        .send('null');

      expect(response.status).toBe(400);
      expect(response.text).toContain('SyntaxError');
      expect(prismaMock.photoSpot.create).not.toHaveBeenCalled();
    });

    it('PUT with no body and no content type updates with empty data', async () => {
      prismaMock.photoSpot.findUnique.mockResolvedValue({ id: 1, user_id: 1 } as never);
      prismaMock.photoSpot.update.mockResolvedValue({ id: 1 } as never);

      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`);

      expect(response.status).toBe(200);
      expect(prismaMock.photoSpot.update).toHaveBeenCalledWith({ where: { id: 1 }, data: {} });
    });

    it('PUT with a JSON array body updates with empty data', async () => {
      prismaMock.photoSpot.findUnique.mockResolvedValue({ id: 1, user_id: 1 } as never);
      prismaMock.photoSpot.update.mockResolvedValue({ id: 1 } as never);

      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .send([]);

      expect(response.status).toBe(200);
      expect(prismaMock.photoSpot.update).toHaveBeenCalledWith({ where: { id: 1 }, data: {} });
    });

    it('PUT with invalid JSON is rejected by the JSON parser before any spot check', async () => {
      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .set('Content-Type', 'application/json')
        .send('{invalid');

      expect(response.status).toBe(400);
      expect(response.text).toContain('SyntaxError');
      expect(prismaMock.photoSpot.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.photoSpot.update).not.toHaveBeenCalled();
    });

    it('PUT with a non-object JSON body is rejected by the JSON parser before any spot check', async () => {
      const response = await request(app)
        .put('/api/spots/1')
        .set('Authorization', `Bearer ${tokenFor(1)}`)
        .set('Content-Type', 'application/json')
        .send('null');

      expect(response.status).toBe(400);
      expect(response.text).toContain('SyntaxError');
      expect(prismaMock.photoSpot.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.photoSpot.update).not.toHaveBeenCalled();
    });
  });
});
