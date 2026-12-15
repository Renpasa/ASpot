# Local operator guide: disposable synthetic ASpot journey

This guide runs the **real ASpot backend and Vite frontend** against one isolated, disposable, loopback-only Postgres database. It is for local verification only and uses synthetic fixtures and synthetic credentials.

**Listener scope:** the database port in this guide is published only on loopback. The current backend entrypoint calls `app.listen(PORT)` without a host, so setting `PORT` does not bind the API to loopback; the proof accessed it through `127.0.0.1`, but the backend listener itself may accept connections on other interfaces. Do not expose the API port or run this recipe on a shared/untrusted host. Strict API loopback isolation requires a separate host-binding code change and fresh verification.

> **Destructive reset boundary:** `backend/prisma/core-journey-db.sh` drops and recreates the `public` schema, applies the committed migrations, and reseeds synthetic data. Run it **only** against an empty disposable Postgres on loopback whose database is exactly `aspot_journey`.
>
> Never point it at the existing Compose database (`aesthetic_spot` / volume `pgdata`), any other existing or retained database, or a remote host. Do not use `prisma migrate dev`, `prisma db push`, or `prisma db execute` as a shortcut. The committed guard requires `ASPOT_CORE_JOURNEY_DISPOSABLE=1`, a loopback `DATABASE_URL` (`127.0.0.1`, `localhost`, or `[::1]`), and the exact database name `aspot_journey`; it refuses anything else before touching the database.

## Prerequisites

- Node.js 20 and `pnpm` 10.
- Docker for the disposable Postgres container below.
- No Google Maps API key, map service, OAuth provider, Pusher account, or other external key is required for the feed/photo/like/comment journey.

Run the commands below from the repository root unless a step changes directory.

## 1. Start a disposable Postgres container

