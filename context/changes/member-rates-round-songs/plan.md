# Ocenianie utworów w rundzie — Implementation Plan

## Overview

W trakcie rundy każdy członek zespołu, także owner, przechodzi wylosowane utwory po kolei, może ich posłuchać pod linkiem i ocenia każdy w skali 1–5. Zespół widzi, ile osób skończyło. Zmiana realizuje S-06 z roadmapy (US-01, FR-007).

## Current State Analysis

- Runda i wylosowane utwory są w `voting_rounds` i `voting_round_songs`. Zapisana runda to runda trwająca; anulowanie usuwa ją razem z utworami rundy.
- Wylosowany utwór widzi dziś tylko jego autor (`voting_round_songs_select_author`). Bez zmiany tej reguły członkowie nie mogą oceniać.
- Tabeli ocen ani ekranu oceniania nie ma. Pasek rundy pokazuje tylko liczbę utworów i datę startu.
- Zapisy idą wyłącznie przez funkcje `security definer`. Funkcje zależne od rundy najpierw blokują wiersz zespołu (`for no key update`).

## Desired End State

Członek wchodzi z paska rundy na `/bands/{id}/rate`, ocenia utwory w swojej losowej kolejności, może pominąć utwór i wrócić, a po ostatniej ocenie widzi „All songs rated” z listą swoich ocen. Ocenę może zmienić, dopóki runda trwa. Pasek rundy pokazuje, ile osób skończyło i co zostało danej osobie. Nikt nie widzi cudzych ocen. Potwierdzają to testy danych i HTTP oraz sprawdzenie ekranów w 1440 i 375 px.

### Key Discoveries:

- `supabase/migrations/20261227120000_create_voting_rounds.sql`: wzór funkcji, blokady i jednakowych komunikatów dla obcej osoby i nieistniejącego zespołu.
- `count_band_members` zwraca liczbę każdemu członkowi, a obcemu `null`, więc wystarczy do „X of Y”.
- `src/lib/services/songs.ts`: `Song.inRound` po otwarciu odczytu będzie prawdziwe dla każdego wylosowanego utworu. `Remove` nadal widzi tylko autor.
- `src/lib/post-in-place.ts` pobiera po każdym zapisie całą stronę zespołu. Przy 10 ocenach z rzędu byłoby to zbędne.
- `src/middleware.ts` już chroni wszystko pod `/bands`.

## What We're NOT Doing

- Setlisty, zamykania rundy, średnich i remisów (S-07). Po ocenach wszystkich runda trwa dalej.
- Pomijania osoby, która nie głosuje (S-08).
- Tutorialu pokazującego przesuwanie. Użytkownik chce go dodać później, osobno.
- Brzegu sąsiedniej karty na telefonie.
- Odtwarzacza w aplikacji (PRD, Non-Goals).
- Odświeżania liczby głosujących na żywo. Liczba jest aktualna po wejściu na stronę i po zapisaniu oceny.
- Oceniania bez JavaScriptu.
- Zmian w migracjach S-05 i wdrożenia na produkcję.

## Implementation Approach

Baza pilnuje zasad: jedna ocena osoby na utwór wynika z klucza głównego, a zapis idzie przez jedną funkcję. Losową, stałą kolejność daje sortowanie po skrócie z rundy, osoby i utworu, więc nie trzeba jej zapisywać. Ekran jest jedną wyspą React na stronie w `AppLayout`. Endpoint oceny odpowiada JSON-em zamiast przekierowaniem, bo ekran potrzebuje tylko wyniku zapisu i liczby osób.

## Critical Implementation Details

- **Przeciek przez `xmax`:** klucz obcy oceny blokuje wiersz utworu rundy, a członek może odczytać ten ślad w kolumnie systemowej. Funkcja zapisu blokuje więc `for key share` wszystkie utwory rundy, żeby nie zdradzać, który utwór ktoś ocenił.
- **Kolejność zapisów:** oceny wysyłają się jedna po drugiej. Inaczej starsze kliknięcie mogłoby dotrzeć ostatnie i nadpisać nowsze.
- **Przesuwanie a kliknięcie:** gest zaczęty na przycisku oceny nie może zapisać oceny. Pionowe przewijanie strony musi działać (`touch-action: pan-y`).

