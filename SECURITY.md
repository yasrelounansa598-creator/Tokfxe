# Security Policy

## Supported versions

Security fixes are applied to the `main` branch. Do not assume that an older APK, web bundle, or self-hosted backend contains the latest protections.

## Reporting a vulnerability

Please do not publish exploit details, credentials, personal data, or proof-of-concept attack steps in a public issue or discussion.

Use GitHub's **Report a vulnerability** action in the repository's Security tab (private vulnerability reporting) when it is available. Include the affected component, impact, and a safe way to reproduce the issue without real user data.

## Secrets and configuration

- Never commit `.env` files, Firebase Admin service-account JSON, LiveKit API secrets, database passwords, GitHub tokens, signing keys, or TLS private keys.
- Keep service-account files outside the repository and outside Docker build contexts. Use GitHub Actions secrets for deployment credentials.
- If a credential is ever committed, treat it as compromised even after deletion: revoke or rotate it with the provider, then coordinate any Git-history rewrite. Removing a file from the latest commit is not sufficient.
- Firebase Web API keys are public client identifiers, not server credentials. Restrict them to the required APIs and application origins; rely on Firestore Security Rules, backend authorization, and App Check for access control.

## Production data and migrations

- Do not run Firestore or PostgreSQL migrations against production without a verified backup and an approved maintenance plan.
- Do not deploy new Firestore rules until compatible frontend and Android clients and the required backend endpoints are available.
- Never include real user records, payment evidence, private account data, or service-account files in issues, pull requests, test fixtures, or workflow artifacts.

## Security checks

The repository uses GitHub Actions for builds, Firestore rules validation, Android packaging, and CodeQL. A missing or failed workflow check is not proof that code is secure. Review the actual job annotations and keep release gates closed until required checks and integration tests pass.
