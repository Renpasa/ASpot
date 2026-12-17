# Full bookworm base ships OpenSSL 3, so Prisma generate selects the
# debian-openssl-3.0.x engine that matches the runtime libraries.
# Migrations/seeds are still applied from the host toolchain against the
# published DB port (see docker-compose.yml note).
FROM node:20-bookworm
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.30.3 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json ./
COPY src ./src
RUN pnpm build
EXPOSE 3000
# Migrations are applied from the host: DATABASE_URL=...55482/aesthetic_spot npx prisma migrate deploy
CMD ["node", "dist/server.js"]
