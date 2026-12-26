<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Skip a member in a voting round (S-08)

- **Plan**: context/changes/skip-member-in-round/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-27
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 5 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Checks: data tests 76/76, HTTP tests 51/51, smoke, lint, `astro check` (0 errors), build, and token scan pass. Playwright passes 3/3 with a temporary local account; with the account from `.env` it fails, because local Supabase rejects those credentials. F1, F2, and F3 were reproduced against the running app. The other findings come from reading the code.

After the fixes: data tests 76/76, HTTP tests 52/52, and every other check above pass. F1, F2, F3, and F5 were checked again in the running app. The F7 test fails with the lock removed.

## Findings

### F1 — A saved change is reported as failed for an account without a name

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/post-in-place.ts:32
- **Detail**: A person who has a band page open from before the deploy, and has no name yet, saves a change. It is stored, but the middleware redirects the answer to `/account/name`, so the form says "Could not reach the server. Try again". Reproduced with a skip: the row was stored and the error was shown.
- **Fix**: In `send()`, open `/account/name` the same way as `/auth/signin`.
- **Decision**: FIXED

### F2 — An error in a person's row squeezes the name on a phone

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/RoundMembers.astro:43
- **Detail**: At 375 px, tapping "Skip" while offline shows the error in the button column. The column takes almost the whole row, and the name breaks letter by letter under it. Reproduced.
- **Fix**: Limit the width of the button column on a phone.
- **Decision**: FIXED

### F3 — A name can be invisible

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: supabase/migrations/20261229120000_create_profiles.sql:11, src/lib/services/profiles.ts:8
- **Detail**: The plan requires a visible character. `set_my_name` accepted a name made only of U+200B. The band sees a blank row, and the app has no page to correct a saved name.
- **Fix**: Refuse names without a visible character in the database (new migration) and in `isValidName`, with a test.
- **Decision**: FIXED

### F4 — A failed people list hides that the person is skipped

- **Severity**: 🔍 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: src/lib/services/song-ratings.ts:62, src/pages/bands/[id]/rate.astro:28
- **Detail**: The skipped state comes from the same list. When the list cannot be read, a skipped person sees the rating screen, and every rating is refused.
- **Fix**: Accept it.
  - Strength: The database still refuses the ratings, and a reload fixes the page.
  - Tradeoff: A confusing screen during a database failure.
  - Confidence: HIGH — the refusal is covered by tests.
  - Blind spot: The failure itself has no test.
- **Decision**: ACCEPTED — the database refuses the ratings, and a reload fixes the page once the list loads

### F5 — A person skipped while rating has no direct way back

- **Severity**: 🔍 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/RateSongs.tsx:58
- **Detail**: The open rating page shows "You are not voting in this round" after each rating, but no return button until a reload.
- **Fix**: Reload the page on that error, which shows the existing screen with the button.
- **Decision**: FIXED

### F6 — An invite is lost when the session ends on the name page

- **Severity**: 🔍 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/middleware.ts:24, src/pages/api/account/name.ts:20
- **Detail**: A person sent from an invite to the name page, whose session then ends, lands on the dashboard after sign-in. They have to open the invite link again.
- **Fix**: Remember the invite from `next` as well.
- **Decision**: FIXED

### F7 — The test of two simultaneous skips can pass without the lock

- **Severity**: 🔍 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: test/round-members.test.ts
- **Detail**: The test sends one pair of requests. It failed once with the lock removed, but a lucky order could let it pass.
- **Fix**: Repeat the pair several times in the test.
- **Decision**: FIXED

### F8 — The plan differs from the code in two places

- **Severity**: 🔍 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/skip-member-in-round/plan.md
- **Detail**: The button is `RoundMemberButton.tsx`, not `SkipMemberButton.tsx`, and "Vote in this round" is the main button of the strip. The plan also both allows and excludes changing a saved name: the endpoint allows it, the app has no page for it.
- **Fix**: Add a short note to the plan.
- **Decision**: FIXED
