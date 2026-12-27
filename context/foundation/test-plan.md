# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-27

## 1. Strategy

Tests follow three non-negotiable principles for this project:

1. **Cost × signal.** The cheapest test that gives a real signal for the
   risk wins. Do not promote to e2e because e2e "feels safer." Do not put a
   vision model on top of a deterministic visual diff that already catches
   the regression.
2. **User concerns are first-class evidence.** Risks anchored in "<the
   team is worried about X, and the failure would surface somewhere in
   <area>>" carry the same weight as PRD lines or hot-spot data.
3. **Risks are scenarios, not code locations.** This plan documents _what
   could fail_ and _why we believe it's likely_ — drawn from documents,
   interview, and codebase _signal_ (churn, structure, test base). It does
   NOT claim to know which line owns the failure. That knowledge is
   produced by `/10x-research` during each rollout phase. If the plan and
   research disagree about where the failure lives, research is the
   ground truth.

Hot-spot scope used for likelihood weighting: `src`, `supabase`. Scan skipped: 2 commits in the last 30 days, under the 5-commit floor. Likelihood uses the roadmap and the Phase 2 interview only.

Every test asserts a JamSet rule against an internal fixture. Hosted Supabase is out of budget (interview Q5).

## 2. Risk Map

The top failure scenarios this project must protect against, ordered by
risk = impact × likelihood. Risks are failure scenarios in user / business
terms, not test names. The Source column cites the _evidence that surfaced
this risk_ — never a specific file as "where the failure lives" (that is
research's job, see §1 principle #3).

All seven rows are High × Medium. High impact: the band sees the wrong songs or someone else's data. Medium likelihood: the scoped history is too thin to call the area weekly, and interview Q2 was skipped. Ties break toward the interview, then toward behavior that already ships, then toward the rest of milestone M-1.

| #   | Risk (failure scenario)                                                                                                             | Impact | Likelihood | Source (evidence — not anchor)                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------- | ---------------------------------------------------------------------------------------------------- |
| 1   | The dashboard mixes songs from the previous voting round into the current round, or shows none of the current round's songs         | High   | Medium     | interview Q1; PRD US-01, FR-005, FR-012; roadmap S-05–S-07                                           |
| 2   | A signed-in user sees a band, pool, round, or setlist they do not belong to                                                         | High   | Medium     | PRD privacy guardrail; archive `owner-creates-band` plan; roadmap S-01 done, S-03/S-05/S-07 proposed |
| 3   | A signed-in user becomes owner of a band they did not create, or stores a band or song the server must reject                       | High   | Medium     | archive `owner-creates-band` plan; PRD FR-002, FR-004                                                |
| 4   | A setlist appears before every voting member has voted, or songs left off the setlist disappear from the pool                       | High   | Medium     | PRD US-01, FR-008, FR-010; roadmap S-07                                                              |
| 5   | Someone other than the owner starts a round, or a member rates the same song twice in that round                                    | High   | Medium     | PRD fairness guardrail; FR-005, FR-007; roadmap S-05, S-06                                           |
| 6   | A pool of 10 or more does not yield 10 songs, a pool under 10 does not yield every song, or the setlist length is not the owner's N | High   | Medium     | PRD US-01, FR-005, FR-008, FR-011; roadmap S-04, S-05, S-07                                          |
| 7   | An invite admits someone without that band's invite, or joins them to a different band                                              | High   | Medium     | PRD FR-003; roadmap S-02; PRD non-goal: no public band search                                        |

Secret leakage into logs or the client bundle is High impact and Low likelihood, with no reported incident. It stays an `AGENTS.md` rule, not a test phase.

### Risk Response Guidance

| Risk | What would prove protection                                                                                                                                        | Must challenge                                    | Context `/10x-research` must ground                                                 | Likely cheapest layer                                  | Anti-pattern to avoid                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| #1   | The member's view lists only the current round's songs when an earlier round has songs of its own, and an empty current round is not presented as "no songs exist" | A loaded dashboard means the round is current     | What a round is, which songs belong to it, what a member may see                    | Integration of the view on a two-round fixture         | Oracle copied from the implementation; a mock that is the assertion; e2e against hosted Supabase |
| #2   | User A cannot read user B's band list, pool, round, or setlist, including by guessing an id                                                                        | A valid session makes every band visible          | How membership is decided, and what an outsider receives                            | Integration at the read boundary, two users, a fixture | Owner happy path only; a membership mock that is always true                                     |
| #3   | A request to become owner of someone else's band is rejected, and a band or song outside the server rule is not stored                                             | A hidden form is enough                           | Where the server refuses the write, and with what result                            | Integration at the write boundary                      | A UI-only assertion; a test of the database vendor                                               |
| #4   | No setlist exists until every voting member of the round has voted; songs outside the top N stay in the pool                                                       | The owner's vote closes the round                 | Who counts as "everyone"; what "stays in the pool" means                            | Unit or integration of the close rule                  | Averaging with the same function the production code uses                                        |
| #5   | A non-owner's start, and a second rating of the same song in the same round, are both rejected                                                                     | A hidden button protects the server               | Where the owner check and the single-vote rule live                                 | Integration at the write boundary                      | Asserting the vendor's uniqueness behavior                                                       |
| #6   | A pool of 10 or more yields a round of 10; a smaller pool yields every song; setlist length equals the band's N                                                    | Any draw size is acceptable                       | Where N comes from. Ties: more fives first, then the song added to the pool earlier | Unit of the rule on a fixture                          | Asserting one random draw without a fixed seed                                                   |
| #7   | A person without that band's invite does not become a member; a valid invite joins that band                                                                       | Any signed-in user can join by opening a band URL | What an invite is, and which band it joins                                          | Integration of the join rule                           | An e2e test of the mail provider                                                                 |

## 3. Phased Rollout

Each row is a discrete rollout phase that will open its own change folder
via `/10x-new`. Status moves left-to-right through the values below; the
orchestrator updates Status as artifacts appear on disk.

| #   | Phase name                   | Goal (one line)                                                                                                                                 | Risks covered | Test types         | Status      | Change folder                                                |
| --- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------ | ----------- | ------------------------------------------------------------ |
| 1   | Runner and own-band boundary | Boot the runner and prove a signed-in user sees only their bands and cannot self-assign owner or store a rejected entry, on an internal fixture | #2, #3        | unit + integration | complete    | context/archive/2026-10-18-testing-runner-own-band-boundary/ |
| 2   | Current-round view           | Prove Risk #1. This phase does not build the round. If research finds no round view, it returns a correction                                    | #1            | integration        | not started | —                                                            |
| 3   | Vote and setlist rules       | Prove a single vote, owner-only start, setlist only after every voting member voted, draw size, top N, and leftovers staying in the pool        | #4, #5, #6    | unit + integration | complete    | outside the rollout, see §6.6                                |
| 4   | Invite boundary              | Prove an invite joins only the invited band                                                                                                     | #7            | integration        | complete    | context/archive/2026-12-24-join-band-by-invite/              |
| 5   | CI floor                     | Run the new tests in CI beside lint, typecheck, build, and the existing auth-redirect smoke                                                     | cross-cutting | gates              | complete    | context/archive/2026-12-24-testing-ci-floor/                 |

Phase 1 is first because it is the shipped surface (roadmap S-01) and it pays for the runner. Phase 2 is the interview's top fear; when this order was set, the product had only bands on the dashboard. Rounds and setlists (S-05–S-08) shipped later with their own tests, which cover Phase 3. No browser phase: interview Q5 dropped visual snapshots, and a browser run does not catch a mixed song list more cheaply than an assertion on the view's data. Playwright was added later, outside this rollout, with one browser check of Risk #2 (§6.3); it does not add a phase.

## 4. Stack

The classic test base for this project. AI-native tools (if any) carry a
`checked:` date so future readers can see which lines need re-verification.
Recommendations in this section must be grounded in local manifests/configs
plus the MCP/tools actually exposed in the current session. If a useful docs
or search MCP such as Context7 or Exa.ai is not available, say that instead
of assuming access.

Test-base profile: `vitest-local-supabase`. Vitest 5 via Astro `getViteConfig()` (`vitest.config.ts`, `npm test`); HTTP mapping uses `npm run test:http` against preview (`test/band-http.test.ts`, `test/band-invite-http.test.ts`, `test/song-pool-http.test.ts`, `test/setlist-size-http.test.ts`, `test/voting-round-http.test.ts`, `test/song-ratings-http.test.ts`, `test/account-name-http.test.ts`, `test/round-members-http.test.ts`, and `test/setlist-http.test.ts`). `scripts/smoke.mjs` checks the sign-in redirect. Playwright runs locally (`npx playwright test`). CI on `main` runs the data tests, smoke, and the HTTP tests in the `smoke` job. `test/agent-hooks.test.ts` and Playwright stay local.

| Layer              | Tool                               | Version                 | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------ | ---------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| unit + integration | Vitest via Astro `getViteConfig()` | 5.x (see package.json)  | `test/own-band-read.test.ts`, `test/rejected-band-write.test.ts`, `test/band-invite.test.ts`, `test/song-pool.test.ts`, `test/setlist-size.test.ts`, `test/voting-round.test.ts`, `test/song-ratings.test.ts`, `test/profiles.test.ts`, `test/round-members.test.ts`, `test/setlist.test.ts`, `test/rate-songs-state.test.ts` (pure state of the rating screen, no database), `test/dashboard-bands.test.ts` (pure rule of the dashboard, no database); over HTTP: `test/band-http.test.ts`, `test/band-invite-http.test.ts`, `test/song-pool-http.test.ts`, `test/setlist-size-http.test.ts`, `test/voting-round-http.test.ts`, `test/song-ratings-http.test.ts`, `test/account-name-http.test.ts`, `test/round-members-http.test.ts`, `test/setlist-http.test.ts`; local Supabase only. Cloudflare Vite plugins stripped so tests run in Node. `@cloudflare/vitest-plugin` only if a future test needs the Workers runtime. checked: 2026-10-19 |
| API mocking        | none                               | —                       | Real local Supabase sessions; do not assert hosted Supabase. See §6                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| e2e                | Playwright Test                    | 1.65.1                  | `tests/e2e/seed.spec.ts` (auth redirect), `tests/e2e/own-band-boundary.spec.ts` (Risk #2); local only, no rollout phase. Setup details in `context/foundation/test-stack.md`. checked: 2026-12-24                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| mutation           | Stryker with the Vitest runner     | 10.x (see package.json) | Selective, on risk-critical modules; not a gate. Rules in `AGENTS.md`. checked: 2026-12-24                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| accessibility      | none                               | —                       | No rollout phase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| AI-native          | none — checked: 2026-10-18         | n/a                     | Not used. Interview Q5 excluded visual snapshots                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

**Stack grounding tools (current session):**

- Docs: none — Context7 is not available in the current session. Official Astro testing guide and Cloudflare Workers Vitest docs were opened via web search instead; checked: 2026-10-18
- Search: Cursor web search — Exa.ai is not available in the current session. Used to find the Astro and Cloudflare pages above; checked: 2026-10-18
- Runtime/browser: Playwright MCP and Cursor browser — available, not used. A browser pass is a worse cost × signal fit than a fixture assertion for §2; checked: 2026-10-18
- Provider/platform: none — GitHub, Cloudflare, and Supabase MCP are not available in the current session. Linear is present and is not a test gate; checked: 2026-10-18

## 5. Quality Gates

The full set of gates that must pass before a change reaches production.
"Required for §3 Phase <N>" means the gate is enforced once that rollout
phase lands; before that, the gate is `planned`.

| Gate                | Where        | Required?                                          | Catches                                                                |
| ------------------- | ------------ | -------------------------------------------------- | ---------------------------------------------------------------------- |
| lint + typecheck    | local + CI   | required                                           | syntactic / type drift                                                 |
| auth-redirect smoke | CI on `main` | required                                           | sign-in redirect regression                                            |
| unit + integration  | local + CI   | required; `test/agent-hooks.test.ts` is local only | logic regressions on §2                                                |
| e2e                 | local        | optional; not in CI                                | browser-level regression of the auth redirect and the Risk #2 boundary |

## 6. Cookbook Patterns

How to add new tests in this project. Each sub-section is filled in once
the relevant rollout phase ships; before that, the sub-section reads
"TBD — see §3 Phase <N>."

### 6.1 Adding a unit test

- **Example:** `test/rejected-band-write.test.ts` — the name-length rule on `createBand`.
- **Command:** `npm test` (Vitest via `vitest.config.ts`; needs local Supabase and `.env` with `SUPABASE_URL`, `SUPABASE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` for teardown).
- **Oracle:** a rejected name throws an `Error` whose message contains `Band name must be 1–80 characters` (en dash), and no new band id is stored. Edge names `A` and an 80-character string must return ids.
- **Do not** mock `createBand` or point at hosted Supabase — the test exists to catch RLS and the `create_band` function, not a stub.

### 6.2 Adding an integration test

- **Example:** `test/own-band-read.test.ts` — another user's band id must not appear in `listMyBands` or `getMyBand`.
- **Command:** `npm test`.
- **Session:** sign up a real user against local Supabase (`test/helpers/sign-in.ts`), then call `listMyBands` / `getMyBand` with that user's JWT client. **`listMyBands` is not mocked.**
- **Also in this rollout:** `test/rejected-band-write.test.ts` covers a direct `band_members` insert/update that must not let user B read user A's band or change A's visible role.
- **Invite rule (Risk #7):** `test/band-invite.test.ts` — only the band's current token admits a user, as `member`, and only to that band. Unknown, malformed, and rotated tokens return `null` and leave the band list unchanged.
- **Song pool (Risks #2 and #3, pool part):** `test/song-pool.test.ts` — only band members read the pool or add songs, a song outside the server rule or a duplicate is not stored, and only the author removes a song. Direct `songs` writes change nothing.
- **Setlist size (input of Risk #6):** `test/setlist-size.test.ts` — a band starts at 3, only its owner changes the size, and only within 1–10. A direct `bands` update changes nothing. How the size shapes a setlist is in `test/setlist.test.ts`.
- **Voting round (Risk #2, start part of Risk #5, draw part of Risk #6):** `test/voting-round.test.ts` — only the owner starts and cancels a round, a pool of 12 gives 10 songs, a smaller pool gives all, and only members see the round and its songs; the refused removals confirm the same songs. A member of several bands gets the running rounds from the one that started first, and a stranger gets none. Setlists are not covered.
- **Song ratings (Risk #2, rating part of Risk #5):** `test/song-ratings.test.ts` — a member keeps one rating of 1–5 per drawn song, and a second one replaces it. Nobody reads another person's rating, also not through `xmax`, and a stranger reads neither the songs nor the number of voters. A person counts as a voter only after rating every song. Direct `song_ratings` writes change nothing. Setlists are not covered.
- **Account name:** `test/profiles.test.ts` — sign-up stores a name of 1–40 characters, and a wrong or missing one never blocks the account. Nobody reads another person's profile row.
- **People in a round (Risks #2 and #5, the "who votes" part of Risk #4):** `test/round-members.test.ts` — only the owner skips someone else, a finished person and the last one voting cannot be skipped, also when two people act at once, and only the skipped person can come back, with their earlier ratings. The list carries no ratings and is empty for a stranger.
- **Setlist (Risks #4 and #6, setlist part of Risk #2):** `test/setlist.test.ts` — a setlist appears only with the last missing rating or with the skip of the last missing person, and a skipped person's ratings do not count. It has the owner's N songs or the whole round, ties follow the rule in §2, and all songs of the round stay in the pool. It changes only when the next round is finished, two people finishing at once make one setlist, and a stranger neither reads it nor changes it. The expected orders are written by hand.
- **Rating screen (no database):** `test/rate-songs-state.test.ts` — a rating that ended the round opens the result and clears the queue. Changes made before sending go out before the last missing rating.
- **Dashboard bands (no database):** `test/dashboard-bands.test.ts` — the highlighted band is the one with the oldest round that still waits for the user's ratings, and the others keep their order. The sentences and states are written by hand, also for a skipped person, a person without a name, and a progress or rounds that could not be read.

### 6.3 Adding an e2e test

- **When:** only when the risk needs a browser. §1 cost × signal still applies; prefer §6.1, §6.2, or §6.4 when they give the same signal.
- **Example:** `tests/e2e/own-band-boundary.spec.ts` — another user's band is absent from the dashboard, and `/bands/{id}` shows "Not found".
- **Command:** `npx playwright test tests/e2e/<name>.spec.ts`; the full suite is `npx playwright test`. Playwright builds and starts preview itself, or reuses a local server already on port 4321.
- **Prerequisite:** local Supabase, and `.env` with `E2E_USERNAME` and `E2E_PASSWORD` of an existing user plus `SUPABASE_SERVICE_ROLE_KEY` for teardown.
- **Session:** specs start signed in through `tests/e2e/auth.setup.ts`. For a signed-out path, clear `storageState` as in `tests/e2e/seed.spec.ts`.
- **Data:** create another user's data over HTTP (`tests/e2e/helpers/http-band-fixture.ts`) and delete it in `afterEach` (`tests/e2e/helpers/e2e-teardown.ts`, local Supabase only).

### 6.4 Adding a test for a new API endpoint

- **Example:** `test/band-http.test.ts` — write-boundary refusal through `POST /api/bands` (81-character name redirects to `/dashboard?error=` with the same raise sentence as §6.1) and another user's band page returns 404 on `GET /bands/{id}`.
- **Example with a sign-in redirect:** `test/band-invite-http.test.ts` — the invite link on the band page, the return to `/invite/{token}` after sign-in, and joining through `POST /api/invites/join`. Opening the invite alone must leave `/bands/{id}` at 404.
- **Example with a form error on the band page:** `test/song-pool-http.test.ts` — adding through `POST /api/bands/{id}/songs` and removing through `POST /api/bands/{id}/songs/remove`. A refusal redirects to `/bands/{id}?songError=`; the owner and another member cannot remove someone else's song, although neither sees a remove button. Each error is shown only in its own part of the page, and an error of the form leaves the form open.
- **Example with a different view per role:** `test/setlist-size-http.test.ts` — saving through `POST /api/bands/{id}/setlist-size`. A refusal redirects to `/bands/{id}?sizeError=`; the owner gets the form, a member only the sentence with the size.
- **Example with a state that locks other forms:** `test/voting-round-http.test.ts` — `POST /api/bands/{id}/voting-round` and `POST /api/bands/{id}/voting-round/cancel`. A refusal redirects to `/bands/{id}?roundError=`; during a round the setlist size and the drawn songs are locked, and only the author of a drawn song sees its removal disabled. The owner has exactly one "Start voting round", and nobody has one during a round. The dashboard is checked before, during, and after the round.
- **Example with a JSON answer:** `test/song-ratings-http.test.ts` — `POST /api/bands/{id}/voting-round/rate` answers 200 with the number of voters, or 400, 401, and 409 without a redirect. The same file covers `/bands/{id}/rate`, the round strip on the band page before, during, and after rating for the owner and a member, and `Cache-Control: no-store` on both pages.
- **Example with a page every account may have to pass:** `test/account-name-http.test.ts` — an account without a name goes to `/account/name` and back to the opened page, never outside the app. Every sign-up in a test sends `name`.
- **Example with the whole text of a region compared:** `test/round-members-http.test.ts` — `POST /api/bands/{id}/voting-round/skip` and `/return`, the list of people for the owner, a member, and a skipped person, and `/bands/{id}/rate` while skipped.
- **Example with a result that several pages show:** `test/setlist-http.test.ts` — the whole text of `#setlist` for the owner and a member: the next step for each role before the first round, nothing during it, then the setlist, also during the next round. The dashboard says who the round waits for, highlights the band for a person with songs to rate, and then says "Setlist ready". The last rating answers with `setlistReady: true` and a repeated one with 409. A stranger gets 404.
- **Command:** `npm run test:http` with `vitest.http.config.ts`. It runs every HTTP file listed in that script. **`npm test` excludes them** so the data suite does not require preview. A new HTTP file must be added to the `test:http` script in `package.json` and to `exclude` in `vitest.config.ts`.
- **Prerequisite:** build and start preview (`npm run build`, then `npm run preview`) against the same local Supabase. `BASE_URL` defaults to `http://localhost:4321`; set it when preview runs elsewhere.
- **Shape:** cookie jars and `redirect: "manual"`, like `scripts/smoke.mjs`; the shared functions are in `test/helpers/http-session.ts` — do not fold these checks into smoke.

### 6.5 Adding a test for a new content-build rule

- Not applicable. JamSet has no content-build pipeline.

### 6.6 Per-rollout-phase notes

- **Rollout §3 Phase 1 (`testing-runner-own-band-boundary`):** policies and `create_band` are exercised against **local Supabase** only (`127.0.0.1` / `localhost`). After each data test, `test/helpers/remove-created-rows.ts` deletes memberships, bands, and auth users this run created (`SUPABASE_SERVICE_ROLE_KEY` — teardown only, never passed into band services under test). HTTP mapping (`test/band-http.test.ts`) needs a **separate preview process**; it is not part of `npm test`.
- **Rollout §3 Phase 4 (`join-band-by-invite`):** Risk #7 is covered on two layers. `test/band-invite.test.ts` proves the join rule and RLS on the data; `test/band-invite-http.test.ts` proves the invite cookie, the redirects, and that `GET /invite/{token}` writes nothing. Invites need no teardown of their own: they are deleted with the band.
- **Rollout §3 Phase 5 (`testing-ci-floor`):** the `smoke` job in `.github/workflows/ci.yml` runs `npm test` without `test/agent-hooks.test.ts` (it checks the Cursor hooks, not the app), then builds, starts preview, and runs `npm run smoke` and `npm run test:http`. `npm test` picks up a new `test/*.test.ts` file by itself. A new HTTP test file must also be added to the `test:http` script and to the `exclude` list in `vitest.config.ts`. `SUPABASE_SERVICE_ROLE_KEY` is set only in the two test steps.
- **Outside the rollout (`add-song-to-pool`):** the pool part of Risk #2 (reading) and Risk #3 (rejected song writes) is covered on two layers. `test/song-pool.test.ts` proves the rules and RLS on the data; `test/song-pool-http.test.ts` proves the redirects, the error messages, and what the band page shows. Rounds and setlists are not covered. Songs need no teardown of their own: they are deleted with the band.
- **Outside the rollout (`owner-sets-setlist-size`):** only the setting is covered, on the data and over HTTP. The setlist length came later, with `rehearsal-setlist-from-votes`.
- **Outside the rollout (`owner-starts-voting-round`):** starting, cancelling, the draw size, and the locks are covered on the data and over HTTP. The draw's fairness was checked once by hand, because a random result needs no permanent test. The setlist (Risks #4 and #6) came later, with `rehearsal-setlist-from-votes`; the current-round song list (Risk #1) stays open. Rounds need no teardown of their own: they are deleted with the band.
- **Outside the rollout (`member-rates-round-songs`):** the rating part of Risk #5 is covered on two layers. `test/song-ratings.test.ts` proves the rules and RLS on the data; `test/song-ratings-http.test.ts` proves the endpoint, the rating page, and the strip. Swiping, the keyboard, and the reload after the Back button have no automated test. The setlist part of Risks #4 and #6 came later, with `rehearsal-setlist-from-votes`. Risk #1 stays open. Ratings need no teardown of their own: they are deleted with the band.
- **Outside the rollout (`skip-member-in-round`):** the rules of skipping and account names are covered on the data and over HTTP. The lock against two people skipping at once was checked by removing it: the test failed. Risk #4 was closed later, with `rehearsal-setlist-from-votes`. Names and skips need no teardown of their own: they are deleted with the account and the round.
- **Outside the rollout (`rehearsal-setlist-from-votes`):** Risks #4 and #6 and the setlist part of Risk #2 are covered on the data and over HTTP, and the end of the rating screen as pure state. The questions before a skip, the toast, and the focus and scroll to the setlist have no automated test. Setlists need no teardown of their own: they are deleted with the band.
- **Outside the rollout (`calm-violet-ui`):** a new look for the dashboard, the band page, and the rating screen, without new rules for rounds or access. `test/dashboard-bands.test.ts` covers which band the dashboard highlights. The HTTP tests follow the new regions of the band page (`#pool-header`, `#song-form`, "Band settings") and the new dashboard sentences. The refresh without a page load, focus, contrast, and layout at 1440 and 375 px have no automated test in the repo.

## 7. What We Deliberately Don't Test

Exclusions agreed during the rollout (Phase 2 interview, Q5). Future
contributors should respect these unless the underlying assumption changes.

- **Dashboard state kitchen sink under `/dev`** — small blast radius, trusted eyes only. Re-evaluate if that page becomes a member-facing flow. (Source: Phase 2 interview Q5.)
- **Generated Wrangler types** — the generator is the check. Re-evaluate if those types are hand-edited. (Source: Phase 2 interview Q5.)
- **Visual snapshots of sign-in and sign-up** — they break when the page chrome changes and catch no product rule. Re-evaluate if a visual regression has a product cost. (Source: Phase 2 interview Q5.)
- **External providers, including Supabase** — assert JamSet rules on internal fixtures. Re-evaluate if a JamSet rule can only be observed through the provider. (Source: Phase 2 interview Q5.)

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-10-18 (2026-12-24: only status, stack, and gate facts in §3–§5 synced with the repo; risks not re-reviewed; later that day §3 Phase 4, §4, and §6 synced with the invite tests from `join-band-by-invite`; 2026-12-25: only facts in §4 and §6 synced with the song pool tests from `add-song-to-pool` the setlist size tests from `owner-sets-setlist-size`, and the voting round tests from `owner-starts-voting-round`; risks not re-reviewed; 2026-12-26: only facts in §4 and §6 synced with the rating tests from `member-rates-round-songs`; risks not re-reviewed; 2026-12-27: the setlist rules from `rehearsal-setlist-from-votes` synced in Risks #4 and #6, §3 Phase 3, §4, and §6; other risks not re-reviewed; later that day only facts in §4 and §6 synced with the dashboard and band page tests from `calm-violet-ui`; risks not re-reviewed)
- Stack versions last verified: 2026-12-24 (Vitest, Playwright, Stryker, from installed packages)
- AI-native tool references last verified: 2026-10-18

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
