# Vitest in CI Implementation Plan

## Overview

Run the existing Vitest data tests and the HTTP boundary test in GitHub Actions, so a broken band boundary fails the pull request. This is rollout Phase 5 (CI floor) of `context/foundation/test-plan.md`.

## Current State Analysis

The `smoke` job starts a local Supabase, builds, and serves the production preview, but the only check it runs is `npm run smoke`. The data and HTTP tests run only when someone starts them locally.

## Desired End State

Every push and pull request to `main` runs `own-band-read`, `rejected-band-write`, and `band-http` in the `smoke` job. A failing test fails the job under its own named step. The docs describe what CI runs.

### Key Discoveries:

- `.github/workflows/ci.yml` writes only `API_URL` and `ANON_KEY` to `supabase.env`; teardown also needs the service role key (`test/helpers/remove-created-rows.ts`).
- `vitest.config.ts` loads `.env` and already leaves `band-http.test.ts` out of `npm test`.
- `test/helpers/local-supabase-url.ts` refuses any host other than `127.0.0.1` or `localhost`, so CI teardown cannot reach a hosted project.
- The preview wait loop in `ci.yml` does not fail when the server never answers; the smoke script fails later with a less direct error.
- Auth allows 30 sign-ins and sign-ups per 5 minutes (`supabase/config.toml`, `[auth.rate_limit]`). Smoke and the tests share that limit.

## What We're NOT Doing

- No Playwright or Stryker in CI.
- No new tests, and no changes to existing tests.
- No GitHub branch protection.
- No upgrade of the actions that still target Node 20.
- No `agent-hooks.test.ts` in CI: it checks the Cursor hooks, not the app. `npm test` still runs it locally.

## Implementation Approach

Extend the `smoke` job instead of adding a job, because a second job would repeat about two minutes of install and database start. Each suite is a separate named step. The first failing step stops the later ones, so one run reports one failing suite.

## Critical Implementation Details

- **State sequencing**: The proof for Phase 1 is a CI run, which needs a commit and a push. Commit Phase 1 after its automated checks, push only with the user's approval, then tick the manual rows from the run.
- **Debug & observability**: Port 54321 on the author's machine may belong to another project's Supabase (`own-the-set`). Check with `docker ps` before running `npm test` or `npm run test:http` locally. Do not run them against that database and do not stop it.

## Phase 1: Tests in the smoke job

### Overview

The `smoke` job runs the data tests before the build and the HTTP test against the preview.

### Changes Required:

#### 1. CI workflow

**File**: `.github/workflows/ci.yml`

**Intent**: Give the test steps the temporary database's service role key and run both Vitest suites as separate steps.

**Contract**: In the `smoke` job, in this order:

1. `supabase.env` also receives `SERVICE_ROLE_KEY`.
2. `.env` and `.dev.vars` keep only `SUPABASE_URL` and `SUPABASE_KEY`. The service role key is set as `SUPABASE_SERVICE_ROLE_KEY` only inside the two test steps, so the app never receives it.
3. Data tests, before the build: `npm test -- --exclude test/agent-hooks.test.ts`.
4. Build, unchanged.
5. Preview start in its own step, which exits non-zero when port 4321 does not answer within 60 seconds.
6. `npm run smoke`, then `npm run test:http`, each in its own step with `BASE_URL=http://localhost:4321`.

The job id stays `smoke`, and `supabase stop` still runs with `if: always()`.

### Success Criteria:

#### Automated Verification:

- Workflow formatting passes: `npx prettier --check .github/workflows/ci.yml`
- The CI data-test selection lists exactly `own-band-read` and `rejected-band-write`: `npx vitest list --filesOnly --exclude test/agent-hooks.test.ts`
- The service role key appears only in the `supabase.env` line and the two test steps of `ci.yml`

#### Manual Verification:

- Both CI jobs are green on the pull request
- The run log shows `own-band-read`, `rejected-band-write`, and `band-http` executed with none skipped, and no `agent-hooks`

**Implementation Note**: The manual rows need a pushed commit. See Critical Implementation Details.

---

## Phase 2: Documentation

### Overview

The docs say what CI runs and what stays local.

### Changes Required:

#### 1. Test plan

**File**: `context/foundation/test-plan.md`

**Intent**: Record that the CI floor shipped.

**Contract**: §3 Phase 5 row has status `complete` and folder `context/changes/testing-ci-floor/`. The §4 profile paragraph and the §5 unit + integration row say these tests run in CI and are required there, `agent-hooks` stays local, and Playwright stays local. §6.6 gets a note for this phase. §1 and §2 stay unchanged.

#### 2. Contributor docs

**File**: `AGENTS.md`, `README.md`

**Intent**: Replace the statements that CI runs only smoke.

**Contract**: `AGENTS.md` Testing section, and the `smoke` bullet in the `README.md` CI section, name the data tests, the smoke script, and the HTTP test, and mention the `agent-hooks` exclusion.

### Success Criteria:

#### Automated Verification:

- No doc says Vitest in CI is still planned: `grep -nE "until test-plan rollout Phase 5|Vitest in CI is planned|CI wiring lands" AGENTS.md README.md context/foundation/test-plan.md` returns nothing
- Lint passes: `npm run lint`

#### Manual Verification:

- The docs match the steps in `ci.yml`

---

## Testing Strategy

### Unit Tests:

- None added. The change runs existing tests.

### Integration Tests:

- The CI run on the pull request is the test of this change.

### Manual Testing Steps:

1. Open the `smoke` job of the pull request and check that the data, smoke, and HTTP steps each ran.
2. Check the Vitest summaries for the expected files and no skipped tests.

## Performance Considerations

The new steps reuse the running database and preview, so the job should grow only by the test time.

## Migration Notes

None. To roll back, revert the workflow commit.

## References

- Test plan: `context/foundation/test-plan.md` §3 Phase 5
- Tests being wired: `context/archive/2026-10-18-testing-runner-own-band-boundary/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Tests in the smoke job

#### Automated

- [x] 1.1 Workflow formatting passes — 2f6d136
- [x] 1.2 The CI data-test selection lists exactly own-band-read and rejected-band-write — 2f6d136
- [x] 1.3 The service role key appears only in the supabase.env line and the two test steps — 2f6d136

#### Manual

- [x] 1.4 Both CI jobs are green on the pull request — 2f6d136
- [x] 1.5 The run log shows the three expected test files executed, none skipped, and no agent-hooks — 2f6d136

### Phase 2: Documentation

#### Automated

- [x] 2.1 No doc says Vitest in CI is still planned — 15e71f8
- [x] 2.2 Lint passes — 15e71f8

#### Manual

- [x] 2.3 The docs match the steps in ci.yml — 15e71f8
