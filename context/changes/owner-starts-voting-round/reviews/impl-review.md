<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Owner starts a voting round

- **Plan**: context/changes/owner-starts-voting-round/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2
- **Date**: 2026-12-26
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Before the phase 2 commit: 51 data tests, 37 HTTP tests, lint, types, build, smoke, and the color scan passed. Row 2.12 (hosted migration) is pending on purpose.

## Findings

### F1 — Any member can read the draw through a system column

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261227120000_create_voting_rounds.sql:133
- **Detail**: The foreign key check locks each drawn row of `songs`, which sets its `xmax`. RLS does not filter system columns. Reproduced: a member who added nothing selected `id, xmax` right after a start and got exactly the 10 drawn songs out of 12.
- **Fix**: Lock every song of the band the same way before the draw is stored, and test that a member sees no difference.
- **Decision**: FIXED

### F2 — The plan still describes the draw as unreadable and counts one migration

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: plan.md:31, 64, 94, 213, 245, 294; plan-brief.md; test/voting-round.test.ts:73
- **Detail**: The author of a drawn song can now read that it was drawn, and there are two migrations. With only the first one applied, the locked Remove never appears. The label removal is not recorded either.
- **Fix**: Correct these sentences.
- **Decision**: FIXED

### F3 — Replaced parts of the page are not unmounted

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/refresh-band-page.ts:41
- **Detail**: Old React roots stay in memory after each refresh. A tooltip open at that moment can stay on the screen until a click or Escape. Not reproduced.
- **Fix**: Dispatch `astro:unmount` on the old islands before replacing them.
- **Decision**: FIXED

### F4 — An older answer can overwrite a newer one

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/refresh-band-page.ts:19
- **Detail**: Adding a song and cancelling the round at the same moment can bring back "Voting round is on" until the next action. The data stays correct.
- **Fix**: Number the requests and skip a page older than the one shown.
- **Decision**: FIXED

### F5 — A screen reader may miss why Remove is locked

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/RemoveSongButton.tsx:43
- **Detail**: The reason is linked to the button only while the tooltip is open.
- **Fix**: Add a permanent visually hidden reason and reference it from the button.
- **Decision**: FIXED

### F6 — A failed member count takes down the owner's band page

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/bands/[id].astro:44
- **Detail**: The count only enables the start button, but its failure gives the owner a 503 instead of the pool.
- **Fix**: Log the failure and leave the start enabled; the database enforces the rule.
- **Decision**: FIXED
