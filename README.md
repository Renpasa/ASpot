# ASpot

[![CI](https://github.com/Renpasa/ASpot/actions/workflows/main.yml/badge.svg)](https://github.com/Renpasa/ASpot/actions/workflows/main.yml)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-336791?logo=postgresql&logoColor=white)

A photo-spot sharing application for discovering composition ideas on a map. Users can browse spots without an account, then sign in to add, edit, and share their own locations.

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [API](#api)
- [Project Structure](#project-structure)
- [Testing and CI](#testing-and-ci)
- [Notes and License](#notes-and-license)

## Overview

ASpot is a full-stack web application composed of a React single-page frontend and an Express REST API backed by PostgreSQL. The frontend combines a scrollable photo-spot list with an interactive Google Map; the backend handles authentication, ownership checks, image URL validation, and persistence through Prisma.

## Features

- Photo-first feed in natural aspect ratio; details open in a dialog and the map opens on demand.
- Discovery modes, including spots nearby with manual area choice when location is denied.
- Publish a photo by upload (JPEG, PNG or WebP, up to 10 MiB, metadata stripped on the server); title and location are optional.
- Likes, comments and hashtags; owners edit and delete their own spots.
- Google Maps marker clustering and map panning to the selected spot.
- Public browse and detail views; registration and login with email and password.
- Shareable spot links using `?spot=<id>` and a copy-link action.
- Image and request validation on the API.
- Ready-to-run local PostgreSQL service through Docker Compose.

## Architecture

```mermaid
flowchart LR
    Browser["React SPA<br/>(Vite + TypeScript)"] -->|Axios + Bearer JWT| API["Express REST API"]
    Browser -->|Google Maps JS API| Maps["Google Maps"]
    API --> Prisma["Prisma Client"]
    Prisma --> DB[(PostgreSQL 15)]
```

## Tech Stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Axios, `@vis.gl/react-google-maps`, marker clustering |
| Backend | Node.js, Express, TypeScript, Prisma, PostgreSQL, JWT, bcryptjs |
| Tooling | pnpm, Jest, Supertest, ESLint, GitHub Actions |
| Local database | PostgreSQL 15 via Docker Compose |

## Getting Started

### Prerequisites

- Node.js 20 or newer
- pnpm 10
- Docker (for the local PostgreSQL service) or a running PostgreSQL 15 instance

### 1. Clone and configure

```sh
git clone https://github.com/Renpasa/ASpot.git
cd ASpot

cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Set `JWT_SECRET`, `DATABASE_URL`, and `VITE_GOOGLE_MAPS_API_KEY` in the two `.env` files.

### 2. Start PostgreSQL

```sh
docker compose up -d
```

The included development database uses:

```text
postgresql://postgres:mysecretpassword@localhost:5432/aesthetic_spot?schema=public
```

Change the password for any shared or non-local environment.

### 3. Start the API

```sh
cd backend
pnpm install
pnpm exec prisma generate
pnpm exec prisma db push   # additive schema; no baseline migrations in this repo
pnpm seed                  # optional: demo rows and 12 labelled synthetic photos
pnpm dev
```

The API listens on `PORT` (default `3000`). Uploaded and seeded photos are written to `MEDIA_ROOT` (default `backend/media`, ignored by Git) and are served only while their spot exists. `backend/prisma/fixtures/provenance.json` records where the seed photos come from.

### 4. Start the frontend

In a second terminal:

```sh
cd frontend
pnpm install
pnpm dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`).

### Upgrade a database from before photo upload

Back it up, then run `pnpm exec prisma db push --accept-data-loss` in `backend`. Prisma warns about a unique rule on the new, empty `media_key` column; existing spots stay. Do not use `--force-reset`: it deletes all data.

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | API port |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string used by Prisma |
| `JWT_SECRET` | Yes | — | Secret used to sign JWT access tokens; the API refuses to start without it |
| `MEDIA_ROOT` | No | `backend/media` | Folder for uploaded and seeded photos |
| `GOOGLE_MAPS_API_KEY` | No | — | Present in the example file; current backend code does not read it |

### Frontend (`frontend/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_GOOGLE_MAPS_API_KEY` | Yes | — | Browser key for the Google Maps JavaScript API |
| `VITE_API_BASE_URL` | No | `http://localhost:3000/api` | Base URL for API requests |

## API

API routes use `http://localhost:3000/api` unless `VITE_API_BASE_URL` is overridden. The liveness check is served at the server root, `http://localhost:3000/health`.

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Liveness check; returns `{ "status": "ok" }` |
| `POST` | `/api/auth/register` | Public | Register with `username`, `email`, and `password` |
| `POST` | `/api/auth/login` | Public | Log in with `email` and `password`; returns a JWT and user |
| `GET` | `/api/spots` | Public | List spots; accepts optional bounding-box query parameters `ne_lat`, `sw_lat`, `ne_lng`, `sw_lng` |
| `GET` | `/api/spots/:id` | Public | Get one spot. Both reads add `likeCount`, `commentCount`, `likedByMe` and `isOwner` |
| `POST` | `/api/spots` | Bearer JWT | Create a spot, from `photo_url` with `title`, `lat`, `lng`, or from an uploaded `photo_base64` with `photo_mime` (other fields optional) |
| `PUT` | `/api/spots/:id` | Bearer JWT | Update a spot owned by the authenticated user |
| `DELETE` | `/api/spots/:id` | Bearer JWT | Delete a spot owned by the authenticated user |
| `GET` | `/api/spots/:id/comments` | Public | List comments, page by page |
| `POST` | `/api/spots/:id/comments` | Bearer JWT | Add a plain-text comment of 1 to 500 characters |
| `DELETE` | `/api/spots/:id/comments/:commentId` | Bearer JWT | Delete your own comment |
| `POST`, `DELETE` | `/api/spots/:id/like` | Bearer JWT | Like or unlike; repeating it changes nothing |
| `GET` | `/api/media/:key` | Public | Photo of a published spot |

## Project Structure

```text
ASpot/
├── .github/workflows/main.yml   # CI checks for backend and frontend
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma        # User, PhotoSpot, comment and like models
│   │   └── seed.ts              # Optional local demo data
│   ├── src/
│   │   ├── controllers/         # Auth and spot handlers
│   │   ├── middlewares/         # JWT authentication
│   │   ├── routes/              # /api/auth and /api/spots
│   │   ├── utils/               # Validation helpers
│   │   ├── app.ts               # Express app and route mounting
│   │   └── server.ts            # HTTP server entry point
│   └── src/__tests__/           # Jest test suite
├── frontend/
│   └── src/
│       ├── api/                 # Axios client and request helpers
│       ├── components/          # Map, spot detail, forms, and auth modal
│       ├── context/             # Authentication state
│       ├── pages/               # MapPage
│       └── types/               # Shared frontend types
├── AGENTS.md                    # Coding-agent entry point and document map
├── ROADMAP.md                   # Current work index
├── docs/                        # PRODUCT / ARCHITECTURE / DESIGN / SECURITY, decisions/, archive/
│   └── restoration/v1/          # Frozen design and restoration evidence
└── docker-compose.yml           # Local PostgreSQL service
```

## Testing and CI

Run locally:

```sh
cd backend
pnpm test
TEST_DATABASE_URL=postgresql://... pnpm test:db   # needs a disposable PostgreSQL
pnpm run build

cd ../frontend
pnpm test:discovery
pnpm run lint
pnpm run build
```

The GitHub Actions workflow at `.github/workflows/main.yml` runs on pull requests to `main`:

- Backend: install dependencies, generate Prisma client, run Jest tests, and build.
- Frontend: install dependencies, run ESLint, and build with Vite.

## Notes and License

- This repository is licensed under the MIT License. See `LICENSE` for the full text.
- The local Docker Compose credentials and example environment values are for development only.
- Environment files are ignored by Git; do not commit real credentials or API keys.

## For developers and coding agents

Start at [`AGENTS.md`](AGENTS.md): it maps every question to one file — product ([`docs/PRODUCT.md`](docs/PRODUCT.md)), architecture ([`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)), UI rules ([`docs/DESIGN.md`](docs/DESIGN.md)), security ([`docs/SECURITY.md`](docs/SECURITY.md)), current work ([`ROADMAP.md`](ROADMAP.md)), and past decisions ([`docs/decisions/README.md`](docs/decisions/README.md)).
