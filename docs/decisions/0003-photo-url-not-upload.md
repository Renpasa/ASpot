# 0003 — Spots store an external image URL; there is no file upload

Status: superseded by [0007](0007-photo-upload.md).

## Context

The `PhotoSpot` model has a `photo_url` string and no storage fields, and the
restoration plan kept photo upload explicitly out of scope
(`backend/prisma/schema.prisma`; `docs/restoration/v1/RESTORATION_PLAN.md`).

## Decision

A spot's photo is an external URL validated as an image URL. The server
stores the string and never downloads, proxies, or stores the image bytes.

## Consequences

- No upload endpoint, multipart parsing, or object storage exists to secure.
- Broken or hotlinked images are a display problem, handled in the frontend.
- Adding upload later is a new decision and a new security review.
