# Vitest in CI — Plan Brief

> Full plan: `context/changes/testing-ci-floor/plan.md`

## What & Why

Run the existing Vitest data and HTTP tests in CI. They protect the band boundary, and the next slice (S-02, invites) changes who can enter a band, so each pull request should prove that boundary still holds.

## Starting Point

The `smoke` job already starts a local Supabase and the production preview, but runs only `npm run smoke`. The tests run only by hand.

## Desired End State

A pull request that breaks band visibility or rejected writes fails CI, and the failing step names the suite.

## Key Decisions Made

| Decision              | Choice                      | Why (1 sentence)                                                    |
| --------------------- | --------------------------- | ------------------------------------------------------------------- |
| Where tests run       | In the existing `smoke` job | A second job would repeat about two minutes of setup                |
| Failure output        | One named step per suite    | The failing suite is visible at once, though later steps do not run |
| `agent-hooks.test.ts` | Local only                  | It checks the Cursor hooks, not the app                             |
| Service role key      | Only in the two test steps  | The app must never receive it                                       |

## Scope

**In scope:** `.github/workflows/ci.yml`, `test-plan.md`, `AGENTS.md`, `README.md`

**Out of scope:** Playwright, Stryker, new tests, branch protection, action upgrades

## Architecture / Approach

Start Supabase → data tests → build → start preview → smoke → HTTP test → stop Supabase.

## Phases at a Glance

| Phase                     | What it delivers      | Key risk                                   |
| ------------------------- | --------------------- | ------------------------------------------ |
| 1. Tests in the smoke job | Both suites run in CI | First run on Linux; the proof needs a push |
| 2. Documentation          | Docs match CI         | None significant                           |

**Prerequisites:** approval to push `connect-tests-to-ci` and open a pull request
**Estimated effort:** one session

## Open Risks & Assumptions

- Port 54321 may belong to another project's Supabase locally, so CI is the main proof.
- Smoke and the tests share the auth limit of 30 sign-ins and sign-ups per 5 minutes.

## Success Criteria (Summary)

- Both CI jobs are green, with the three expected test files executed.
- The docs say what CI runs and what stays local.
