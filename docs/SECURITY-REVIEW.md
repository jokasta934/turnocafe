# Atempo security review

[Español](es/REVISION-SEGURIDAD.md)

Review date: December 28, 2026.
Application: https://atempo.turno-cafe.workers.dev/

## Scope

The review examined source code, installed dependencies, tracked files, and Git history and ran the automated tests. Production checks used unauthenticated requests and did not modify customer data. The reference checklist came from the public description of [this video](https://www.tiktok.com/@revolutia.ai/video/7709116855918677270); its audio was not reviewed.

This report preserves the evidence recorded on that date. Later features and repository settings are described in the current [Security policy](../SECURITY.md) and project documentation.

## Results

| Control | Implementation and verification |
| --- | --- |
| Authentication | Owner access through Better Auth and private single-use invitations. The public API rejects browser-supplied identity headers. Test requests with spoofed identity returned 401. |
| Authorization | Reads and writes are limited to the authenticated business. Linked devices have restricted permissions; ARCSA and administration belong to the owner. Tests cover business isolation and rejection of linked devices on administrative routes. |
| Passwords | Better Auth manages password hashes; plaintext passwords are not stored. Tests verify that stored values differ from submitted passwords and check sign-in. Accepted length: 12-128 characters. |
| Sessions and cookies | HttpOnly, Secure, SameSite=Strict cookies with a root path. Device tokens are stored as hashes. Expiry, revocation, and revoked-access rejection are tested. |
| Secrets | Private configuration stays on the server. Environment files, private keys, and local configuration are excluded from Git. The scanner found no matches for its secret patterns in tracked files or history. The browser's VAPID public key is intentionally public. |
| HTTPS | Production responded over HTTPS with Strict-Transport-Security. The server implements HTTP-to-HTTPS redirection, covered by automated tests. Certificate validation was not disabled. |
| Server-side validation | Types, lengths, quantities, states, request sizes, and versions are checked. Browser-provided business and identity fields are not treated as authorization. |
| SQL injection | Variable data uses parameterized queries. A test SQL string in a customer name was preserved as data and the table remained available. |
| XSS | Variable values are inserted through nodes and `textContent`. The scanner found none of its defined dangerous DOM operations. CSP limits scripts to same-origin resources and blocks inline scripts, objects, and embedded content. |
| CSRF and CORS | Writes are restricted to Atempo's origin, with `Sec-Fetch-Site` checks. Tests reject writes from other origins. Production preflight testing returned 403 without authorizing the external origin. |
| Headers | Production included CSP, HSTS, nosniff, X-Frame-Options: DENY, and Referrer-Policy: no-referrer. Private resources use no-store. |
| Form abuse | Rate limits cover access, code redemption, and API requests. Invitations are private, with no open registration. Manual reminders have a 30-second per-order cooldown. |
| Files | Authenticated, business-isolated access; file type and size restrictions; basic signature checks; and quotas. Downloads use attachment, sandbox, and nosniff headers. ARCSA attachments are owner-only. |
| Payments | The app records manual amounts and does not process electronic payments. A future gateway requires server-side payment and webhook validation. |
| Dependencies | `npm audit` reported zero known vulnerabilities in installed dependencies. Versions are pinned and `package-lock.json` is present. |
| Continuous checks | GitHub Actions runs tests, builds, security/history scanning, and `npm audit`. At review time, Dependabot was configured for weekly npm and Actions checks. Actions were SHA-pinned and the workflow token had read permissions. |

## Evidence

- `npm run check`: 131 tests passed, zero failed at the time of this review.
- `npm run security`: no matches for the reviewed secret patterns or dangerous DOM operations defined by the scanner.
- `npm audit --json`: zero informational, low, moderate, high, or critical vulnerabilities reported.
- Production: `/api/bootstrap`, `/api/orders`, `/api/customers`, and `/api/arcsa` returned 401 to anonymous requests carrying spoofed identity headers.
- Production: cross-origin preflight on `/api/orders` returned 403 without Access-Control-Allow-Origin.
- Relevant tests: `tests/security.test.js`, `tests/server.test.js`, `tests/cloudflare-auth.test.js`, `tests/owner-api.test.js`, `tests/devices.test.js`, `tests/arcsa-attachments.test.js`, `tests/arcsa-attachments-runtime.test.js`, `tests/supplier-invoices.test.js`, and `tests/push.test.js`.

## Findings and changes

The checklist protections were already implemented. The checks performed did not identify a defect requiring an application change. This report records the scope, findings, and outstanding verification work.

## Limitations and follow-up

- This review does not certify the absence of vulnerabilities or replace independent penetration testing. `npm audit` covers published advisories known to the registry; the secret scanner checks specific patterns.
- Header and HTTPS checks are not a complete TLS audit.
- Attack-oriented tests ran against isolated test databases. No load testing, brute-force testing, or data alteration was performed against the real business.
- File signature checks do not replace antivirus scanning or guarantee that PDFs and images contain no malicious content.
- December 28 follow-up: local and temporary-D1 restoration, including Time Travel recovery, was verified. Attachment export compatibility was corrected to avoid oversized SQL statements. See [Backups and recovery](BACKUP-AND-RECOVERY.md). Account MFA status is verified privately with the account holder. Firewall rules and account permissions require separate review.
- A device losing local access requires examining its error message and authorization. It is not attributed to an attack without evidence.
