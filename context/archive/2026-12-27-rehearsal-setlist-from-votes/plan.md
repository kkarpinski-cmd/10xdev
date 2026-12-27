# Setlista na próbę po głosach — Implementation Plan

## Overview

Runda głosowania ma się kończyć setlistą. Gdy ostatnia głosująca osoba oceni wszystkie utwory albo zostanie pominięta ostatnia brakująca osoba, baza od razu wybiera top N utworów, zapisuje setlistę i usuwa rundę. Zespół widzi setlistę na swojej stronie, a na dashboardzie znacznik „Setlist ready”.

## Current State Analysis

- Rundę kończy tylko anulowanie. Po komplecie głosów trwa ona dalej.
- `rate_song` i `skip_round_member` blokują wiersz zespołu przed sprawdzeniem rundy (`supabase/migrations/20261230120000_skip_round_members.sql:215`, `:87`). To jedyne dwie akcje, które mogą dopełnić komplet.
- `has_rated_whole_round` sprawdza komplet ocen jednej osoby (`:35-54`).
- Zapisana runda oznacza w kodzie trwającą rundę. Zależy od tego dziewięć miejsc w SQL i trzy odczyty w serwisach (`research.md`, „Gdzie »runda istnieje« znaczy »runda trwa«”).
- Losowanie nie usuwa utworów z puli, więc FR-010 nie wymaga zmian w puli.
- Nie ma widoku, typu ani tabeli setlisty. Istnieje tylko ustawienie `bands.setlist_size`.

## Desired End State

- Ostatni głos lub ostatnie pominięcie kończy rundę i tworzy setlistę w jednej transakcji.
- Setlista ma min(N, liczba utworów w rundzie) pozycji i nie zmienia się po zmianie N ani po usunięciu utworu z puli.
- Każdy członek widzi setlistę na stronie zespołu aż do końca następnej rundy. Obca osoba nie widzi jej wcale.
- Dashboard pokazuje „Setlist ready”, gdy zespół ma setlistę i nie trwa runda.
- Osoba, która oddała ostatni głos, widzi „The setlist is ready” i przechodzi do setlisty.

Sprawdzenie: testy z każdej fazy oraz przejście całego cyklu przez dwie osoby w przeglądarce.

### Key Discoveries:

- Zmiana typu zwracanego przez `rate_song` wymaga `drop function` i ponownego nadania uprawnień, `create or replace` nie wystarczy.
- `refreshBandPage` przenosi z nowej strony `dataset` i zawartość regionu, ale nie jego klasy (`src/lib/refresh-band-page.ts:37-46`).
- Brak któregoś regionu na stronie wymusza pełne przeładowanie (`src/lib/refresh-band-page.ts:26-30`).
- Ostatnia migracja ma znacznik `20261231120000`, późniejszy niż dzisiejsza data.

## What We're NOT Doing

- Historia rund, ocen i dawnych setlist. Oceny znikają razem z zakończoną rundą.
- Średnie i liczba głosów przy utworach setlisty.
- Stan „nieprzeczytane”, odświeżanie na żywo, e-mail i push.
- Usuwanie wybranych utworów z puli. Mogą być wylosowane ponownie.
- Ręczna zmiana, usuwanie lub zmiana kolejności setlisty.
- Potwierdzenie przed ostatnią oceną. Ostatnia osoba nie poprawi już swoich ocen.
- Blokada w `join_band_by_invite`. Osoba, która dołączy równocześnie z zamknięciem, jest traktowana jak osoba, która dołączyła po rundzie, i widzi gotową setlistę.
- Wdrożenie na produkcję. Wymaga osobnej zgody.

## Implementation Approach

Setlista ma własne tabele z kopią tytułu, wykonawcy i linku, a zakończona runda jest usuwana. Dzięki temu „zapisana runda = trwająca runda” pozostaje prawdą i istniejące sprawdzenia działają bez zmian. To świadoma zmiana wobec zapowiedzi z planu S-05 (stan zakończonej rundy). Zamknięcie jest jedną wewnętrzną funkcją SQL, wywoływaną przez obie akcje.

## Critical Implementation Details

