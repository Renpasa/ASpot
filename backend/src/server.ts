import dotenv from 'dotenv';
dotenv.config();

import app from './app';
import prisma from './db';
import { resolveApiHost, resolveApiPort } from './listener';

const PORT = resolveApiPort();

const startServer = async () => {
  try {
    const host = resolveApiHost();
    await prisma.$connect();
    console.log('Database connected successfully.');

    app.listen(Number(PORT), host, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
