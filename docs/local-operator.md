# Local operator guide: disposable synthetic ASpot journey

This guide runs the **real ASpot backend and Vite frontend** against one isolated, disposable, loopback-only Postgres database. It is for local verification only and uses synthetic fixtures and synthetic credentials.

**Listener scope:** the backend API binds only to a literal loopback address, `127.0.0.1` by default, while preserving the existing `PORT` behavior (default `3000`). If `HOST` is set, it must be a literal IPv4 loopback address in `127.0.0.0/8` or the literal IPv6 loopback `::1`; hostnames such as `localhost`, wildcard addresses (`0.0.0.0`, `::`), IPv4-mapped addresses, zone IDs, and malformed or whitespace-padded values are rejected at startup before connecting to the database or listening. Do not expose the API port; keep both Postgres and the API loopback-only.

> **Destructive reset boundary:** `backend/prisma/core-journey-db.sh` drops and recreates the `public` schema, applies the committed migrations, and reseeds synthetic data. Run it **only** against a fresh, explicitly disposable Postgres container on loopback whose database is exactly `aspot_journey`.
>
> `core-journey-db.sh`, `core-journey-db-compat.sh`, `core-journey-db-proof.sh`, and direct `seed-core-journey.ts` invocation all fail closed before any pnpm/Prisma/temp-file/connection/destructive action unless **all** of the following are present:
>
> - `ASPOT_CORE_JOURNEY_DISPOSABLE=1`
> - a loopback `DATABASE_URL` (`127.0.0.1`, `localhost`, or `[::1]`) targeting exactly `aspot_journey` under the existing URL/query restrictions
> - a nonempty explicit `ASPOT_CORE_JOURNEY_OWNER_ID` (no whitespace/control characters)
> - a full 64-hex `ASPOT_CORE_JOURNEY_CONTAINER_ID`
> - a passing read-only `docker inspect --type=container <full-id>` attestation: exact ID match; running; official `postgres` image; labels `com.aspot.core-journey.test-only=true`, `com.aspot.core-journey.owner-id=<owner>`, `com.aspot.core-journey.database=aspot_journey`; `POSTGRES_DB=aspot_journey`; exactly one `5432/tcp` publish on host IP `127.0.0.1` whose host port matches the URL port (default `5432`); a bounded tmpfs (explicit `size=`, at most 384 MiB) at `/var/lib/postgresql/data`; no bind, host, or persistent volume mounts and no `volumesFrom`; restart policy `no`.
>
> Never point any guarded command at the existing Compose database (`aesthetic_spot` / volume `pgdata`), any other existing or retained database, or a remote host. Do not use `prisma migrate dev`, `prisma db push`, or `prisma db execute` as a shortcut. The guard never prints `DATABASE_URL`, credentials, or raw inspect output.

## Prerequisites

- Node.js 20 and `pnpm` 10.
- Local Docker for the fresh disposable `postgres:16-alpine` container below.
- No Google Maps API key, map service, OAuth provider, Pusher account, or other external key is required for the feed/photo/like/comment journey.

Run the commands below from the repository root unless a step changes directory. Complete the setup and guarded commands in one shell so the exported disposable identifiers remain set (or re-export them from the printed values if you open a new terminal).

## 1. Start a fresh, uniquely labeled disposable Postgres container