- **State sequencing**: funkcja zamykająca najpierw liczy i zapisuje setlistę, a dopiero potem usuwa rundę. Kaskada usuwa oceny, więc odwrotna kolejność dałaby pustą setlistę.
- **User experience spec**: pusty region `#setlist` musi istnieć zawsze i nie może zostawiać odstępu. Odstęp pod setlistą należy do komponentu, a nie do kontenera, bo odświeżenie nie zmienia klas kontenera.

## Phase 1: Zamknięcie rundy w bazie

### Overview

Baza tworzy setlistę po ostatnim głosie lub pominięciu, a serwis i endpoint oceny to przekazują.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20270101120000_create_setlists.sql`

**Intent**: Dodaje bieżącą setlistę zespołu i zamykanie rundy po komplecie głosów. Znacznik czasu musi być późniejszy niż `20261231120000`.

**Contract**:

- `setlists`: `band_id` jako klucz główny z kaskadą od `bands`, `created_at`. Jeden wiersz na zespół.
- `setlist_songs`: `band_id` z kaskadą od `setlists`, `position` 1–10, `title`, `artist`, `url`; klucz główny `(band_id, position)`. Bez klucza obcego do `songs`.
- RLS: odczyt tylko dla członków zespołu, osobne polityki odmowy dla insert, update i delete, `grant select` dla `authenticated`.
- `close_finished_round(target_round_id uuid) returns boolean`: wewnętrzna: `revoke execute` od `public`, `anon`, `authenticated` i `service_role`, jak przy `has_rated_whole_round`. Zwraca `false`, gdy nikt nie głosuje albo ktoś niepominięty nie skończył. W przeciwnym razie zastępuje setlistę zespołu, usuwa rundę i zwraca `true`. Wywołujący trzyma już blokadę zespołu.
- Kolejność: suma ocen malejąco, liczba piątek malejąco, `songs.created_at` rosnąco, `songs.id`. Liczą się tylko oceny obecnych, niepominiętych członków. Każdy z nich ocenił każdy utwór, więc suma daje tę samą kolejność co średnia, bez zaokrągleń. Limit to `bands.setlist_size`.
- `rate_song` zwraca `boolean`: czy ta ocena zakończyła rundę. Reguły i zdania błędów bez zmian. Po ponownym utworzeniu: `revoke` od `public`, `anon` i `service_role`, `grant` dla `authenticated`.
- `skip_round_member` wywołuje zamknięcie po zapisaniu pominięcia. Sygnatura bez zmian.
- Na końcu migracja zamyka rundy, które już mają komplet głosów, bo nie czeka ich żadne kolejne zdarzenie. Najpierw blokuje zespoły z rundą (`for no key update`), żeby nie ominąć oceny zapisywanej w tej samej chwili.

#### 2. Typy i serwisy

**File**: `src/types.ts`, `src/lib/services/bands.ts`, `src/lib/services/setlists.ts`, `src/lib/services/song-ratings.ts`

**Intent**: Udostępnia setlistę stronom i informację o zakończeniu rundy endpointowi.

**Contract**:

- Typ `Setlist`: `createdAt` i `songs` w kolejności pozycji, każdy z `title`, `artist`, `url`.
- `getSetlist(supabase, bandId): Promise<Setlist | null>` jednym zapytaniem z osadzonymi utworami, żeby nie połączyć dwóch setlist.
- `listBandIdsWithSetlist(supabase): Promise<Set<string>>`, wzór: `listBandIdsInVoting`.
- `rateSong` zwraca `Promise<boolean>`. Typy tabel i funkcji w `Database` uzupełnione.

#### 3. Endpoint oceny

**File**: `src/pages/api/bands/[id]/voting-round/rate.ts`

**Intent**: Mówi przeglądarce, że ta ocena zakończyła rundę.

**Contract**: odpowiedź 200 to `{ votedCount, memberCount, setlistReady }`. Przy `setlistReady: true` obie liczby są `null` i lista osób nie jest odczytywana. Kody błędów bez zmian. Znane ograniczenie: gdy inna osoba zakończy rundę między zapisem oceny a policzeniem głosów, odpowiedź ma `setlistReady: false`, a podsumowanie przez chwilę mówi o możliwości zmiany ocen. Następna zmiana dostaje 409 i ekran zakończonej rundy.

#### 4. Testy

**File**: `test/setlist.test.ts`, `test/song-ratings.test.ts`, `test/round-members.test.ts`, `test/song-ratings-http.test.ts`

**Intent**: Dowodzi ryzyk #4 i #6 oraz setlistowej części #2. Oczekiwane kolejności są wpisane ręcznie, bez liczenia średnich w teście.

**Contract**: przypadki w `test/setlist.test.ts`:

- brak setlisty, dopóki ktoś głosujący nie skończył; ostatnia ocena tworzy ją i usuwa rundę
- pominięcie ostatniej brakującej osoby tworzy setlistę, a jej wcześniejsze oceny nie wpływają na kolejność
- długość równa N oraz wszystkie utwory, gdy runda jest mniejsza niż N
- remis: więcej piątek wygrywa, potem utwór wcześniej dodany do puli
- wszystkie utwory rundy zostają w puli
- zmiana N i usunięcie utworu z puli nie zmieniają setlisty
- anulowanie następnej rundy zostawia setlistę, a zakończenie następnej ją zastępuje i nie miesza utworów z obu rund
- obca osoba nie odczyta setlisty; bezpośrednie zapisy nic nie zmieniają, a wywołanie `close_finished_round` zwraca błąd uprawnień
- dwie ostatnie osoby kończące jednocześnie dają dokładnie jedno zamknięcie i jedną setlistę; próba powtórzona kilka razy

W istniejących testach zmieniają się cztery przypadki z `research.md` („Testy”): sprawdzają to samo co dziś, ale jedna osoba zostawia brakującą ocenę, albo oczekują zakończenia rundy. W `test/song-ratings-http.test.ts` dochodzi `setlistReady: false` w porównaniach całej odpowiedzi (`:138`, `:143`), a osoba dołączająca w trakcie (`:189-192`) dołącza przed ostatnim głosem.

### Success Criteria:

#### Automated Verification:

- Migracje przechodzą od zera na lokalnej bazie: `npx supabase db reset`
- Testy danych przechodzą: `npm test`
- Testy HTTP przechodzą na świeżym buildzie: `npm run test:http`
- Lint i typy przechodzą: `npm run lint` i `npx astro check`

#### Manual Verification:

- Runda z kompletem głosów sprzed migracji zostaje zamknięta przez migrację i ma poprawną setlistę

**Implementation Note**: Krok ręczny 1.5 wykonaj przed pełnym resetem: `npx supabase db reset --version 20261231120000`, runda z kompletem głosów, `npx supabase migration up`, sprawdzenie setlisty. Oba resety kasują lokalne dane, więc przed pierwszym zapytaj użytkownika. Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 2: Setlista na stronie zespołu i dashboardzie

### Overview

Zespół widzi wynik zgodnie z zatwierdzoną makietą (`mockup/`).

### Changes Required:

#### 1. Komponent setlisty

**File**: `src/components/bands/SetlistCard.astro`, `src/components/bands/SongLink.astro`, `src/components/bands/SongPool.astro`, `scripts/check-dashboard-tokens.mjs`

**Intent**: Pokazuje setlistę: ikona, „Rehearsal setlist”, liczba utworów i data, a niżej numerowane wiersze.

**Contract**: przyjmuje `setlist: Setlist`. Lista to `<ol>`. Wiersz: numer w `accent-foreground`, tytuł, wykonawca, link. Link z `SongPool.astro` przechodzi do wspólnego `SongLink.astro`, używanego przez pulę i setlistę. Nowe pliki trafiają na listę skryptu sprawdzającego tokeny. Od `lg` wiersz jest jedną linią, na telefonie numer stoi obok trzech linii. Nagłówek ma `id` i `tabindex="-1"`. Kolory wyłącznie z tokenów.

#### 2. Strona zespołu

**File**: `src/pages/bands/[id].astro`, `src/lib/refresh-band-page.ts`

**Intent**: Umieszcza setlistę nad pulą w głównej kolumnie i odświeża ją razem z rundą.

**Contract**: `#setlist` i `#song-pool` we wspólnym kontenerze lewej kolumny, setlista pierwsza. `#setlist` jest zawsze renderowany i ma `scroll-mt` jak inne kotwice. `"setlist"` trafia do `REGION_IDS`. Setlista jest czytana po rundzie, nie równolegle z nią, bo inaczej zamknięcie między zapytaniami dałoby stronę bez rundy i bez setlisty. Błąd odczytu setlisty daje 503, tak samo jak błąd odczytu puli.