Use a fresh container name and an unused loopback port (here `aspot-journey-pg` on `55432`, away from the Compose service's `5432`). `--rm` plus the absence of `-v`/`--volume` means no volume persists; the container is bounded to **384 MiB and 1 CPU** and publishes only to loopback:

```sh
docker run --rm -d \
  --name aspot-journey-pg \
  --memory=384m --cpus=1 \
  -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=journey \
  -e POSTGRES_PASSWORD=journey_local_synthetic \
  -e POSTGRES_DB=aspot_journey \
  postgres:16-alpine
```

Wait until it accepts connections:

```sh
until docker exec aspot-journey-pg pg_isready -U journey -d aspot_journey >/dev/null 2>&1; do sleep 1; done
```

If port `55432` or the container name is already in use, choose another unused loopback port/name and update the `DATABASE_URL` and cleanup commands consistently. Do not reuse the Compose service's container, database, or volume.

## 2. Install dependencies and configure the disposable backend environment

```sh
(cd backend && pnpm install && pnpm exec prisma generate)
(cd frontend && pnpm install)
```

Create `backend/.env` (gitignored) for this disposable database. The values below are **synthetic local-only values**, not real secrets:

```sh
cat > backend/.env <<'EOF'
PORT=3000
DATABASE_URL="postgresql://journey:journey_local_synthetic@127.0.0.1:55432/aspot_journey?schema=public"
JWT_SECRET="local-synthetic-jwt-secret-not-for-production"
EOF
```

If you already maintain a local `backend/.env` that points elsewhere, preserve it and pass the variables inline instead of overwriting it. `GOOGLE_MAPS_API_KEY` is not needed here; leave it unset for this journey.

## 3. Apply the guarded migrations and seed synthetic fixtures

From `backend/`, validate the target first (no connection is opened):

```sh
cd backend
ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
  DATABASE_URL="postgresql://journey:journey_local_synthetic@127.0.0.1:55432/aspot_journey?schema=public" \
  ./prisma/core-journey-db.sh --check
```

Then run the guarded destructive initializer **once against this disposable container**. It resets the disposable `public` schema, runs `prisma migrate deploy`, verifies the schema, and seeds the synthetic fixtures:

```sh
ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
  DATABASE_URL="postgresql://journey:journey_local_synthetic@127.0.0.1:55432/aspot_journey?schema=public" \
  ./prisma/core-journey-db.sh
```

The seed creates these synthetic local accounts:

- Reader: email `journey.reader@example.test`, password `JourneyPass123!` (username `journey_reader`)
- Owner: email `journey.owner@example.test`, password `JourneyPass123!` (username `journey_owner`)

These credentials are committed synthetic test data; never reuse them outside this disposable local database.

## 4. Start the real backend and Vite frontend

Terminal 1 — real backend entrypoint `src/server.ts` via `pnpm dev` (port 3000):

```sh
cd backend
pnpm dev
```

`src/server.ts` loads `backend/.env`. Required variables are `DATABASE_URL` and `JWT_SECRET`; `PORT` defaults to `3000`. Without a `.env` file, pass them inline:

```sh
cd backend
DATABASE_URL="postgresql://journey:journey_local_synthetic@127.0.0.1:55432/aspot_journey?schema=public" \
JWT_SECRET="local-synthetic-jwt-secret-not-for-production" \
PORT=3000 pnpm dev
```

Wait for `Database connected successfully.` and `Server is running on port 3000` (`curl http://localhost:3000/health` returns `{"status":"ok"}`).

Terminal 2 — Vite frontend entrypoint `pnpm dev` (default `http://localhost:5173`):

```sh
cd frontend
pnpm dev
```

No frontend `.env` is required: `VITE_API_BASE_URL` defaults to `http://localhost:3000/api`, which matches the backend command above. If you change the backend port, set `VITE_API_BASE_URL="http://localhost:<port>/api"` in `frontend/.env` (gitignored) or inline before `pnpm dev`. Do not set `VITE_GOOGLE_MAPS_API_KEY`; the map stays hidden by default and is not needed.

## 5. Verify the visible UI journey

1. Open `http://localhost:5173`. The map is hidden by default; the feed under **Photo Spots** shows locally served synthetic fixture cards, including **Core Journey Landscape**. Do not click **Show map**.
2. Click **Login / Register**, enter `journey.reader@example.test` / `JourneyPass123!` in the **Login to Aesthetic Spot** dialog, and click **Sign In**. The header shows `Welcome, journey_reader` and **Logout**.
3. Click the **Core Journey Landscape** card. The photo detail dialog opens (the URL gains `?spot=<id>`), showing the photo, **Best time: Golden hour**, composition tips, and **Likes and comments** with 25 seeded comments.
4. In **Likes and comments**, click **Like**: the button changes to **Unlike**, the count increments, and the status reads `You liked this photo spot.` Then enter a comment in **Add a comment** (for example `Synthetic UI comment`) and click **Post comment**: the status reads `Comment posted.` and your comment appears at the top of **Comments** under `journey_reader`.
5. Reload the page. The `?spot=<id>` link reopens the same detail dialog (if you closed it, click **Core Journey Landscape** again). Confirm the button still reads **Unlike**, the like count is unchanged from before reload, and your comment is still listed. That persists through the real Postgres database.

## 6. Clean up

Stop both dev servers with `Ctrl+C`, then remove the disposable container:

```sh
docker rm -f aspot-journey-pg
```

Because the container was started with `--rm` and no volume, its database data is discarded with it. If you created `backend/.env` only for this flow, remove it or restore your previous local environment file. Do **not** run `docker compose down -v` or delete the existing Compose volume `pgdata`; leave the existing Compose database and any retained databases untouched.

## Local-only limitations

- Synthetic, loopback-only setup for local development; not a production, staging, or deployed configuration. Do not expose the container beyond `127.0.0.1` or reuse these synthetic credentials.
- No Google Maps key or map service is configured. Feed, photo details, likes, and comments work without Maps while the map stays hidden; **Show map**, marker clustering, geocoding, and map-based spot creation are outside this journey and must not be faked or enabled for it.
- No volume persistence: removing the container loses writes. Re-running `core-journey-db.sh` resets and reseeds only the disposable `aspot_journey` database.
- The core fixture images are local files under `frontend/public/core-journey-fixtures/`. The separate **Core Journey Broken Source** fixture intentionally fails and may fall back to an external placeholder URL; it is not part of this journey.
