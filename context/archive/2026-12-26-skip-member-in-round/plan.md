# Pomijanie osoby w rundzie — Implementation Plan

## Overview

Członek może zaznaczyć, że nie głosuje w bieżącej rundzie, a owner może pominąć osobę, która jeszcze nie skończyła. Pominięta osoba wraca przyciskiem. Żeby było wiadomo, kto jest kim, konta dostają imiona. Zmiana realizuje S-08 z roadmapy (US-01, FR-007, FR-008).

## Current State Analysis

- Konto ma tylko e-mail i hasło (`src/pages/api/auth/signup.ts`). Członek czyta z `band_members` tylko własny wiersz.
- `count_round_voters` liczy osoby, które skończyły, a `count_band_members` cały zespół. Ta druga liczba decyduje też o starcie rundy.
- Zapisana runda to runda trwająca. Anulowanie usuwa ją razem z utworami i ocenami.
- `rate_song` przyjmuje ocenę od każdego członka zespołu.

## Desired End State

Każde konto ma imię. W pasku trwającej rundy zespół widzi przy każdej osobie „Voted”, „Not voted yet” albo „Not voting”. Członek może się wypisać z rundy i wrócić, a owner może pominąć osobę, która nie skończyła. „X of Y people have voted” liczy tylko głosujących. Zasady 1–5 z S-08 pilnuje baza, co potwierdzają testy danych i HTTP.

### Key Discoveries:

- `src/lib/services/bands.ts:289-293`, `:317-319`: aplikacja zakłada, że `band_members` zwraca tylko własny wiersz. Polityki tej tabeli nie wolno poszerzyć; listę osób daje osobna funkcja.
- `supabase/migrations/20261227120000_create_voting_rounds.sql:105-107`: każda funkcja zależna od rundy najpierw blokuje wiersz zespołu.
- `src/lib/refresh-band-page.ts:2-3`: region `voting-round` odświeża się po zapisie, więc lista osób w pasku nie wymaga nowego regionu.
- `test/helpers/remove-created-rows.ts:99-111`: sprzątanie usuwa zespoły i konta, więc nowe tabele muszą kasować się kaskadowo.

## What We're NOT Doing

- Zamykania rundy i setlisty (S-07). Po komplecie głosów runda nadal trwa.
- Usuwania osób z zespołu, zmiany imienia po zapisaniu i cofania pominięcia przez ownera.
- Liczenia średnich. Zasadę, że oceny pominiętej osoby nie wpływają na setlistę, wdroży S-07.
- Odświeżania listy na żywo.
- Wdrożenia na produkcję.

## Implementation Approach

Imię mieszka w tabeli `profiles`, a nie w metadanych konta, bo metadane użytkownik może zmienić z pominięciem zasad. Przy rejestracji imię idzie w metadanych, a trigger przepisuje je do `profiles`; dzięki temu działa też, gdy konto czeka na potwierdzenie e-maila i nie ma sesji. Konta bez imienia zatrzymuje middleware.

Pominięcie to wiersz `voting_round_skips` kasowany z rundą. Jedna funkcja zwraca listę osób ze stanem, a aplikacja liczy z niej „X of Y”, więc lista i liczby nie mogą się rozjechać.

## Critical Implementation Details

- **Trigger na `auth.users`:** błąd w nim zablokowałby rejestrację. Brakujące lub niepoprawne imię jest więc pomijane, a konto trafia później na `/account/name`.
- **Powrót po podaniu imienia:** adres powrotu pochodzi z URL. Dozwolone są tylko ścieżki tej samej aplikacji pod `/dashboard`, `/bands` i `/invite`; każda inna daje `/dashboard`.
- **Członek bez imienia:** osoba, która nie logowała się od wdrożenia, nie ma imienia, a API nie wymusza go. Lista pokazuje wtedy „No name yet”.

## Phase 1: Imiona kont

### Overview

