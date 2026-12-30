# Atempo public demo

[Open the demo](https://atempo-demo.turno-cafe.workers.dev/?lang=en) · [Español](es/DEMO.md)

The demo lets people explore Atempo without an account. It uses fictional customers, establishments, orders, and ARCSA product records.

## Available workflows

- Register and edit customer and business account orders.
- Mark work ready, confirm delivery, and browse history.
- Find and create customers and business accounts with distinct codes.
- Review receipts, request printing, and export sample records.
- Complete ARCSA records and download individual or combined PDFs.
- Explore the production display and switch between Spanish and English.
- Simulate reminders and review fictional devices with sample pairing codes.

Changes are saved in the tab's `sessionStorage`. They survive a reload or language switch; other visitors have their own state. **Reset demo** restores the sample records.

Imports, file uploads, microphone access, and real push notifications are unavailable in this deployment. Sample codes do not authorize real devices. Use test information only.

## Separation from production

The demo is a separate Worker without D1 bindings, accounts, authentication secrets, or notification jobs. Its server serves static files and rejects all `/api/*` routes, even when requests include cookies or identity headers. The browser adapter handles forms using fictional local state.

The separate origin also isolates cookies and browser storage. The owner's account and business deployment continue to require authorization. Opening `?demo=1` on the private site does not enable public access.

## Development and deployment

```sh
npm run check
npm run build:demo
```

The build is written to `.cloudflare-demo/`, outside Git. Its entry point is `worker/demo.js`; the static boundary is `worker/demo-handler.js`, and fictional records and local operations are in `dist/public-demo.js`.

Create a private Wrangler configuration for an independent Worker, with `main` pointing to the compiled file. Keep database bindings, secrets, cron jobs, and business routes out of that configuration. Deploy using `wrangler deploy --config path/to/demo-config.json`.

Tests verify that the server never reads environment bindings, visitors have independent state, form inputs are validated, and records can be reset. Browser verification also covers complete workflows without requests to the business API.
