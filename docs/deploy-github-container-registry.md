# GitHub Container Registry deployment

Tok Fxe can publish its existing production Docker images to GitHub Container Registry (GHCR) instead of using a hosted frontend deployment provider.

## What this does

- GitHub Actions builds the existing frontend and backend Dockerfiles after a push to `main`.
- Images are published as:
  - `ghcr.io/OWNER/tokfxe-web:latest`
  - `ghcr.io/OWNER/tokfxe-api:latest`
- A full commit-SHA tag is also published for each image.
- PostgreSQL remains on the self-hosted machine and is not included in the images.
- The workflow does not connect to or deploy to the production server.

## One-time GitHub configuration

In repository Settings → Secrets and variables → Actions → Variables, add the public Firebase web configuration variables used by the frontend Docker build:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

These are public client configuration values, not service-account credentials. Never add the Firebase service-account JSON, database password, LiveKit secret, or other server secrets as build arguments or repository variables.

## Pulling images on the self-hosted machine

After the GitHub Actions publish workflow succeeds, authenticate to GHCR if the packages are private, then pull the images. From the repository directory:

```bash
export GHCR_OWNER="yasrelounansa598-creator"
docker login ghcr.io
docker compose -f docker-compose.yml -f docker-compose.backend.yml -f docker-compose.ghcr.yml pull
```

Review the image tags and current compose configuration before applying an update. To use the registry images instead of local builds:

```bash
docker compose -f docker-compose.yml -f docker-compose.backend.yml -f docker-compose.ghcr.yml up -d
```

This command still uses the existing local `.env` / `backend/.env`, Firebase service-account file, and PostgreSQL volume. It does not run migrations automatically; follow the project's documented backup and migration procedure before any schema upgrade.

## Important limits

GHCR is an image registry, not a server host. The API, PostgreSQL, and LiveKit still need a reachable host. For this project, the existing self-hosted machine remains the runtime; GitHub Actions only builds and publishes versioned images. Do not run the update command until you have checked the workflow result, backup status, and migration notes.
