<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Calm violet UI

- **Plan**: context/changes/calm-violet-ui/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-27
- **Verdict**: NEEDS ATTENTION (wszystkie ustalenia poprawione 2026-12-27)
- **Findings**: 0 critical, 2 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

Kryteria uruchomione ponownie na `166ffad`: `npm run lint`, `npm run build` i `npm run test:http` (54/54) przeszły. `npm test` dał 106/107: test hooka lint w `test/agent-hooks.test.ts` przekroczył limit 20 s, gdy trzy zestawy testów szły naraz. Ten plik uruchomiony osobno przeszedł (12/12).

## Findings

### F1 — Odrzucony start rundy z puli przewija stronę w puste miejsce

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/change-voting-round.ts:60
- **Detail**: Zespół ma setlistę, owner przewinął do puli, a w tym czasie ktoś usunął utwory i pula ma mniej niż 2. Serwer odmawia startu. Powód stoi tylko w nagłówku puli, bo `src/pages/bands/[id].astro` nie powtarza go w pasku rundy, ale kod i tak przewija do pustego paska. Znalezione w kodzie, nieodtworzone w przeglądarce.
- **Fix**: Przewijać do paska tylko wtedy, gdy ma treść. W przeciwnym razie zostawić stronę w miejscu.
- **Decision**: FIXED

### F2 — Po utworzeniu linku zaproszenia strona wraca na górę

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/bands/[id]/invite.ts:29
- **Detail**: Przekierowania po „Create invite link” i „New link” nie mają kotwicy, a wiersz zaproszenia jest teraz na samym dole, pod pulą. Nowego linku ani błędu nie widać, więc wygląda to tak, jakby nic się nie stało. Brak kotwicy jest starszy niż ta zmiana, ale wcześniej karta zaproszenia była na komputerze obok puli. Ten sam brak ma błąd usuwania utworu w `songs/remove.ts`.
- **Fix**: Dodać `#invite-link-row` do przekierowań zaproszenia i `#song-pool` do błędów usuwania, tak jak robi to `setlist-size.ts`, oraz sprawdzić kotwice w testach HTTP.
- **Decision**: FIXED

### F3 — Słaby fokus klawiatury na „Skip” i „I'm not voting”

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/RoundMemberButton.tsx:61
- **Detail**: Po zmianie wariantu na `ghost` zostaje tylko półprzezroczysta obwódka. Na fioletowej płaszczyźnie ma kontrast około 2,5 (wyliczony z tokenów), a minimum to 3.
- **Fix**: Dodać `focus-visible:ring-ring`, jak w `RatingScale`.
- **Decision**: FIXED

### F4 — Plan nie opisuje zmienionego ekranu bez zespołów

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/calm-violet-ui/plan.md
- **Detail**: Plan mówi o otwartym `<details>` „New band”. Po uwagach użytkownika jest karta „Create your first band” na całą szerokość. Zmiana jest opisana tylko w commicie `d8719f5`.
- **Fix**: Dopisać krótką notatkę w `change.md`.
- **Decision**: FIXED

### F5 — Nieaktualny komentarz o miejscu formularza

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/api/bands/[id]/songs.ts:30
- **Detail**: Komentarz mówi, że na telefonie formularz jest pod pulą. Jest teraz nad nią.
- **Fix**: Poprawić komentarz.
- **Decision**: FIXED

### F6 — Reguła jednej płaszczyzny nie wspomina o powiadomieniach

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: AGENTS.md:63
- **Detail**: Powiadomienie o zapisie (`SavedToast.tsx`) też używa `bg-accent`, więc przez chwilę na ekranie są dwie fioletowe płaszczyzny. Było takie przed zmianą, reguła jest nowa.
- **Fix**: Dopisać w regule wyjątek dla powiadomienia.
- **Decision**: FIXED

### F7 — Dwa testy mogą nie zauważyć zepsucia

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: test/band-invite-http.test.ts:187
- **Detail**: Test sprawdza, że member nie widzi „New link”, ale żaden nie sprawdza, że widzi go owner. Podobnie link „Add a song” w `NextStep` jest sprawdzany tylko jako nieobecny.
- **Fix**: Dodać sprawdzenia, że owner widzi oba.
- **Decision**: FIXED

## Przyjęte bez zmian

- Dashboard robi dwa odczyty na każdą trwającą rundę. Plan to zakłada przy kilku zespołach na osobę.
- Runda, która kończy się w trakcie wczytywania dashboardu, pokaże „Voting” do odświeżenia. Tak było przed zmianą.
- `listRoundsInVoting` zwraca `songCount` i `startedAt`, których używa tylko test. Tak chciał plan.
- Sprzed zmiany: błędy formularzy zapisywanych w tle nie są ogłaszane czytnikom ekranu, a pula nie ma stronicowania.