Każde nowe konto podaje imię, a istniejące uzupełnia je raz.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261229120000_create_profiles.sql`

**Intent**: Przechować imię konta i zapisać je razem z rejestracją.

**Contract**:

- Tabela `profiles`: `user_id` (klucz główny, `auth.users`, `on delete cascade`), `name` bez spacji na brzegach, 1–40 znaków, z co najmniej jednym widocznym znakiem.
- RLS: osoba czyta tylko własny wiersz; bezpośrednie zapisy są odrzucane. Jawny `grant select` dla `authenticated`.
- Trigger `after insert` na `auth.users`: przepisuje poprawne `raw_user_meta_data.name`, niepoprawne pomija.
- `set_my_name(new_name)`, `security definer`: dodaje albo zmienia imię. Komunikat: `Name must be 1–40 characters`. Wykonuje tylko `authenticated`.

#### 2. Serwis

**File**: `src/lib/services/profiles.ts`, `src/lib/services/bands.ts`

**Intent**: Dać aplikacji odczyt i zapis własnego imienia oraz wspólne sprawdzenie długości.

**Contract**: `getMyName`, `setMyName`, `isValidName`, `NAME_ERROR`; ręczny typ `Database` uzupełniony o tabelę i funkcję.

#### 3. Rejestracja

**File**: `src/components/auth/SignUpForm.tsx`, `src/pages/api/auth/signup.ts`

**Intent**: Zebrać imię na początku formularza i przekazać je z kontem.

**Contract**: pole „Name” z podpowiedzią, że widzi je zespół. Endpoint odrzuca niepoprawne imię tym samym komunikatem i nie zakłada konta.

#### 4. Uzupełnienie imienia

**File**: `src/pages/account/name.astro`, `src/components/auth/NameForm.tsx`, `src/pages/api/account/name.ts`, `src/lib/next-path.ts`, `src/middleware.ts`

**Intent**: Raz zapytać o imię konto, które go nie ma, i odesłać je tam, dokąd szło.

**Contract**: `/account` dochodzi do `PROTECTED_ROUTES`. Na pozostałych chronionych stronach middleware przekierowuje konto bez imienia na `/account/name?next=...`. Błąd odczytu imienia trafia do logu i nie blokuje strony. Konto z imieniem jest z `/account/name` od razu odsyłane dalej. `FocusLayout`.

#### 5. Testy i skrypty

**File**: `test/profiles.test.ts`, `test/account-name-http.test.ts`, `test/helpers/http-session.ts`, `test/band-invite-http.test.ts`, `tests/e2e/helpers/http-band-fixture.ts`, `tests/e2e/auth.setup.ts`, `scripts/smoke.mjs`, `scripts/check-dashboard-tokens.mjs`, `package.json`, `vitest.config.ts`

**Intent**: Sprawdzić imię na danych i przez HTTP, a istniejące rejestracje uzupełnić o imię.

**Contract**: przypadki wymienione w „Testing Strategy”.

### Success Criteria:

#### Automated Verification:

- Migracja wchodzi na lokalną bazę bez błędów: `npx supabase migration up`
- Testy danych przechodzą: `npm test`
- Lint, typy, build i kontrola kolorów przechodzą: `npm run lint`, `npx astro check`, `npm run build` i `node scripts/check-dashboard-tokens.mjs`
- Smoke i testy HTTP przechodzą na świeżym podglądzie: `npm run smoke` i `npm run test:http`

#### Manual Verification:

- Rejestracja i `/account/name` wyglądają dobrze w 1440 i 375 px, także z błędem
- Istniejące konto podaje imię raz i wraca do strony, na którą szło

---

## Phase 2: Zasady pomijania w bazie

### Overview

Pominięcie, powrót i lista osób z regułami dostępu oraz testy na danych.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261230120000_skip_round_members.sql`

**Intent**: Zapisać pominięcia i dać aplikacji trzy funkcje: pominięcie, powrót i listę osób.

**Contract**:

- Tabela `voting_round_skips`: `round_id` i `user_id`, oba z `on delete cascade`, razem klucz główny. Bezpośredni odczyt i zapis są odrzucane.
- Wewnętrzna funkcja „osoba oceniła wszystkie utwory rundy”, niedostępna przez API.
- `skip_round_member(target_band_id, target_round_id, target_user_id)`: sprawdza kolejno logowanie i członkostwo, prawo do pominięcia (siebie każdy, innych owner), blokuje wiersz zespołu, sprawdza rundę, czy cel należy do zespołu, czy nie skończył i czy zostanie ktoś głosujący. Ponowne pominięcie niczego nie zmienia.
- `return_to_round(target_band_id, target_round_id)`: usuwa własne pominięcie pod tą samą blokadą.
- `rate_song`: po blokadzie odmawia osobie pominiętej.
- `list_round_members(target_round_id)`: `user_id`, `name`, `role`, `status` (`voted`, `waiting`, `skipped`), najpierw owner, potem według daty dołączenia i `user_id`. Pusta dla obcej osoby i zakończonej rundy.
- `count_round_voters` znika; liczby pochodzą z listy.
- Komunikaty: `Only band members can skip a voting round`, `Only the owner can skip someone else`, `This person is not in the band`, `This person has already voted`, `Someone has to vote in this round`, `You are not voting in this round`, `This voting round has already ended`.

#### 2. Serwis i typy

**File**: `src/lib/services/round-members.ts`, `src/lib/services/song-ratings.ts`, `src/lib/services/bands.ts`, `src/types.ts`, `src/pages/api/bands/[id]/voting-round/rate.ts`

**Intent**: Udostępnić funkcje bazy i policzyć postęp z listy osób.

