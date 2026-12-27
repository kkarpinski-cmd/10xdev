# Repository Guidelines

JamSet helps small music bands coordinate song pools and voting rounds before rehearsals. Stack: Astro 7 SSR, React 19 islands, Tailwind 4, Supabase auth, Cloudflare Workers. Read @context/foundation/prd.md before feature work.

## Agent Rules

- Never commit secrets — `SUPABASE_URL`, `SUPABASE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` belong in `.env` / `.dev.vars` only (see @.env.example; all are gitignored). Use the service role key only for local test teardown (`test/helpers/remove-created-rows.ts`), never in app code or assertion clients.
- Add new authenticated routes to `PROTECTED_ROUTES` in @src/middleware.ts.
- Add React islands only for interactivity — no Next.js `"use client"` directives.
- Merge Tailwind classes with `cn()` from @src/lib/utils.ts; do not concatenate class strings manually.
- New Supabase tables need migrations in `supabase/migrations/` (`YYYYMMDDHHmmss_description.sql`) with RLS and granular per-operation policies.
- Put shared types in `src/types.ts`; helpers in `src/lib/` (or `src/lib/services/`).

## Change workflow

- Deliver every feature, behavior change, schema change, or new view through the 10x flow: `/10x-new` → `/10x-research` (when the change needs codebase exploration) → `/10x-plan` → `/10x-plan-review` → `/10x-implement` (or `/10x-tdd`) → `/10x-impl-review` → `/10x-archive`.
- Do not write application code before `context/changes/<change-id>/plan.md` exists and the user has approved it.
- Exceptions: typos, docs-only edits, dependency bumps, and one-file fixes that do not change behavior. If unsure, ask.

## Project Layout

- `src/pages/` — routes; API handlers in `src/pages/api/` (export uppercase `GET`/`POST`, follow @src/pages/api/auth/signin.ts).
- `src/components/` — Astro and React UI; shadcn/ui primitives in `src/components/ui/`.
- `src/lib/supabase.ts` — SSR Supabase client; server env schema in @astro.config.mjs.
- `context/foundation/` — PRD, tech-stack, shape notes.
- `scripts/smoke.mjs` — dependency-free auth-flow smoke test.

## Commands

Scripts live in @package.json; `npm run preview` serves the production build. `npm run lint:fix` and `npm run format` apply ESLint (@eslint.config.js) and Prettier. After dependency upgrades, run `BASE_URL=http://localhost:4321 npm run smoke` against a server with Supabase reachable.

Pre-commit (@.husky/pre-commit) runs lint-staged: ESLint on `*.{ts,tsx,astro}`, Prettier on `*.{json,css,md}`.

## Style

TypeScript strict via @tsconfig.json; path alias `@/*` → `./src/*`. Match neighbors: PascalCase components, kebab-case route files.

## Testing

`npm test` runs Vitest data tests against local Supabase; `npm run test:http` needs preview (see @context/foundation/test-plan.md §6). The CI `smoke` job runs the data tests, `npm run smoke`, and `npm run test:http`. `test/agent-hooks.test.ts` and Playwright run only locally.

## Mutation testing

Repo uses Stryker for selective mutation testing on risk-critical modules.
Run it only for code covered by the current change or a risk from test-plan.md,
prefer narrowed scope with --mutate "path/to/file.ts:start-end", and do not chase
100% mutation score. Survived mutants should be reviewed one by one: add an
assertion only when the mutant represents a user-visible or business-relevant bug.


## Commits & PRs

Target branch: `main`. PRs must pass CI: `npm run lint`, `npx astro check`, `npm run build` (needs `SUPABASE_URL`/`SUPABASE_KEY` secrets), plus the smoke job. Use short imperative commit messages (see recent `git log`). Node.js v22.14.0 per @.nvmrc.

Archive a finished change before its PR is merged: after the implementation review, run `/10x-archive <change-id>` on the feature branch and push that commit to the same PR. Do not merge the PR, or call it ready to merge, while `context/changes/<change-id>/` still exists on the branch. A PR that delivers only some phases of a plan is the exception; say so in its description.

## UI

- Tokeny: `src/styles/global.css` (`:root`, `.dark`, `@theme inline`). Nowy kolor = nowy token, nigdy literał.
- Komponenty: `src/components/ui`. Zanim napiszesz nowy, sprawdź ten katalog; brakujący dodaj z rejestru shadcn (`npx shadcn add`).
- Views use role tokens instead of literal colors or arbitrary values.
- The app is dark only: `Layout.astro` sets `dark` on `<html>`. Do not set it in views.
- One screen has at most one `bg-accent` surface and one `primary` button. Secondary text on that surface is `accent-muted-foreground`. Exception: the short-lived save toast (`SavedToast`) also uses `bg-accent`.
- The active menu item, roles, states, and links in lists are neutral. Use `accent-foreground` only for links in text and for focus; `text-primary` is too dark for text.
- Signed-in pages use `AppLayout`; single-task pages (account, invite) use `FocusLayout`.
- Shared form controls live in `src/components/forms/`.
- Every view has a layout from `lg` up and is checked at 1440 and 375 px.
- The dashboard kitchen sink is `src/pages/dev/dashboard-states.astro`.
- Before coding a new view or a new layout for an existing one, look for references in Mobbin (web and mobile), then show the user the proposed desktop and mobile layout with links to the references. Start coding only after they approve it. If Mobbin is unavailable, say so and still show the layout first.