#### 3. Dashboard

**File**: `src/pages/dashboard.astro`, `src/components/bands/BandCard.astro`

**Intent**: Pokazuje „Setlist ready” jako powiadomienie o wyniku.

**Contract**: znacznik w miejscu „Voting”, w kolorach `accent`. „Voting” ma pierwszeństwo. Błąd odczytu setlist usuwa tylko znacznik i trafia do logu. Setlisty są czytane po rundach. Strona dostaje `Cache-Control: no-store` i przeładowanie po powrocie przyciskiem Wstecz, żeby znacznik nie był stary.

#### 4. Podgląd stanów i testy

**File**: `src/pages/dev/dashboard-states.astro`, `test/setlist-http.test.ts`, `package.json`, `vitest.config.ts`, testy HTTP porównujące tekst paska rundy

**Intent**: Dodaje podgląd setlisty (1 utwór, 3 utwory, 10 z długimi tytułami) i obu znaczników oraz sprawdza strony przez HTTP.

**Contract**: test HTTP: owner i członek widzą te same utwory w tej samej kolejności, bez ocen; przed pierwszą zakończoną rundą sekcji nie ma; poprzednia setlista jest widoczna podczas następnej rundy; dashboard zmienia „Voting” na „Setlist ready”; obca osoba dostaje 404. Plik trafia do `test:http` i do `exclude`. Testy, które czytają tekst od `#voting-round` do `#song-pool`, kończą odczyt na `#setlist`.

