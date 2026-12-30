# Installation and development

[Español](es/INSTALACION.md)

## Local environment

Install Node.js 24 and Python 3. Python is used to prepare and test backups; the application and API use JavaScript.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:4178 and choose **Entrar a la vista local** (local preview). Enter the details of a fictional business. The server listens only on `127.0.0.1` and uses an independent development session. English is available through the language selector.

- `.local/owner.sqlite`: local database, excluded from Git.
- `npm run build`: builds the server, assets, and API for local development.
- `npm run build:cloudflare`: also builds the production entry point with owner authentication.
- `npm run build:demo`: builds the independent static demo.
- `npm run check`: prepares the local build, checks syntax, and runs tests.
- `npm run security`: checks secret patterns, sensitive tracked files, DOM operations, and pinned dependencies.

Keep the development server on the local machine. Use the production entry point for internet deployments.

## Your own Cloudflare deployment

The repository configuration is an example. It does not grant access to the existing Atempo deployment.

1. Create a D1 database and a private copy of `wrangler.example.jsonc` named `wrangler.local.json`, with the correct account, domain, and `DB` binding.
2. Apply the SQL files in `drizzle/` in order to the new database. The local database tool applies that sequence automatically when preparing its own test databases.
3. Configure authentication, owner activation, and notification secrets in Cloudflare. Keep their values out of source files and tracked configuration.
4. Run the tests and build for Cloudflare.
5. Deploy using the private configuration:

```sh
npm run check
npm run build:cloudflare
npx wrangler deploy --config wrangler.local.json
```

The production entry point uses these variables and secrets:

| Name | Purpose |
| --- | --- |
| `APP_ORIGIN` | Application HTTPS origin. |
| `DB` | Cloudflare D1 binding. |
| `BETTER_AUTH_SECRET` | Private authentication configuration. |
| `ATEMPO_ACTIVATIONS` | Private invitations with a token hash, expiry, and authorized business. |
| `VAPID_PUBLIC_KEY` | Public Web Push key. |
| `VAPID_PRIVATE_KEY` | Private Web Push key. |
| `VAPID_SUBJECT` | HTTPS identification for the notification service. |

The production entry point is `worker/cloudflare.js`. It checks sessions and removes visitor-supplied identity headers before forwarding requests to the API. The local entry point does not replace this production check.

## Existing databases

Before changing a database that already contains records, inspect its schema and migration history and create a verifiable backup. Migrations were introduced in stages; `drizzle/meta/_journal.json` retains partial historical metadata. It is not a complete record of every applied migration. Check the actual database before reapplying SQL files.

## Device testing

Physical printing and notification reception must be tested on the actual devices. Use a test account or business and your own subscriptions. Share the public demo for account-free testing; keep credentials, cookies, invitations, and customer records private.
