![Atempo](dist/branding/atempo-wordmark.jpg)

# Atempo Business

**Clear orders. Connected teams. Organized work.**

[Español](README.md) · [Public demo](https://atempo-demo.turno-cafe.workers.dev/) · [Private application](https://atempo.turno-cafe.workers.dev/) · [Architecture](docs/ARQUITECTURA.md) · [Security](SECURITY.md)

Atempo is an installable web application that connects reception, production and business owners. It started with a real coffee factory's workflow: orders scattered across WhatsApp messages and notebooks, missing instructions and unclear production queues.

The app provides separate customer and business account order flows, arrival-based queues, customer directories with unique codes, production displays, receipts, notifications and delivery history. An owner-only ARCSA workspace organizes product records, checklists, additional details and private attachments, with individual and combined PDF exports.

The interface supports Spanish and English. Each browser remembers its chosen language; customer names and entered instructions remain unchanged. Receipt labels and ARCSA PDF labels follow the selected language. Notifications follow each subscribed device’s selected language.

## Technology

JavaScript, HTML and CSS power the responsive PWA. Cloudflare Workers runs the production API, Cloudflare D1 stores business-isolated SQL records, and Python tools prepare validated backups for restoration. The app uses server-side authorization, secure sessions, rate limits and private file access.

## Run locally

Use Node.js 24 and Python 3, then run:

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:4178`, choose the local preview and configure a test business. Local data stays in the ignored `.local/` directory. The public demo works without signing in and uses fictional records saved only in each visitor’s tab. Its separate static server has no database bindings and rejects business API routes. Production access requires authorization; public source code does not grant access to customer records. See [demo details](docs/DEMO.md).

```sh
npm run check
npm run security
npm run build:cloudflare
```

See the [documentation index](docs/README.md) for installation, operations, architecture and backup restoration. Current scope includes manual price entry, browser-based printing and periodic production display updates. It does not include payment processing, fiscal invoicing or a general inventory/accounting system.
