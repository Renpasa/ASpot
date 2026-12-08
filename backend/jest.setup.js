process.env.JWT_SECRET = "test_secret";

// Integration tests may use a dedicated disposable URL; Prisma reads DATABASE_URL.
if (!process.env.DATABASE_URL && process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
