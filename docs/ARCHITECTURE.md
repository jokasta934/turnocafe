# Architecture

[Español](es/ARQUITECTURA.md)

## Components

| Path | Responsibility |
| --- | --- |
| `dist/app.js` | Interface and order, directory, device, and ARCSA workflows. |
| `dist/domain.js` | Order validation, representation, receipts, and exports. |
| `dist/arcsa.js`, `dist/suppliers.js`, `dist/customers.js` | Business module rules and data structures. |
| `dist/notifications.js`, `dist/sw.js` | Notification permissions, subscriptions, and display. |
| `dist/updates.js` | Version detection and safe application reloads. |
| `dist/startup.js`, `dist/startup.css` | Branded loading transition, skeleton, readiness, and retry states. |
| `dist/public-demo.js` | Fictional demo records and operations local to each visitor's tab. |
| `worker/cloudflare.js` | Production entry point, session checks, and background delivery tasks. |
| `worker/api.js` | Business routes, validation, authorization, and D1 operations. |
| `worker/auth.js`, `worker/access.js`, `worker/devices.js` | Owner access, invitations, and linked devices. |
| `worker/push.js` | Push delivery, queues, retries, and recipient validation. |
| `worker/demo-handler.js`, `worker/demo.js` | Static-only public demo entry point with business API routes rejected. |
| `lib/arcsa-pdf.js` | Individual product records and combined PDF exports. |
| `scripts/` | Builds, local development, verification, and recovery. |

## Data and authorization

Every business operation is scoped to the business resolved by the server. An identifier submitted by the browser does not grant access to another business. Device authorization uses a revocable record with an expiry: the browser receives a protected cookie, while the server stores the token hash.

The owner account manages the business, authorized devices, and ARCSA records. Linked devices operate orders, history, and permitted directories without administrative access.

## Order writes

The server validates the form, assigns order numbers, and prevents duplicate submissions using operation identifiers. Edits include a version; stale updates are rejected to avoid overwriting newer changes.

Orders retain a snapshot of their specifications and manually entered amounts. Customers and business accounts have separate directories and code prefixes. Their order queues are also displayed separately.

## Synchronization and notifications

Screens query the same database every two seconds when the interface can synchronize. Connection failures trigger retries with increasing delays. `BroadcastChannel` requests an immediate refresh across tabs in the same browser; it does not transport the customer database.

Web Push is a separate flow. Events create persistent delivery records, background tasks attempt delivery, and a scheduled task retries pending work. Acceptance by a push provider does not prove that the operating system displayed the notification.

## Files and PDFs

Attachments are stored as metadata and binary chunks, with size and business-level limits. Downloads require authorization. Form PDFs are generated in the browser using embedded fonts. Original attachments are downloaded separately and are not automatically merged into generated records.

SQL exports can expand binary chunks into statements larger than D1 accepts. Backup tooling prepares a compatible copy by splitting those chunks and verifies that reconstructed files retain their original content.

## Public demo isolation

The demo runs on a separate origin and Worker without database bindings, authentication secrets, or notification jobs. Its server returns static assets and rejects business API routes. The browser adapter uses fictional records in per-tab `sessionStorage`. No demo action grants access to a production business.

## Decisions and limitations

The interface uses JavaScript and native DOM APIs. Some interface and API logic is concentrated in large files; splitting them into smaller modules is a possible maintenance improvement that must preserve existing tests and contracts.

The PWA provides installation on compatible devices. Production records require connectivity, and no local copy of production data is used for offline operation.
