# Tokfxe self-hosting (initial web deployment)

This deploys the existing Tokfxe Vite application as a static web app using Docker.
It does not replace Firebase Auth/Firestore/Cloudinary and does not turn the computer
into a media server yet.

## Requirements

- Ubuntu 22.04/24.04 or another supported Linux host
- Docker Engine and the Docker Compose plugin
- Git and network access
- At least 2 GB RAM recommended for building the image

## Start on the local network

From the repository root:

```bash
git pull
docker compose up -d --build
docker compose ps
docker compose logs -f tokfxe-web
```

Open `http://SERVER_LAN_IP:8090` from a device on the same network.
Set `TOKFXE_HTTP_PORT` in the shell or a local, untracked `.env` file to change
the port. The example file contains placeholder Firebase web settings: replace
them with your existing Firebase web-app values, or remove those placeholder
`VITE_FIREBASE_*` lines to use the project's existing client defaults. Never put
Firebase Admin credentials or other server secrets in any `VITE_*` variable.

## Important browser requirement

Camera and microphone access for WebRTC/live features require a secure browser
context. Plain HTTP on a LAN IP is useful for checking the website, but browsers
normally block camera/microphone access there. For real remote users, configure a
domain with DNS pointing to this computer, forward TCP ports 80 and 443 on the
router, and terminate HTTPS with a trusted certificate (for example, Caddy).

## Public HTTPS (requires a domain)

After the domain points to this computer and router ports 80/TCP and 443/TCP are
forwarded to it, copy the example environment file and edit the domain/email:

```bash
cp .env.example .env
nano .env
docker compose --profile https up -d --build
docker compose ps
```

Set `TOKFXE_DOMAIN` to your real domain and `ACME_EMAIL` to an email address.
Do not use the example values. The Caddy profile obtains and renews the HTTPS
certificate automatically when DNS and inbound ports are configured correctly.

## Current scope and next server phase

This first deployment serves the web client only. Firestore still provides the
current authentication and call signaling. Real multi-user live video requires a
media server (for example, an SFU) and production TURN credentials; those must be
configured and tested separately before advertising live streaming or reliable
calls as production-ready. Do not expose Firebase Admin credentials in the client.