## Phase 1: Baza i zasady

### Overview

Zapis i odczyt ocen z regułami dostępu oraz testy na danych.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261228120000_create_song_ratings.sql`

**Intent**: Dodać oceny, otworzyć zespołowi odczyt wylosowanych utworów i dać aplikacji trzy funkcje: listę do oceny, zapis oceny i liczbę osób, które skończyły.

**Contract**:

- Tabela `song_ratings`: `round_id`, `song_id`, `user_id`, `score`; klucz główny z trzech pierwszych; `score` od 1 do 5. Klucz obcy `(round_id, song_id)` do `voting_round_songs` i `user_id` do `auth.users`, oba z `on delete cascade`.
- RLS: osoba czyta tylko własne oceny i tylko jako członek zespołu; bezpośredni insert, update i delete są odrzucane.
- `voting_round_songs`: zamiast polityki autora odczyt dla członków zespołu tej rundy.
- `list_round_songs(target_round_id)`, `security invoker`: `id`, `title`, `artist`, `url` i własna ocena (`null`, gdy brak), w kolejności `md5(runda || osoba || utwór)`.
- `rate_song(target_band_id, target_round_id, target_song_id, new_score)`, `security definer`: sprawdza kolejno logowanie, członkostwo i zakres oceny, blokuje wiersz zespołu, sprawdza rundę i utwór, blokuje utwory rundy, po czym dodaje albo zmienia ocenę. Komunikaty: `Only band members can rate songs`, `Rating must be 1–5`, `This voting round has already ended`, `This song is not in the voting round`.
- `count_round_voters(target_round_id)`, `security definer`: liczba obecnych członków, którzy ocenili wszystkie utwory rundy; `null` dla osoby spoza zespołu.
- Prawo wykonania funkcji ma tylko `authenticated`, tak jak w S-05.

#### 2. Serwis i typy

**File**: `src/lib/services/song-ratings.ts`, `src/lib/services/bands.ts`, `src/lib/services/songs.ts`, `src/types.ts`

**Intent**: Udostępnić funkcje bazy aplikacji i poprawić opis `Song.inRound`.

**Contract**: `listRoundSongs`, `rateSong`, `countRoundVoters`; typ `RoundSong` z polem `myRating: number | null`; ręczny typ `Database` uzupełniony o tabelę i funkcje. Nieprawidłowy identyfikator jest odrzucany przed zapytaniem, jak w `cancelVotingRound`.

#### 3. Testy danych

**File**: `test/song-ratings.test.ts`, `test/voting-round.test.ts`

**Intent**: Sprawdzić zasady z PRD na prawdziwych sesjach lokalnego Supabase. Testy S-05 mówiące, że losowanie zna tylko autor, zmienić na nową regułę: zna je zespół, a obca osoba nie.

**Contract**: przypadki wymienione w „Testing Strategy”.

### Success Criteria:

#### Automated Verification:

- Migracja wchodzi na lokalną bazę bez błędów: `npx supabase migration up`
- Testy danych przechodzą: `npm test`
- Lint i typy przechodzą: `npm run lint` i `npx astro check`

#### Manual Verification:

- Użytkownik potwierdza reguły sprawdzone testami: jedna ocena na utwór, brak wglądu w cudze oceny, zespół widzi wylosowane utwory

---

## Phase 2: Ekran oceniania i podsumowanie

### Overview

Strona `/bands/{id}/rate` zgodna z mockupem `mockup/rate-songs.png` oraz `mockup/rate-mobile.png`.

### Changes Required:

#### 1. Endpoint oceny

**File**: `src/pages/api/bands/[id]/voting-round/rate.ts`

**Intent**: Zapisać ocenę i zwrócić świeżą liczbę osób.

**Contract**: `POST` z polami formularza `roundId`, `songId`, `score` (formularz, nie JSON, zachowuje ochronę Astro przed żądaniem z obcej strony). Odpowiedź JSON: `200 { votedCount, memberCount }`, `400 { error }` dla odrzuconej oceny, `401` bez sesji, `409 { error }` dla zakończonej rundy, `500 { error }` dla nieznanego błędu, który trafia do logu. Błąd samego liczenia osób po udanym zapisie daje `200` z `null`.

#### 2. Strona

**File**: `src/pages/bands/[id]/rate.astro`

**Intent**: Wczytać zespół, rundę, utwory i liczby, a potem pokazać ekran albo wyjaśnić, czemu go nie ma.

**Contract**: `AppLayout`. Stany: ocenianie; brak rundy („No voting round right now” i powrót do zespołu); zespół niedostępny (404 jak na stronie zespołu); błąd wczytania (503 i „Try again”). Odpowiedź ma `Cache-Control: no-store`, żeby ponowne wejście nie pokazało starych ocen.

#### 3. Ekran

**File**: `src/components/bands/RateSongs.tsx`, `src/components/bands/RatingScale.tsx`, `src/lib/use-swipe.ts`

**Intent**: Karta utworu ze skalą 1–5, przechodzenie, postęp i podsumowanie.

**Contract**:

- Start na pierwszym nieocenionym utworze, a gdy wszystkie są ocenione, na podsumowaniu.
- Ocena zapisuje się od razu po kliknięciu i nie przechodzi dalej. Wyjątek: ocena ostatniego brakującego utworu otwiera podsumowanie, ale tylko gdy wszystkie oceny są zapisane, a osoba nadal jest na tym utworze. W innym razie zostaje przycisk „See your ratings”.
- Od `lg`: „Previous”, „Next” i lista „Your ratings”, z której można wybrać utwór. Poniżej `lg` na ekranie dotykowym (`pointer: coarse`): tylko przesuwanie; przyciski istnieją wyłącznie dla czytnika ekranu i klawiatury i są widoczne dopiero po fokusie. W wąskim oknie na komputerze „Previous” i „Next” zostają.
- Za ostatnim utworem jest pierwszy i odwrotnie, żeby na telefonie łatwo wrócić do pominiętych.
- Kreski postępu odróżniają utwory ocenione, nieocenione i bieżący. Obok jest „N songs left to rate”, a gdy wszystko ocenione, przycisk „See your ratings”, który wraca do podsumowania.
- Podsumowanie: „All songs rated”, „Waiting for N more people” albo „Everyone has voted”, lista ocen; wybór utworu otwiera jego kartę.
- Link „Listen on {host}” otwiera nową kartę z `rel="noopener noreferrer"`. Bardzo długi tytuł, wykonawca i host nie rozpychają karty.
- Skala to grupa radiowa z nazwą. Strzałki przenoszą tylko fokus, a ocenę zapisuje Enter, spacja lub kliknięcie. Zmiana utworu jest ogłaszana czytnikowi ekranu. `prefers-reduced-motion` wyłącza ruch karty.
- Nieudany zapis przywraca ostatnią zapisaną ocenę i pokazuje błąd przy skali. Zakończona runda blokuje ocenianie i daje powrót do zespołu. Brak sesji prowadzi do logowania.
- Zapis idzie z `keepalive`, więc wyjście ze strony go nie przerywa. Gdy jakiś zapis jest niedokończony, przeglądarka ostrzega przed wyjściem (`beforeunload`).

#### 4. Podgląd stanów i kontrola kolorów

**File**: `src/pages/dev/dashboard-states.astro`, `scripts/check-dashboard-tokens.mjs`

**Intent**: Dodać nowe stany do podglądu i nowe pliki do kontroli kolorów.

**Contract**: ocenianie, podsumowanie i brak rundy.

#### 5. Testy HTTP

**File**: `test/song-ratings-http.test.ts`, `package.json`, `vitest.config.ts`

**Intent**: Sprawdzić endpoint i stronę przez HTTP.

**Contract**: plik dopisany do `test:http` i do `exclude` w `vitest.config.ts`.

### Success Criteria:

#### Automated Verification:

- Lint, typy i build przechodzą: `npm run lint`, `npx astro check` i `npm run build`
- Kontrola kolorów przechodzi: `node scripts/check-dashboard-tokens.mjs`
- Testy HTTP przechodzą na świeżym podglądzie: `npm run test:http`

#### Manual Verification:

- Ekran w 1440 i 375 px zgadza się z mockupem, także z bardzo długim tytułem
- Przesuwanie na telefonie zmienia utwór, nie zapisuje oceny i nie blokuje przewijania strony
- Pominięcie utworu, powrót, zmiana oceny i podsumowanie działają

---

## Phase 3: Strona zespołu

### Overview

Pasek rundy prowadzi do oceniania i pokazuje postęp.

### Changes Required:

#### 1. Pasek rundy

**File**: `src/components/bands/VotingRoundStrip.astro`, `src/pages/bands/[id].astro`

**Intent**: Pokazać liczbę utworów, liczbę osób, które skończyły, i następny krok danej osoby.

**Contract**: „5 songs · 1 of 4 people have voted”, a przy zaczętym ocenianiu także „2 songs left for you”. Przycisk: „Rate songs”, „Continue rating” albo „See your ratings”. Poprawna liczba pojedyncza. Gdy liczenia nie da się wykonać, znika tylko ta część zdania, a błąd trafia do logu. Po cofnięciu w przeglądarce pasek jest aktualny: strona zespołu ma `Cache-Control: no-store`, a przywrócona z pamięci (`pageshow` z `persisted`) przeładowuje się, gdy trwa runda.

#### 2. Potwierdzenie anulowania

**File**: `src/components/bands/CancelRoundButton.tsx`

**Intent**: Uprzedzić, że anulowanie usuwa oceny.

**Contract**: „Cancel this voting round? All ratings will be deleted. The songs stay in the pool, and you can start a new round.”

#### 3. Testy i dokumentacja

**File**: `test/song-ratings-http.test.ts`, `test/voting-round-http.test.ts`, `src/pages/dev/dashboard-states.astro`, `context/foundation/test-plan.md`

**Intent**: Sprawdzić trzy stany paska i opisać nowe testy w §4 i §6 planu testów.

**Contract**: ryzyko #5 pokryte w części dotyczącej ocen; #1, #4 i #6 nadal otwarte w części dotyczącej setlisty.

### Success Criteria:

#### Automated Verification:

- Pełny zestaw przechodzi: `npm test`, `npm run test:http`, `npm run smoke`, `npm run lint`, `npx astro check` i `npm run build`

#### Manual Verification:

- Pasek w 1440 i 375 px zgadza się z mockupem u ownera i u członka
- Pełny przebieg dwóch osób działa: start, ocenianie, liczba osób, anulowanie rundy

---

## Testing Strategy

### Integration Tests:

- Druga ocena tego samego utworu zmienia pierwszą; zapisany jest jeden wiersz.
- Oceny 0 i 6 są odrzucone, a 1 i 5 przyjęte.
- Osoba spoza zespołu nie widzi utworów rundy, nie oceni utworu i nie pozna liczby głosujących.
- Członek nie odczyta cudzej oceny. Bezpośredni zapis do `song_ratings` niczego nie zmienia.
- `xmax` utworów rundy nie zdradza, który utwór ktoś ocenił.
- Utwór z puli, który nie został wylosowany, i zakończona runda są odrzucone.
- Kolejność jest taka sama przy każdym odczycie. Oczekiwaną kolejność test liczy niezależnie, dla dwóch osób.
- Osoba liczy się jako głosująca dopiero po ocenie wszystkich utworów.
- Osoba, która dołączyła po starcie, może oceniać.
- Anulowanie rundy usuwa oceny, a nowa runda zaczyna bez nich.

### HTTP Tests:

- Odpowiedzi endpointu: 200, 400, 401 i 409.
- Strona oceniania dla członka, dla obcej osoby (404), bez sesji (logowanie) i bez rundy.
- Pasek w trzech stanach.
- `Cache-Control: no-store` na stronie zespołu i oceniania.

### Manual Testing Steps:

1. Dwie osoby w dwóch przeglądarkach: owner startuje rundę, obie osoby oceniają.
2. Przesuwanie na telefonie, także gest zaczęty na przycisku oceny i przewijanie w pionie.
3. Anulowanie rundy, gdy druga osoba jest na ekranie oceniania.
4. Zapis bez sieci: ocena wraca do zapisanej i widać błąd.
5. Klawiatura: strzałki na skali niczego nie zapisują, a Enter i spacja zapisują.
6. Okno 700 px na komputerze: „Previous” i „Next” są widoczne; na telefonie ich nie ma.
7. Wyjście ze strony tuż po ocenie: ocena jest zapisana. Cofnięcie do zespołu: pasek jest aktualny.

## Performance Considerations

Runda ma najwyżej 10 utworów. Zapisy ocen w jednym zespole ustawiają się w kolejce na blokadzie zespołu, co przy małych zespołach jest bez znaczenia.

## Migration Notes

Migracja tylko dodaje tabelę i funkcje oraz poszerza odczyt utworów rundy. Na produkcję wchodzi po obu migracjach S-05, a przed nową wersją aplikacji. Wymaga osobnej zgody użytkownika.

## References

- Mockup: `context/changes/member-rates-round-songs/mockup/rate-songs.png`
- Poprzednia zmiana: `context/archive/2026-12-25-owner-starts-voting-round/plan.md`
- Wzory: Mobbin — Timeleft, Buddy, stoic., Bonsai, n8n

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza i zasady

#### Automated

- [x] 1.1 Migracja wchodzi na lokalną bazę bez błędów: `npx supabase migration up` — 8bc6c53
- [x] 1.2 Testy danych przechodzą: `npm test` — 8bc6c53
- [x] 1.3 Lint i typy przechodzą: `npm run lint` i `npx astro check` — 8bc6c53

#### Manual

- [x] 1.4 Użytkownik potwierdza reguły sprawdzone testami: jedna ocena na utwór, brak wglądu w cudze oceny, zespół widzi wylosowane utwory — 8bc6c53

### Phase 2: Ekran oceniania i podsumowanie

#### Automated

- [x] 2.1 Lint, typy i build przechodzą: `npm run lint`, `npx astro check` i `npm run build` — a414320
- [x] 2.2 Kontrola kolorów przechodzi: `node scripts/check-dashboard-tokens.mjs` — a414320
- [x] 2.3 Testy HTTP przechodzą na świeżym podglądzie: `npm run test:http` — a414320

#### Manual

- [x] 2.4 Ekran w 1440 i 375 px zgadza się z mockupem, także z bardzo długim tytułem — a414320
- [x] 2.5 Przesuwanie na telefonie zmienia utwór, nie zapisuje oceny i nie blokuje przewijania strony — a414320
- [x] 2.6 Pominięcie utworu, powrót, zmiana oceny i podsumowanie działają — a414320

### Phase 3: Strona zespołu

#### Automated

- [x] 3.1 Pełny zestaw przechodzi: `npm test`, `npm run test:http`, `npm run smoke`, `npm run lint`, `npx astro check` i `npm run build` — 623e99b

#### Manual

- [x] 3.2 Pasek w 1440 i 375 px zgadza się z mockupem u ownera i u członka — 623e99b
- [x] 3.3 Pełny przebieg dwóch osób działa: start, ocenianie, liczba osób, anulowanie rundy — 623e99b
