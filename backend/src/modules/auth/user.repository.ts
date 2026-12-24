import prisma from '../../shared/db';

export function findUserByEmailOrUsername(email: string, username: string) {
  return prisma.user.findFirst({
    where: {
      OR: [{ email }, { username }],
    },
  });
}

export function createUser(username: string, email: string, passwordHash: string) {
  return prisma.user.create({
    data: {
      username,
      email,
      password_hash: passwordHash,
    },
  });
}

export function findUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email },
  });
}