**Contract**: `listRoundMembers`, `skipRoundMember`, `returnToRound`; typ `RoundMember` z `isMe`. `memberCount` w `VotingProgress` oznacza osoby głosujące w rundzie. `count_band_members` zostaje przy starcie rundy. Endpoint oceny odpowiada osobie pominiętej 400 z komunikatem bazy.

#### 3. Testy danych

**File**: `test/round-members.test.ts`, `test/song-ratings.test.ts`

**Intent**: Sprawdzić zasady S-08 i zastąpić użycia `countRoundVoters`.

**Contract**: przypadki wymienione w „Testing Strategy”.

### Success Criteria:

#### Automated Verification:

- Migracja wchodzi na lokalną bazę bez błędów: `npx supabase migration up`
- Testy danych przechodzą: `npm test`
- Lint, typy i build przechodzą: `npm run lint`, `npx astro check` i `npm run build`
- Dotychczasowe testy HTTP przechodzą: `npm run test:http`

#### Manual Verification:

- Użytkownik potwierdza reguły sprawdzone testami

---

## Phase 3: Ekrany

### Overview

Lista osób w pasku rundy, pomijanie, powrót i stan osoby pominiętej.

### Changes Required:

#### 1. Endpointy

**File**: `src/pages/api/bands/[id]/voting-round/skip.ts`, `src/pages/api/bands/[id]/voting-round/return.ts`

**Intent**: Zapisać pominięcie i powrót tak jak anulowanie rundy.

**Contract**: `POST` z `roundId`, a przy pominięciu także `userId`. Odmowa wraca na stronę zespołu z `?roundError=`; nieznany błąd trafia tylko do logu. Powrót z ekranu oceniania prowadzi z powrotem na ten ekran.

#### 2. Pasek rundy

**File**: `src/components/bands/VotingRoundStrip.astro`, `src/components/bands/RoundMembers.astro`, `src/components/bands/SkipMemberButton.tsx`, `src/pages/bands/[id].astro`

**Intent**: Pokazać osoby i ich stan oraz dać właściwe akcje.

**Contract**:

- Komputer: lista pod postępem; w wierszu imię, „You” lub „Owner”, stan, a po prawej akcja.
- Telefon: pełna szerokość, stan pod imieniem, przyciski 44 px.
- Owner widzi „Skip” przy osobach, które nie skończyły. Pominięcie innej osoby wymaga potwierdzenia.
- We własnym wierszu „I'm not voting”, a po pominięciu „Vote in this round”. Ktoś, kto skończył albo jest ostatnią głosującą osobą, nie widzi wypisania.
- Pominięta osoba widzi „You're not voting in this round” zamiast przycisku oceniania.
- Gdy listy nie da się wczytać, znika tylko lista i liczby, a błąd trafia do logu.

#### 3. Ekran oceniania

**File**: `src/pages/bands/[id]/rate.astro`

**Intent**: Nie pozwolić pominiętej osobie oceniać i dać jej powrót.

**Contract**: zamiast oceniania „You're not voting in this round” i „Vote in this round”. Osoba pominięta w trakcie oceniania widzi odmowę z endpointu przy skali.

#### 4. Podgląd stanów, testy i dokumentacja

**File**: `src/pages/dev/dashboard-states.astro`, `scripts/check-dashboard-tokens.mjs`, `test/round-members-http.test.ts`, `package.json`, `vitest.config.ts`, `context/foundation/prd.md`, `context/foundation/roadmap.md`, `context/foundation/test-plan.md`

**Intent**: Pokryć nowe stany i zapisać nową regułę.

**Contract**: PRD (US-01, FR-001, FR-007, FR-008) mówi, że setlista czeka na wszystkich głosujących, a konto ma imię. Test-plan opisuje nowe testy; ryzyko #4 zostaje otwarte do S-07.

### Success Criteria:

#### Automated Verification:

- Pełny zestaw przechodzi: `npm test`, `npm run test:http`, `npm run smoke`, `npm run lint`, `npx astro check`, `npm run build` i `node scripts/check-dashboard-tokens.mjs`

#### Manual Verification:

- Pasek i ekran osoby pominiętej wyglądają dobrze w 1440 i 375 px, także z długim imieniem
- Pełny przebieg działa: pominięcie przez ownera, własne wypisanie, powrót i dokończenie oceniania

---

## Testing Strategy

### Integration Tests:

- Imię z rejestracji jest zapisane; puste i 41-znakowe jest pominięte, a konto powstaje. 1 i 40 znaków przechodzi.
- Nikt nie czyta cudzego profilu z tabeli; bezpośredni zapis niczego nie zmienia.
- Członek pomija siebie, owner innych; członek nie pominie innej osoby, a obcy nikogo.
- Nie da się pominąć osoby, która skończyła, ani ostatniej głosującej. Dwa równoczesne wypisania w duecie zostawiają jedną osobę.
- Pominięta osoba nie oceni utworu, po powrocie ma wcześniejsze oceny i może skończyć. Owner nie cofnie pominięcia za nią.
- Nowa runda zaczyna bez pominięć. Stare `roundId` jest odrzucone.
- Lista nie pokazuje ocen i jest pusta dla obcej osoby.

### HTTP Tests:

- Konto bez imienia trafia na `/account/name` i wraca do zaproszenia; obcy adres w `next` daje `/dashboard`.
- Pominięcie i powrót przez endpointy, widok ownera, członka i osoby pominiętej, brak sesji.

### Manual Testing Steps:

1. Zaloguj się na istniejące konto, podaj imię, zaloguj się ponownie: pytanie nie wraca.
2. Dwie osoby w dwóch przeglądarkach: owner pomija członka, członek wraca i kończy ocenianie.

## Performance Considerations

Middleware dodaje jedno krótkie zapytanie o imię na chronioną stronę. Lista osób zastępuje dwa zapytania o liczby jednym.

## Migration Notes

Migracje wchodzą przed nową wersją aplikacji. `count_round_voters` znika w fazie 2, więc stara wersja aplikacji pokaże wtedy pasek bez liczby głosów, dopóki nie wejdzie nowa. Wdrożenie wymaga osobnej zgody użytkownika.

## References

- Research: `context/changes/skip-member-in-round/research.md`
- Zasady S-08: `context/foundation/roadmap.md`
- Poprzednia zmiana: `context/archive/2026-12-26-member-rates-round-songs/plan.md`
- Wzory: [Meetup, web](https://mobbin.com/screens/828c6fd6-516a-46f4-8ebd-986ee44dd9a5), [Luma, telefon](https://mobbin.com/screens/dcc1e158-4cd0-40f4-ac72-ffe9eb3b1ee2)

## Różnice względem planu

- Przycisk to `RoundMemberButton.tsx`, a nie `SkipMemberButton.tsx`: jeden komponent obsługuje pominięcie, wypisanie się i powrót.
- „Vote in this round” jest głównym przyciskiem paska, a nie przyciskiem przy imieniu. Inaczej ten sam przycisk byłby widoczny dwa razy.
- Zapisane imię można zmienić przez `POST /api/account/name`, ale aplikacja nie ma na to ekranu. Późniejsze zmiany nie mogą zakładać, że imię jest stałe.
- Po przeglądzie doszła migracja `20261231120000_refuse_invisible_names.sql`: imię musi mieć widoczny znak.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Imiona kont

#### Automated

- [x] 1.1 Migracja wchodzi na lokalną bazę bez błędów: `npx supabase migration up` — 5321068
- [x] 1.2 Testy danych przechodzą: `npm test` — 5321068
- [x] 1.3 Lint, typy, build i kontrola kolorów przechodzą: `npm run lint`, `npx astro check`, `npm run build` i `node scripts/check-dashboard-tokens.mjs` — 5321068
- [x] 1.4 Smoke i testy HTTP przechodzą na świeżym podglądzie: `npm run smoke` i `npm run test:http` — 5321068

#### Manual

- [x] 1.5 Rejestracja i `/account/name` wyglądają dobrze w 1440 i 375 px, także z błędem — 5321068
- [x] 1.6 Istniejące konto podaje imię raz i wraca do strony, na którą szło — 5321068

### Phase 2: Zasady pomijania w bazie

#### Automated

- [x] 2.1 Migracja wchodzi na lokalną bazę bez błędów: `npx supabase migration up` — 4b8a24d
- [x] 2.2 Testy danych przechodzą: `npm test` — 4b8a24d
- [x] 2.3 Lint, typy i build przechodzą: `npm run lint`, `npx astro check` i `npm run build` — 4b8a24d
- [x] 2.4 Dotychczasowe testy HTTP przechodzą: `npm run test:http` — 4b8a24d

#### Manual

- [x] 2.5 Użytkownik potwierdza reguły sprawdzone testami — 4b8a24d

### Phase 3: Ekrany

#### Automated

- [x] 3.1 Pełny zestaw przechodzi: `npm test`, `npm run test:http`, `npm run smoke`, `npm run lint`, `npx astro check`, `npm run build` i `node scripts/check-dashboard-tokens.mjs` — 67b735f

#### Manual

- [x] 3.2 Pasek i ekran osoby pominiętej wyglądają dobrze w 1440 i 375 px, także z długim imieniem — 67b735f
- [x] 3.3 Pełny przebieg działa: pominięcie przez ownera, własne wypisanie, powrót i dokończenie oceniania — 67b735f
