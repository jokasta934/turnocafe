# Atempo security

[Español](SECURITY.es.md)

Atempo runs on Cloudflare Workers with owner authentication through Better Auth and business data in D1.

## Access

- Owners join through private invitations; there is no open public registration.
- Better Auth manages password hashes and HttpOnly, Secure, SameSite=Strict cookies.
- The public Worker removes incoming identity headers and establishes identity only after validating a session.
- Data access is scoped to the authenticated business. Reception and linked devices have limited permissions; administration and ARCSA belong to the owner.
- Pairing codes are single-use and expire after five minutes. Device tokens are stored as hashes and support expiry and revocation.
- Signing out on a linked device currently revokes its authorization. Closing the app window preserves that authorization.

## Application and data

Controls include server-side validation, parameterized SQL, request and file limits, origin checks for writes, version-based conflict prevention, and operation identifiers for duplicate submissions. Variable content is rendered through text nodes. CSP, HSTS, nosniff, frame restrictions, and no-store headers limit execution and exposure.

Attachments have business, file type, and size limits and are downloaded with restrictive headers. Basic file signature checks do not replace antivirus scanning.

The application records manually entered amounts and does not process electronic payments. A future payment integration will require server-side payment and webhook validation.

## Secrets and continuous checks

Private configuration and backups are excluded from Git. Production secrets stay on the server. Keep `.local/`, `.env`, `.dev.vars`, local configuration, SQL exports, and logs containing private download links out of public commits.

GitHub Actions runs tests, builds, secret-pattern scans of tracked files and history, and dependency auditing. Actions must be pinned to full commit SHAs, and only GitHub-owned actions are allowed. The workflow token is read-only and cannot approve pull requests. Dependency alerts are enabled. The owner publishes code and package updates; automatic pull request creation is disabled.

## Backups

Local restoration and recovery in a temporary D1 database were tested on December 28, 2026. Exported attachment chunks were adapted for reimport without exceeding D1's statement-size limit. Production application data was not changed during that test.

See [Backups and recovery](docs/BACKUP-AND-RECOVERY.md) and the dated [Security review](docs/SECURITY-REVIEW.md).

## Infrastructure accounts

GitHub and Cloudflare should have two-factor authentication and owner-held recovery codes. Keep recovery codes, QR codes, and authenticator seeds out of the repository and chat. Verify MFA status in each account after setup; an intended configuration is not evidence that it has been activated.

Automated checks do not certify the absence of vulnerabilities. Firewall rules, account permissions, and periodic restoration tests require ongoing maintenance.

## Public repository access

The repository remains public for review, with the owner as its only writer. Invitations, additional collaborators, and deploy keys should be reviewed whenever access changes.

Active rules cover all branches and tags:

- Creating or updating branches requires the administrator role, currently held only by the owner.
- Branch deletion and non-fast-forward pushes are blocked without exceptions.
- Creating tags requires administration; existing tags cannot be updated or deleted.
- Pull requests, issues, wiki, projects, and discussions are disabled.
- Fork workflows require owner approval if pull requests are enabled again.

Rules are managed in [GitHub](https://github.com/jokasta934/turnocafe/rules). The owner can continue publishing new commits through normal fast-forward pushes. Granting another account administration would expand the bypass list and requires explicit review.

Public visibility permits reading, downloading, and creating independent copies. Those copies do not grant write access to the original. Restricting access to the source requires a different visibility policy; sharing the demo does not require making the source public.

## Public demo

The [demo](https://atempo-demo.turno-cafe.workers.dev/?lang=en) uses a separate static Worker with no business database bindings or authentication secrets. All business API routes are rejected. Fictional data and changes remain in each visitor's tab. See [Demo isolation](docs/DEMO.md).
