<img src="dist/icons/atempo-mark-192.png" alt="Atempo" width="72" height="72">

# Atempo

**Clear orders. Connected teams. Organized work.**

[Español](README.es.md) · [Public demo](https://atempo-demo.turno-cafe.workers.dev/?lang=en) · [Private application](https://atempo.turno-cafe.workers.dev/) · [Documentation](docs/README.md)

[![Tests and security](https://github.com/jokasta934/turnocafe/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/jokasta934/turnocafe/actions/workflows/security.yml)

Atempo is an installable web application that organizes orders across reception, production, and the business owner's devices. It grew out of a real coffee factory's workflow: instructions scattered across WhatsApp messages and paper notebooks, missing orders, and limited visibility into pending work.

The app brings orders into one business workspace, accessible from computers, phones, tablets, and a production display. Its current implementation supports coffee processing and product orders. Adaptations for other industries are developed around each business's needs.

> **Try it without an account:** the [public demo](https://atempo-demo.turno-cafe.workers.dev/?lang=en) uses fictional records and saves each visitor's changes in their own browser tab. Its separate server has no business database bindings. The private business application requires authorization. [How the demo works](docs/DEMO.md).

## Features

| Area | Implemented functionality |
| --- | --- |
| Customer orders | Services, coffee types and custom varieties, processing weights, roast profile, grind size, packaging, and custom grams per bag. |
| Business account orders | Separate order queue, product catalog, requested and missing quantities, delivery confirmation, and invoice attachments. |
| Organization | Arrival-based ordering, search, filters, pending work, ready-for-pickup orders, and delivery history. |
| Customer and business account directories | Distinct unique codes, search, customer preferences, and CSV import. |
| Authorized devices | Owner accounts and linked devices authorized with temporary, single-use codes. |
| Notifications | Alerts for orders, progress, completion, customers, devices, and invoices; manual reminders that open the relevant order. |
| Production display | TV view with automatic polling of the central business database. |
| Receipts | Separate order submission and printing actions, 58/80 mm paper layouts, and a Windows reception launcher. |
| ARCSA workspace | Owner-only product records, holder details, checklists, custom notes, photos/PDFs, mobile camera capture, and individual or combined PDF exports. |
| Languages | Spanish and English interface, per-device preferences, and translated receipt, ARCSA PDF, and notification labels. |
| Recovery | Recoverable order and invoice deletion, backup verification tools, and D1-compatible attachment exports. |

The **business account** flow represents establishments ordering products. The Spanish interface calls these records *proveedores*, matching the terminology used by the initial business.

## Workflow

```mermaid
flowchart LR
    R[Reception or tablet] -->|Record order| A[Atempo API]
    A --> D[(Cloudflare D1)]
    D -->|Automatic polling| T[Production display]
    A -->|Web Push alerts| M[Subscribed devices]
    D --> O[Owner dashboard]
    R -->|Print receipt| P[Reception printer]
```

Reception records the instructions, confirms the order, and prints a receipt when needed. Production sees pending jobs and their instructions. Completed work moves to ready for pickup, then to delivery history after handover is confirmed.

Staff enter prices manually according to the agreement with the customer. Atempo records these amounts; it does not process electronic payments or issue tax invoices.

## Technology

- **JavaScript / Node.js 24:** interface, business rules, API, notifications, tooling, and tests.
- **HTML and CSS:** responsive interface and PWA installation.
- **SQL / Cloudflare D1:** central storage, migrations, and business-level data isolation.
- **Python 3:** preparing attachment backups for reimport into D1.
- **Cloudflare Workers:** application hosting and background notification delivery.
- **Better Auth:** owner accounts and sessions.
- **Web Push and service workers:** notifications on compatible devices.
- **pdf-lib and fontkit:** PDF generation in the browser.
- **GitHub Actions and Dependabot alerts:** repository checks and dependency monitoring.

## Run locally

Requirements: **Node.js 24**, npm, and **Python 3** for backup preparation and restoration tests.

```sh
git clone https://github.com/jokasta934/turnocafe.git
cd turnocafe
npm ci
npm run dev
```

Open **http://127.0.0.1:4178**, choose the local preview, and configure a fictional business. The default local interface is Spanish; choose English in the language selector. The development server listens only on the local computer. Its database is stored in `.local/`, outside Git and separate from production.

The local preview supports order and form testing. Remote notifications require private production configuration; physical printing depends on the device and installed printer driver.

## Project structure

```text
├── dist/                  # Maintained interface source and static assets
├── worker/                # API, authentication, authorization, and Web Push
├── lib/                   # PDF generation
├── drizzle/               # SQL migrations
├── scripts/               # Development, builds, security, and backup tools
├── tests/                 # Functional, security, and recovery tests
├── docs/                  # English documentation and Spanish alternatives
├── .github/               # CI and dependency monitoring configuration
├── SECURITY.md            # Security controls and limitations
└── wrangler.example.jsonc # Credential-free Cloudflare configuration example
```

`dist/` contains maintained project source. Generated directories such as `dist/server/`, `.cloudflare-build/`, and `.cloudflare-demo/` are excluded from Git. This layout preserves the existing build and deployment workflow.

## Validation

```sh
npm run check
npm run security
npm run build
npm run build:cloudflare
npm run build:demo
npm audit --audit-level=low
```

The latest recorded verification includes **150 passing tests**. Separate documented checks cover secret patterns in tracked files and Git history, plus restoration of a backup into a temporary Cloudflare database. The badge above links to CI results for the current commit.

Tests cover authorization, business isolation, server-side validation, CSRF, safe rendering, limits, duplicate submissions, edit conflicts, attachments, recovery, loading transitions, and public demo isolation. See the [security review](docs/SECURITY-REVIEW.md) for its dated scope and limitations.

## Current scope

The private application requires connectivity to read and save records. Cross-device synchronization uses automatic polling. Installation is provided through a PWA; no native app store packages are published.

Notification delivery and display depend on permissions, connectivity, and operating system settings. Atempo can request printing but cannot confirm physical paper output. The ARCSA workspace organizes collected information and documents; it does not certify regulatory approval.

General automotive inventory, quotations, payment collection, and full accounting reports are potential extensions rather than currently implemented features.

## Repository access

This repository is public for review. Only the owner has write access; pull requests and other contribution features are disabled. Branch and tag rules protect the original repository. Public visibility still permits downloading and creating independent copies. See [Security](SECURITY.md).

To review the project, start with the [architecture](docs/ARCHITECTURE.md), explore the [public demo](https://atempo-demo.turno-cafe.workers.dev/?lang=en), and read the [operations guide](docs/OPERATIONS.md). Use fictional information when testing or sharing feedback.
