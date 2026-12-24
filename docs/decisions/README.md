# Decisions — ASpot

One decision per file: context, decision, consequences, status.

- [0001](0001-pnpm-only.md) — pnpm is the only package manager.
- [0002](0002-jwt-fail-fast.md) — the API refuses to start without `JWT_SECRET`; no fallback secret.
- [0003](0003-photo-url-not-upload.md) — spots store an external image URL; there is no file upload.
- [0004](0004-image-url-validation-mirrored.md) — the image-URL rule is deliberately duplicated in frontend and backend.
- [0005](0005-mit-license.md) — the repository is MIT-licensed.
- [0006](0006-backend-by-business-module.md) — the backend is split by business module, with pure rules apart from database and HTTP.
