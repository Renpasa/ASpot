if (!process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is not set. Refusing to start.');
}

export const JWT_SECRET = process.env.JWT_SECRET;
