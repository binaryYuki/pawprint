# AGENTS.md

Guidance for coding agents working on reportd.

## Project Overview

A collector daemon written in Go (`go.icco.me/reportd`) for ingesting browser reporting API payloads (such as Content Security Policy violations and deprecation reports).

## Commands

```sh
go test ./...    # Run tests (no front-end build needed)
go vet ./...     # Vet code
go run main.go   # Run locally (port 8080 by default)
go build .       # Build binary; embeds whatever is in web/dist

pnpm --dir web install   # Front-end dependencies
pnpm --dir web build     # Type-check and build the dashboard into web/dist
pnpm --dir web dev       # Vite dev server on :5173, proxying to :8080
```

## Architecture & Conventions

- `main.go` — Server entrypoint, Chi router, and report parsing handlers.
- `pkg/db` — GORM models, dialects (MySQL, Postgres, SQLite), dashboard queries, and the storage cap (`retention.go`). Dashboard panels (`panels.go`, `network.go`) take a `Window` (`window.go`): 24h and 7d bucket by hour, 30d and 90d by day, with UTC bucket keys the front end rebuilds in `bucketAxis`. SQL that differs per dialect (bucket expressions, percentiles via window functions) lives in `window.go`; run the `pkg/db` tests against MySQL and Postgres when touching it. NEL reports are success, client error (4xx) or failure (`nelSucceeded`, `nelClientError`, `nelFailed`); only failures count against the success rate.
- Projects live in the `projects` table and are cached in memory (`projects.go`), so ingestion never queries the database to check a name. Every `{service}` route goes through `requireProject`; unknown names get 404. Projects are `app` (website) or `api`; `appOnly` answers 422 to Web Vitals and page reports for `api` projects, and `postReportHandler` keeps only NEL entries for them. Ingestion also answers at `?s=<token>` URLs (`projectFromToken`), which set the `{service}` URL parameter so handlers serve both forms alike.
- `web/` — The dashboard: React + TypeScript built by Vite, with Tailwind CSS v4, TanStack Router / Query / Table and Radix primitives. `pnpm build` writes `web/dist`, which `web/embed.go` embeds; `spa.go` serves its `index.html` at `/` and `/view/{service}` and its hashed files under `/assets/`. Without a build the pages answer 503 and everything else still works, so Go tests never need Node. The pages read `/api/overview`, `/api/projects/{service}` and the per-project `/api/*` endpoints; creating, deleting, flushing and token rotation stay plain form POSTs answered with redirects.
- Front-end conventions: colours are the Radix Colors scales (`slate`, `blue`, `green`, `amber`, `red`, `violet`, steps 1-12, mapped in `web/src/styles.css`) and nothing else — Tailwind's default palette is switched off. Both light and dark scales are loaded and `.dark` on `<html>` picks between them (boot script in `web/index.html` and `login.tmpl`, switcher in `web/src/lib/theme.ts`), so a step number works in both themes; use `bg-canvas` for the page and `bg-surface` for cards, which stack differently per theme, and the `--mark-*` variables for chart colours. Reuse `web/src/components/ui` (`Button`, `Card`, `Badge`, `Alert`, `Table`, `Confirm`, …) before writing new markup. Report contents are untrusted: render them as React text, never with `dangerouslySetInnerHTML`.
- `templates/login.tmpl` is the one server-rendered page (it must work signed out and without JavaScript). It is styled by the dashboard's compiled stylesheet, which scans it via `@source` in `styles.css`.
- `pkg/auth` — GitHub OAuth sign-in with an email allowlist. Dashboard pages and read APIs are gated; ingestion POSTs and `/api/status` must stay public.
- `TEST_MYSQL_URL` / `TEST_DATABASE_URL` enable the MySQL / Postgres integration tests in `pkg/db`.
- Follow icco Go conventions (`go.icco.me/gutil` for logging and structured JSON).
- PR titles and commits must follow Conventional Commits with lowercase subjects.
- Ensure all tests pass before submitting PRs.