### Success Criteria:

#### Automated Verification:

- Testy danych przechodzą: `npm test`
- Testy HTTP z nowym plikiem przechodzą: `npm run test:http`
- Lint, typy i build przechodzą: `npm run lint`, `npx astro check` i `npm run build`
- Widoki używają tokenów: `node scripts/check-dashboard-tokens.mjs`

#### Manual Verification:

- Strona zespołu i dashboard w 1440 i 375 px zgadzają się z makietą, bez poziomego przewijania
- Setlista z 10 utworami i długimi tytułami jest czytelna w obu szerokościach
- Bez setlisty między paskiem rundy a pulą nie ma dodatkowego odstępu

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 3: Moment zakończenia rundy

### Overview

Osoba, której działanie kończy rundę, od razu się o tym dowiaduje i trafia do setlisty.

### Changes Required:

#### 1. Ekran po ostatniej ocenie

**File**: `src/lib/rate-songs-state.ts`, `src/components/bands/RateSongs.tsx`

**Intent**: Zastępuje podsumowanie ekranem „The setlist is ready”, gdy ocena zakończyła rundę.

**Contract**: akcja `saved` niesie `setlistReady`. Wartość `true` otwiera ekran wyniku i czyści kolejkę, żeby późniejsza ocena nie dostała 409. Ekran według makiety: „The setlist is ready”, „Everyone has voted, so the voting round is over.” i przycisk „See the setlist” do `/bands/{id}#setlist`. Fokus przechodzi na nagłówek jak przy innych ekranach. Nowa ocena zastępuje w kolejce niewysłaną jeszcze ocenę tego samego utworu, a ocena kończąca komplet zostaje ostatnia wśród niewysłanych, więc poprawki sprzed wysłania trafiają do setlisty. Poprawka zrobiona już podczas wysyłania ostatniej oceny przepada. Podsumowanie nadal służy osobom, po których ktoś jeszcze głosuje, a nieosiągalny tekst „Everyone has voted.” znika. Odpowiedź 409 nadal prowadzi do „This voting round has already ended” z linkiem do strony zespołu, gdzie jest setlista.

#### 2. Pominięcie, które kończy rundę

**File**: `src/components/bands/RoundMembers.astro`, `src/components/bands/RoundMemberButton.tsx`, `src/lib/change-voting-round.ts`

**Intent**: Uprzedza, że pominięcie ostatniej brakującej osoby kończy rundę, i potwierdza wynik.

**Contract**:

- Przycisk dostaje informację, że dana osoba jest jedyną brakującą.
- Pytanie ownera w tym przypadku: „Skip {name}? Everyone else has voted, so the round ends and the setlist is ready.” W pozostałych: „Skip {name} in this round? They can come back until it ends. If everyone else has voted, the round ends now.”, bo strona mogła się zestarzeć.
- „I'm not voting” ostatniej brakującej osoby też pyta: „Everyone else has voted, so the round ends without your ratings. Continue?”. W pozostałych: „Stop voting in this round? You can come back until it ends. If everyone else has voted, the round ends now.”
- Po sukcesie, gdy odświeżony `#voting-round` nie ma trwającej rundy, komunikat brzmi „The setlist is ready”. Decyduje stan strony po odświeżeniu, a nie przewidywanie sprzed kliknięcia. Komunikat należy do `RoundMemberButton`, bo wspólna funkcja obsługuje też anulowanie rundy.
- Gdy pominięcie zakończyło rundę, fokus idzie na nagłówek setlisty dla obu ról i strona do niego przewija (`scroll-mt`). W pozostałych przypadkach fokus i przewijanie bez zmian.

#### 3. Podgląd stanów i testy

**File**: `src/pages/dev/dashboard-states.astro`, `test/rate-songs-state.test.ts`, `test/setlist-http.test.ts`

**Intent**: Zastępuje nieosiągalny podgląd „everyone voted” i sprawdza przejście do ekranu wyniku.

**Contract**: test stanu: `setlistReady` otwiera wynik i czyści kolejkę; `false` zachowuje dzisiejsze podsumowanie. Poprawka ostatniej oceny i poprawka innego utworu, zrobione przed wysłaniem, wychodzą przed zakończeniem rundy. Test HTTP: ostatnia ocena zwraca `setlistReady: true`, a ponowiona zwraca 409.

#### 4. Dokumentacja

**File**: `context/foundation/prd.md`, `context/foundation/test-plan.md`, `context/foundation/roadmap.md`

**Intent**: Zapisuje przyjęte reguły i nowe pokrycie testami.

**Contract**: PRD (US-01, FR-008): remis, natychmiastowe zamknięcie, wybrane utwory zostają w puli. Test-plan: „every member” zmienione na głosujących członków w ryzyku #4 i wskazówkach, reguła remisu w #6, opis nowych testów w §4 i §6. Roadmapa: niewiadoma S-07 oznaczona jako rozstrzygnięta 2026-12-27.

### Success Criteria:

#### Automated Verification:

- Testy danych i stanu ekranu przechodzą: `npm test`
- Testy HTTP przechodzą: `npm run test:http`
- Smoke przechodzi: `npm run smoke`
- Lint, typy i build przechodzą: `npm run lint`, `npx astro check` i `npm run build`
- Widoki używają tokenów: `node scripts/check-dashboard-tokens.mjs`

#### Manual Verification:

- Dwie osoby przechodzą cały cykl: runda, oceny, ekran wyniku, setlista na stronie i znacznik na dashboardzie
- Pominięcie ostatniej osoby przez ownera i „I'm not voting” ostatniej osoby pokazują właściwe pytanie, komunikat i setlistę bez przeładowania, także na 375 px po przewinięciu do ostatniej osoby
- Powrót przyciskiem Wstecz z ekranu wyniku pokazuje aktualną stronę zespołu
- Ekran wyniku w 1440 i 375 px zgadza się z makietą

---

## Testing Strategy

### Unit Tests:

- Przejścia stanu ekranu oceniania: wynik, zwykłe podsumowanie, oceny czekające w kolejce

### Integration Tests:

- Reguły zamknięcia, kolejności, długości i prywatności na lokalnym Supabase, bez mocków
- Strona zespołu, dashboard i endpoint oceny przez HTTP

### Manual Testing Steps:

1. Dwie osoby, 4 utwory w puli, N = 3. Owner uruchamia rundę i ocenia wszystko: widzi podsumowanie i „Waiting for 1 more person”.
2. Druga osoba ocenia ostatni utwór: widzi „The setlist is ready” i przechodzi do setlisty.
3. Owner odświeża dashboard: widzi „Setlist ready”.
4. Owner uruchamia następną rundę: poprzednia setlista zostaje. Ocenia wszystko i pomija drugą osobę: setlista zmienia się bez przeładowania.
5. Autor usuwa utwór z puli: setlista się nie zmienia.

Testy HTTP wymagają podglądu świeżego buildu. Port 4321 może zajmować serwer użytkownika; wtedy uruchom podgląd na innym porcie i ustaw `BASE_URL`.