Choose a new unique owner ID and an unused loopback port (here `55432`, away from the Compose service's `5432`). Use exact labels tying the container to this owner and test-only database, publish only to `127.0.0.1`, cap memory/CPU, mount a **bounded tmpfs** for the data directory, and use `--rm` with `--restart=no`. There is no volume, no Compose service, and no reuse of an existing database. Capture the full 64-hex container ID printed by `docker run -d`:

```sh
export ASPOT_CORE_JOURNEY_OWNER_ID="aspot-journey-$(date +%s)-$$"
export PG_PORT=55432
export CONTAINER_ID="$(docker run --rm -d \
  --name "aspot-journey-$ASPOT_CORE_JOURNEY_OWNER_ID" \
  --restart=no \
  --memory=384m --cpus=1 \
  --label com.aspot.core-journey.test-only=true \
  --label "com.aspot.core-journey.owner-id=$ASPOT_CORE_JOURNEY_OWNER_ID" \
  --label com.aspot.core-journey.database=aspot_journey \
  --tmpfs /var/lib/postgresql/data:rw,noexec,nosuid,size=128m \
  -p "127.0.0.1:${PG_PORT}:5432" \
  -e POSTGRES_USER=journey \
  -e POSTGRES_PASSWORD=journey_local_synthetic \
  -e POSTGRES_DB=aspot_journey \
  postgres:16-alpine)"

test "${#CONTAINER_ID}" -eq 64 || { echo "unexpected container ID: $CONTAINER_ID" >&2; exit 1; }
export ASPOT_CORE_JOURNEY_CONTAINER_ID="$CONTAINER_ID"
printf 'owner=%s\ncontainer=%s\n' "$ASPOT_CORE_JOURNEY_OWNER_ID" "$CONTAINER_ID"
```

The values above are synthetic local-only values, not real credentials. If port `55432` or the generated name is already in use, choose another unused loopback port or fresh owner ID and use it consistently in the `DATABASE_URL` and cleanup commands below. Do not reuse the Compose service's container, database, or volume.

Wait until the new container accepts connections (using its captured full ID):

```sh
until docker exec "$CONTAINER_ID" pg_isready -U journey -d aspot_journey >/dev/null 2>&1; do sleep 1; done
```

## 2. Install dependencies and configure the disposable backend environment

```sh
(cd backend && pnpm install && pnpm exec prisma generate)
(cd frontend && pnpm install)
```

Create `backend/.env` (gitignored) for this disposable database. The values below are **synthetic local-only values**, not real secrets. `HOST` is optional; leaving it unset still binds to `127.0.0.1`, and setting it is accepted only for a literal loopback address (`127.0.0.0/8` or `::1`):

```sh
export DATABASE_URL="postgresql://journey:journey_local_synthetic@127.0.0.1:${PG_PORT}/aspot_journey?schema=public"
export ASPOT_CORE_JOURNEY_DISPOSABLE=1

cat > backend/.env <<EOF
PORT=3000
HOST=127.0.0.1
DATABASE_URL="postgresql://journey:journey_local_synthetic@127.0.0.1:${PG_PORT}/aspot_journey?schema=public"
JWT_SECRET="local-synthetic-jwt-secret-not-for-production"
EOF
```

If you already maintain a local `backend/.env` that points elsewhere, preserve it and pass the variables inline instead of overwriting it. `GOOGLE_MAPS_API_KEY` is not needed here; leave it unset for this journey. Do not set `HOST` to any non-loopback value.

## 3. Apply the guarded migrations and seed synthetic fixtures

From `backend/`, validate the target and disposable container ownership first. `--check` runs the read-only `docker inspect --type=container` attestation and opens no temp files, pnpm/Prisma process, or database connection:

```sh
cd backend
ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
  DATABASE_URL="$DATABASE_URL" \
  ASPOT_CORE_JOURNEY_OWNER_ID="$ASPOT_CORE_JOURNEY_OWNER_ID" \
  ASPOT_CORE_JOURNEY_CONTAINER_ID="$ASPOT_CORE_JOURNEY_CONTAINER_ID" \
  ./prisma/core-journey-db.sh --check
```

Then run the guarded destructive initializer **once against this fresh disposable container**. It resets the disposable `public` schema, runs `prisma migrate deploy`, verifies the schema, and seeds the synthetic fixtures:

```sh
ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
  DATABASE_URL="$DATABASE_URL" \
  ASPOT_CORE_JOURNEY_OWNER_ID="$ASPOT_CORE_JOURNEY_OWNER_ID" \
  ASPOT_CORE_JOURNEY_CONTAINER_ID="$ASPOT_CORE_JOURNEY_CONTAINER_ID" \
  ./prisma/core-journey-db.sh
```

`core-journey-db-compat.sh`, `core-journey-db-proof.sh`, and direct `ts-node prisma/seed-core-journey.ts` require the same four variables and positive container attestation. If an attestation check fails, fix the fresh container labels/port/tmpfs/ID rather than bypassing the guard.

The seed creates these synthetic local accounts:

- Reader: email `journey.reader@example.test`, password `JourneyPass123!` (username `journey_reader`)
- Owner: email `journey.owner@example.test`, password `JourneyPass123!` (username `journey_owner`)

These credentials are committed synthetic test data; never reuse them outside this disposable local database.

## 4. Start the real backend and Vite frontend

Terminal 1 — real backend entrypoint `src/server.ts` via `pnpm dev` (port `3000`, loopback bind):

```sh
cd backend
pnpm dev
```

`src/server.ts` loads `backend/.env`. Required variables are `DATABASE_URL` and `JWT_SECRET`; `PORT` defaults to `3000` as before, and `HOST` defaults to `127.0.0.1`. Without a `.env` file, pass them inline:

```sh
cd backend
DATABASE_URL="postgresql://journey:journey_local_synthetic@127.0.0.1:55432/aspot_journey?schema=public" \
JWT_SECRET="local-synthetic-jwt-secret-not-for-production" \
PORT=3000 HOST=127.0.0.1 pnpm dev
```

The backend refuses a malformed or non-loopback `HOST` before connecting to the database or listening. It binds only a literal loopback address (`127.0.0.0/8` IPv4 or `::1` IPv6; default `127.0.0.1`). Wait for `Database connected successfully.` and `Server is running on port 3000` (`curl http://127.0.0.1:3000/health` returns `{"status":"ok"}`).

Terminal 2 — Vite frontend entrypoint `pnpm dev` (default `http://localhost:5173`):

```sh
cd frontend
pnpm dev
```

No frontend `.env` is required: `VITE_API_BASE_URL` defaults to `http://localhost:3000/api`, which matches the backend command above. If you change the backend port, set `VITE_API_BASE_URL="http://localhost:<port>/api"` in `frontend/.env` (gitignored) or inline before `pnpm dev`. Do not set `VITE_GOOGLE_MAPS_API_KEY`; the map stays hidden by default and is not needed.

## 5. Verify the visible UI journey

1. Open `http://localhost:5173`. The map is hidden by default; the feed under **Photo Spots** shows locally served synthetic fixture photo cards with no visible card text. Do not click **Show map**.
2. Click **Login / Register**, enter `journey.reader@example.test` / `JourneyPass123!` in the **Login to Aesthetic Spot** dialog, and click **Sign In**. The header shows `Welcome, journey_reader` and **Logout**.
3. Click a feed card showing the landscape fixture photo (`/demo-photos/01-mountain-lake.jpg`, the cloud-sea mountain photo). The photo detail dialog opens (the URL gains `?spot=<id>`); confirm the detail title is **Core Journey Landscape**, and that it shows the photo, **Best time: Golden hour**, composition tips, and **Likes and comments** with 25 seeded comments. Filler cards now cycle through bundled real photos, so open the cloud-sea mountain card specifically; if another photo opens, use **Back to photos** and pick that card.
4. In **Likes and comments**, click **Like**: the button changes to **Unlike**, the count increments, and the status reads `You liked this photo spot.` Then enter a comment in **Add a comment** (for example `Synthetic UI comment`) and click **Post comment**: the status reads `Comment posted.` and your comment appears at the top of **Comments** under `journey_reader`.
5. Reload the page. The `?spot=<id>` link reopens the same detail dialog (if you closed it, open a landscape fixture photo card again and confirm the detail title is **Core Journey Landscape**). Confirm the button still reads **Unlike**, the like count is unchanged from before reload, and your comment is still listed. That persists through the real Postgres database.

## 6. Clean up

Stop both dev servers with `Ctrl+C`, then remove **this disposable container by its captured full ID** and verify removal:

```sh
docker rm -f "$CONTAINER_ID" || true
if docker inspect --type=container "$CONTAINER_ID" >/dev/null 2>&1; then
  echo "error: disposable container $CONTAINER_ID still exists" >&2
else
  echo "disposable container removed"
fi
unset DATABASE_URL ASPOT_CORE_JOURNEY_DISPOSABLE ASPOT_CORE_JOURNEY_OWNER_ID ASPOT_CORE_JOURNEY_CONTAINER_ID CONTAINER_ID PG_PORT
```

Because the container was started with `--rm`, `--restart=no`, and a tmpfs data directory with no volume, its database data is discarded with it. If you created `backend/.env` only for this flow, remove it or restore your previous local environment file. Do **not** run `docker compose down -v` or delete the existing Compose volume `pgdata`; leave the existing Compose database, other containers, and any retained databases untouched.

## Local-only limitations

- Synthetic, loopback-only setup for local development; not a production, staging, or deployed configuration. Do not expose the container beyond `127.0.0.1` or the API beyond a literal loopback address, and do not reuse these synthetic credentials.
- No Google Maps key or map service is configured. Feed, photo details, likes, and comments work without Maps while the map stays hidden; **Show map**, marker clustering, geocoding, and map-based spot creation are outside this journey and must not be faked or enabled for it.
- No volume persistence: the data directory is a bounded tmpfs and removing the container loses writes. Re-running `core-journey-db.sh` resets and reseeds only the disposable `aspot_journey` database after the ownership guard passes.
- The core fixture images are local files under `frontend/public/core-journey-fixtures/`. The separate **Core Journey Broken Source** fixture intentionally fails and may fall back to an external placeholder URL; it is not part of this journey.