## Performance Considerations

Zamknięcie liczy najwyżej 10 utworów razy liczba członków, więc nie wymaga dodatkowych indeksów.

## Migration Notes

- Migracja musi trafić na produkcję przed kodem. Stary kod działa z nową bazą: ignoruje wartość z `rate_song`. Nowy kod bez tabel dałby 503 na stronie zespołu.
- Między migracją a wdrożeniem kodu runda zniknie po komplecie głosów, ale setlista pojawi się dopiero z nowym kodem.
- Rundy z kompletem głosów migracja zamyka i usuwa ich oceny. Tego nie da się cofnąć.
- Wycofanie samego kodu jest bezpieczne; tabele mogą zostać.
- Stanu migracji na produkcji nie sprawdzano.

## References

- Research: `context/changes/rehearsal-setlist-from-votes/research.md`
- Makieta: `context/changes/rehearsal-setlist-from-votes/mockup/`
- Referencje układu: [Spotify](https://mobbin.com/screens/91b2ca38-63af-430f-be11-ea69a1663827), [SoundCloud](https://mobbin.com/screens/63fbb7e5-4901-4c75-b57e-61c798976177), [Premier League](https://mobbin.com/screens/282012c2-cc4a-43a4-af0f-06604b85eaf5)
- Wzór migracji: `supabase/migrations/20261230120000_skip_round_members.sql`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Zamknięcie rundy w bazie

#### Automated

- [x] 1.1 Migracje przechodzą od zera na lokalnej bazie: `npx supabase db reset` — bb13e06
- [x] 1.2 Testy danych przechodzą: `npm test` — bb13e06
- [x] 1.3 Testy HTTP przechodzą na świeżym buildzie: `npm run test:http` — bb13e06
- [x] 1.4 Lint i typy przechodzą: `npm run lint` i `npx astro check` — bb13e06

#### Manual

- [x] 1.5 Runda z kompletem głosów sprzed migracji zostaje zamknięta przez migrację i ma poprawną setlistę — bb13e06

### Phase 2: Setlista na stronie zespołu i dashboardzie

#### Automated

- [x] 2.1 Testy danych przechodzą: `npm test` — bf2aae8
- [x] 2.2 Testy HTTP z nowym plikiem przechodzą: `npm run test:http` — bf2aae8
- [x] 2.3 Lint, typy i build przechodzą: `npm run lint`, `npx astro check` i `npm run build` — bf2aae8
- [x] 2.4 Widoki używają tokenów: `node scripts/check-dashboard-tokens.mjs` — bf2aae8

#### Manual

- [x] 2.5 Strona zespołu i dashboard w 1440 i 375 px zgadzają się z makietą, bez poziomego przewijania — bf2aae8
- [x] 2.6 Setlista z 10 utworami i długimi tytułami jest czytelna w obu szerokościach — bf2aae8
- [x] 2.7 Bez setlisty między paskiem rundy a pulą nie ma dodatkowego odstępu — bf2aae8

### Phase 3: Moment zakończenia rundy

#### Automated

- [x] 3.1 Testy danych i stanu ekranu przechodzą: `npm test` — 01a93fc
- [x] 3.2 Testy HTTP przechodzą: `npm run test:http` — 01a93fc
- [x] 3.3 Smoke przechodzi: `npm run smoke` — 01a93fc
- [x] 3.4 Lint, typy i build przechodzą: `npm run lint`, `npx astro check` i `npm run build` — 01a93fc
- [x] 3.5 Widoki używają tokenów: `node scripts/check-dashboard-tokens.mjs` — 01a93fc

#### Manual

- [x] 3.6 Dwie osoby przechodzą cały cykl: runda, oceny, ekran wyniku, setlista na stronie i znacznik na dashboardzie — 01a93fc
- [x] 3.7 Pominięcie ostatniej osoby przez ownera i „I'm not voting” ostatniej osoby pokazują właściwe pytanie, komunikat i setlistę bez przeładowania, także na 375 px po przewinięciu do ostatniej osoby — 01a93fc
- [x] 3.8 Powrót przyciskiem Wstecz z ekranu wyniku pokazuje aktualną stronę zespołu — 01a93fc
- [x] 3.9 Ekran wyniku w 1440 i 375 px zgadza się z makietą — 01a93fc
