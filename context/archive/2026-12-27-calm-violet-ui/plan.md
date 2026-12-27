# Spokojniejszy fiolet — Implementation Plan

## Overview

Dashboard, strona zespołu i ekran oceniania dostają wygląd z zatwierdzonej makiety: najwyżej jedna fioletowa płaszczyzna i jeden główny przycisk na ekran, reszta neutralna. Wzorem jest strona logowania, którą użytkownik uznał za najbardziej przejrzystą.

## Current State Analysis

- Fiolet ma dziś wiele znaczeń: aktywna pozycja w menu, rola, znaczniki, linki, ikony w kółkach, numery setlisty, pasek rundy i kilka wypełnionych przycisków naraz. Audyt wskazał jako problem rozproszenie, a nie ilość koloru.
- Dashboard zna tylko listę zespołów z trwającą rundą (`src/pages/dashboard.astro:22`). Nie wie, czy użytkownik ma coś do oceny.
- Strona zespołu ma pasek rundy, kolumnę z setlistą i pulą oraz trzy karty z boku (`src/pages/bands/[id].astro`). Formularze zapisują się w tle, a `refreshBandPage` podmienia cztery regiony po `id` (`src/lib/refresh-band-page.ts:2`).
- Skala ocen to pięć jednakowych przycisków (`src/components/bands/RatingScale.tsx`).
- Fioletowa płaszczyzna (`accent`) i przycisk (`primary`) mają już tokeny. Brakuje tokenów skali i drugorzędnego tekstu na płaszczyźnie.

## Desired End State

- Dashboard wyróżnia jedną rundę, która czeka na oceny użytkownika. Gdy żadna nie czeka, pokazuje samą neutralną listę.
- Na stronie zespołu płaszczyzną jest trwająca runda, a bez niej setlista albo „No setlist yet” z następnym krokiem.
- Na ekranie oceniania płaszczyzną jest bieżący utwór, a przyciski 1–5 jaśnieją wraz z oceną.
- Zachowanie rund, ocen, uprawnień i zapisów się nie zmienia.

Sprawdzenie: testy z każdej fazy oraz porównanie ekranów z makietą na 1440 i 375 px.

### Key Discoveries:

- `getRoundProgress` zwraca osoby w rundzie i liczbę utworów, które zostały użytkownikowi (`src/lib/services/song-ratings.ts`). Dashboard może go użyć bez migracji.
- Region, którego brakuje na stronie, wymusza pełne przeładowanie (`src/lib/refresh-band-page.ts`, warunek po `regions.some`).
- Testy HTTP porównują całe teksty `#voting-round` i `#setlist`, a kilka dzieli stronę po nagłówkach `Invite link</h2>`, `Setlist size</h2>` i `Add a song</h2>` (`test/song-pool-http.test.ts:163`, `:256`; `test/setlist-size-http.test.ts:127`).
- `own-band-boundary.spec.ts:36` szuka nagłówka „Bands” bez dokładnego dopasowania, więc „Other bands” by go zepsuło.
- `muted-foreground` na płaszczyźnie jest czytelny, ale makieta używa jaśniejszego #c9bfd6 (kontrast 8,99).

## What We're NOT Doing

- Zmian w bazie, endpointach, regułach rundy, ocen i uprawnieniach.
- Skali od czerwonego do zielonego. Użytkownik wybrał odcienie fioletu.
- Zmian na stronach logowania, rejestracji, konta i zaproszenia.
- Najnowszej setlisty na dashboardzie, okna dialogowego dla „New band” i osobnej strony tworzenia zespołu.
- Automatycznego zapisu wielkości setlisty.
- Odświeżania dashboardu na żywo.
- Testów zrzutów ekranu w CI (test-plan §7) i wdrożenia na produkcję.

## Implementation Approach

Najpierw tokeny i nawigacja, bo widać je na każdym ekranie, potem ekrany od najprostszego danymi do najbardziej złożonego. Każda faza to osobny commit w jednym PR. Makieta jest wzorem układu: https://claude.ai/artifact/4JjRvfjJrwQS7KtLBJtXaw (plansze Main, Mobile, Band, BandMobile, Voting, VotingMobile, Rate, RateMobile). Plansze RateColors są odrzucone. Tam, gdzie makieta skraca dane, zostają pełne dane aplikacji, np. „You · Owner” i „N songs left for you”.

## Critical Implementation Details

- **State sequencing**: na dashboardzie setlisty nadal czyta się po rundach. Odwrotna kolejność zostawiłaby zespół bez stanu, gdy runda skończy się między zapytaniami.
- **Timing & lifecycle**: formularz utworu stoi między nagłówkiem puli a listą, ale musi pozostać poza podmienianymi regionami. Inaczej zapis odmontuje wyspę w trakcie obsługi własnej odpowiedzi. Nagłówek ze startem rundy potrzebuje więc osobnego regionu, bo gotowość do startu zależy od liczby utworów.
- **User experience spec**: wybrana ocena ma białą ramkę, a fokus klawiatury musi się od niej odróżniać także na wybranym przycisku.

## Phase 1: Dashboard

### Overview

Neutralna nawigacja i lista zespołów, jedna wyróżniona runda oraz rozwijany formularz nowego zespołu.

### Changes Required:

#### 1. Tokeny i reguły koloru

**File**: `src/styles/global.css`, `AGENTS.md`

**Intent**: Wyciszyć nawigację i dodać kolor drugorzędnego tekstu na fioletowej płaszczyźnie. Zapisać zasadę, żeby następne widoki jej nie złamały.

**Contract**: W `.dark`: `--sidebar` równe `--background`, `--sidebar-accent` równe `--muted`, `--sidebar-accent-foreground` równe `--foreground`. Nowy token `--accent-muted-foreground: oklch(0.8199 0.0336 305.26)` w `:root`, `.dark` i `@theme inline`. Sekcja UI w `AGENTS.md`: jedna płaszczyzna `bg-accent` i jeden przycisk `primary` na ekran; aktywna pozycja menu, role, stany i linki w listach są neutralne; `accent-foreground` zostaje dla linków w tekście i fokusu.

#### 2. Dane dashboardu

**File**: `src/lib/services/voting-rounds.ts`, `src/lib/dashboard-bands.ts` (nowy), `src/types.ts`

**Intent**: Ustalić, który zespół wyróżnić i co napisać przy pozostałych. Reguła jest czystą funkcją, żeby dało się ją sprawdzić bez przeglądarki.

**Contract**: Zamiast `listBandIdsInVoting` powstaje `listRoundsInVoting`, które zwraca `id`, `bandId`, `songCount` i `startedAt`, od najstarszej rundy, a przy równym czasie według `id`. Dashboard pobiera `getRoundProgress` dla każdej z nich równolegle.

- Wyróżniony jest zespół z najstarszą rundą, w której użytkownik ma status `waiting` i co najmniej jeden utwór do oceny. Pozostałe zespoły zachowują dzisiejszą kolejność.
- Tekst wyróżnienia: „{zespół} is waiting for your ratings.” i „N songs to rate.”. Gdy ktoś zagłosował: „Kuba has already voted.” dla jednej osoby, „1 person has already voted.” bez imienia, „N people have already voted.” dla kilku.
- Stan w wierszu: „Waiting for your ratings”, „Voting, waiting for Kuba”, „Voting, waiting for N people”, „Setlist ready” albo „No voting round”. Gdy postępu nie da się odczytać: „Voting”, bez wyróżnienia.
- Gdy nie da się odczytać rund, wiersze nie pokazują stanu.

#### 3. Widok dashboardu

**File**: `src/pages/dashboard.astro`, `src/components/bands/BandRow.astro` i `src/components/bands/WaitingRound.astro` (nowe), `src/components/bands/BandCard.astro` (usunięty)

**Intent**: Zastąpić siatkę kart i stały formularz układem z plansz Main i Mobile.

**Contract**: Płaszczyzna z „Rate songs” prowadzi do `/bands/{id}/rate`. Pod nią `h2` „Other bands” i lista; bez wyróżnienia nagłówek znika, a lista zawiera wszystkie zespoły. Wiersz jest jednym linkiem o wysokości co najmniej 44 px z nazwą, stanem i rolą. Stany: brak zespołów i błąd listy zostają neutralne. `Cache-Control` i `pageshow` bez zmian.

#### 4. „New band”

**File**: `src/pages/dashboard.astro`, `src/components/bands/CreateBandForm.tsx`, `src/components/forms/SubmitButton.tsx`

**Intent**: Schować formularz pod przyciskiem, żeby nie konkurował z rundą.

**Contract**: Natywne `<details>` z `summary` „New band”, otwarte od razu bez zespołów i po błędzie `?error=`. `SubmitButton` dostaje opcjonalny `variant`, domyślnie bez zmian. „Create a band” jest główny tylko wtedy, gdy nie ma wyróżnionej rundy.

#### 5. Testy i galeria stanów

**File**: `test/dashboard-bands.test.ts` (nowy), `test/voting-round.test.ts`, `test/voting-round-http.test.ts`, `test/setlist-http.test.ts`, `tests/e2e/own-band-boundary.spec.ts`, `src/pages/dev/dashboard-states.astro`

**Intent**: Sprawdzić wybór zespołu i dostosować testy, które szukały znacznika „Voting”.

**Contract**: Test czystej funkcji obejmuje dwie czekające rundy, osobę pominiętą, osobę po głosowaniu, brak postępu, osobę bez imienia i liczbę mnogą. Testy HTTP sprawdzają stan dashboardu przed rundą, w trakcie, po własnych ocenach i po setliście. E2E szuka nagłówka „Bands” dokładnie. Galeria pokazuje wiersze i wyróżnienie z długą nazwą.

### Success Criteria:

#### Automated Verification:

- Testy danych przechodzą: `npm test`
- Testy HTTP przechodzą na świeżym podglądzie: `npm run test:http`
- Test granicy zespołu w przeglądarce przechodzi: `npx playwright test tests/e2e/own-band-boundary.spec.ts`
- Lint i build z kontrolą typów przechodzą: `npm run lint` i `npm run build`

#### Manual Verification:

- Dashboard z czekającą rundą, bez niej i bez zespołów zgadza się z makietą i decyzjami na 1440 i 375 px
- „New band” otwiera się myszą i klawiaturą, a błąd nazwy jest widoczny po powrocie na stronę

**Implementation Note**: Po testach automatycznych pokaż zrzuty i poczekaj na zgodę użytkownika przed następną fazą.

---

## Phase 2: Strona zespołu

### Overview

Jedna kolumna: płaszczyzna, pula utworów i ustawienia. Zastępuje pasek rundy i trzy karty z boku.

### Changes Required:

#### 1. Układ i regiony odświeżania

**File**: `src/pages/bands/[id].astro`, `src/lib/refresh-band-page.ts`

**Intent**: Ułożyć stronę według plansz Band i Voting bez utraty zapisu w tle.

**Contract**: Kolejność: nagłówek z rolą i datą jako zwykły tekst, `#voting-round`, `#setlist`, `#pool-header`, `#song-form`, `#song-pool`, „Band settings”. `#pool-header` dochodzi do `REGION_IDS`. `#song-form` pozostaje poza regionami. `data-running`, `data-size`, `data-locked` i kotwice adresów zostają.

#### 2. Runda

**File**: `src/components/bands/VotingRoundStrip.astro`, `RoundMembers.astro`, `RoundMemberButton.tsx`, `CancelRoundButton.tsx`

**Intent**: Zrobić z trwającej rundy jedyną płaszczyznę strony.

**Contract**: Bez rundy komponent pokazuje tylko ewentualny błąd. Teksty, linki i kolejność w trwającej rundzie zostają, więc testy całego tekstu paska się nie zmieniają. „I'm not voting” i „Skip” to przyciski bez obrysu, co najmniej 44 px. „See your ratings” ma obrys, a „Vote in this round” jest głównym przyciskiem.

#### 3. Setlista i następny krok

**File**: `src/components/bands/SetlistCard.astro`, `src/components/bands/NextStep.astro` (nowy)

**Intent**: Pokazać setlistę na płaszczyźnie, gdy nie trwa runda, a podczas rundy jako zwykłą listę. Nowemu zespołowi powiedzieć, co dalej.

**Contract**: `SetlistCard` dostaje `highlighted`. `NextStep` pojawia się w `#setlist` tylko bez setlisty i bez rundy, z nagłówkiem „No setlist yet” o `id` równym `SETLIST_TITLE_ID`, żeby fokus po anulowaniu rundy miał cel.

- Owner, mniej niż 2 utwory: link „Add a song” do `#song-form`.
- Owner, mniej niż 2 osoby: link „Invite your band” do `#invite-link-row`.
- Owner bez gotowości widzi raz `VOTING_ROUND_NOT_READY_ERROR` i wyłączony „Start voting round”. Gotowy owner widzi zdanie o losowaniu i aktywny przycisk.
- Member widzi, że setlista powstanie po głosowaniu, które zaczyna owner, i że może dodawać utwory.

#### 4. Pula i dodawanie utworu

**File**: `src/components/bands/SongPool.astro`, `src/components/bands/PoolHeader.astro` (nowy), `AddSongForm.tsx`, `AddSongCard.astro` (usunięty), `RemoveSongButton.tsx`, `SongLink.astro`

**Intent**: Połączyć formularz z listą i przenieść start rundy do nagłówka puli.

**Contract**: „Start voting round” stoi w `#pool-header` u ownera, gdy jest setlista i nie trwa runda. Bez setlisty stoi tylko w `NextStep`, więc na stronie jest zawsze najwyżej jeden. Podczas rundy nagłówek mówi „New songs wait for the next round”. Formularz ma od `lg` trzy pola i „Add song” z obrysem w jednym rzędzie. Na telefonie rozwija go „Add a song” z `aria-expanded`, który przenosi fokus do pola tytułu; po błędzie `songError`, po wejściu z `#song-form` i bez JavaScriptu formularz jest otwarty. Usuwanie to ikona 44 px z dotychczasową nazwą dla czytnika; blokada w rundzie zachowuje przygaszenie i dymek. Linki są neutralne, a na telefonie widać samą ikonę.

#### 5. Ustawienia zespołu

**File**: `src/components/bands/SetlistSizeCard.astro`, `SetlistSizeForm.tsx`, `InviteLink.tsx`

**Intent**: Zamienić karty na wiersze sekcji „Band settings”.

**Contract**: „Setlist size” i „Invite link” to `h3` pod `h2` „Band settings”. „Save” z obrysem pojawia się dopiero, gdy wartość różni się od zapisanej; po zapisie fokus wraca na ostatnio użyty − albo +. Zapasowe pole bez JavaScriptu zostaje. Podczas rundy owner widzi liczbę i „You can change this when the voting round ends”. Member widzi zdanie o regule bez wiersza zaproszenia. „Copy” i „New link” mają obrys, a pytanie przed nowym linkiem zostaje.

#### 6. Testy, galeria i dokumentacja

**File**: `test/setlist-http.test.ts`, `test/song-ratings-http.test.ts`, `test/voting-round-http.test.ts`, `test/song-pool-http.test.ts`, `test/setlist-size-http.test.ts`, `test/band-invite-http.test.ts`, `src/pages/dev/dashboard-states.astro`

**Intent**: Zmienić tylko te oczekiwania, które wynikają z nowego układu, i zachować ich znaczenie.

**Contract**: Podziały strony używają nowych nagłówków i kolejności, a błędy nadal muszą trafiać do właściwej sekcji. Tekst `#setlist` bez setlisty zależy od roli, a podczas pierwszej rundy pozostaje pusty. Zakaz przycisku zmiany linku u membera szuka „New link”. Nowe sprawdzenia: owner ma dokładnie jeden „Start voting round” z setlistą i bez niej, a podczas rundy żadnego.

### Success Criteria:

#### Automated Verification:

- Testy danych przechodzą: `npm test`
- Testy HTTP przechodzą na świeżym podglądzie: `npm run test:http`
- Lint i build z kontrolą typów przechodzą: `npm run lint` i `npm run build`

#### Manual Verification:

- Strona ownera i membera bez setlisty, z setlistą i podczas rundy zgadza się z makietą na 1440 i 375 px
- Dodanie utworu, zmiana wielkości, start, pominięcie i anulowanie działają bez przeładowania, a strona nie skacze i fokus nie ginie
- Długie tytuły, setlista z 10 utworami i pusta pula nie rozpychają strony na 375 px

**Implementation Note**: Po testach automatycznych pokaż zrzuty i poczekaj na zgodę użytkownika przed następną fazą.

---

## Phase 3: Ocenianie

### Overview

Bieżący utwór na płaszczyźnie, skala w odcieniach fioletu i neutralna reszta.

### Changes Required:

#### 1. Skala 1–5

**File**: `src/styles/global.css`, `src/components/bands/RatingScale.tsx`

**Intent**: Pokazać stopień oceny jasnością fioletu.

**Contract**: Tokeny `--rating-1` do `--rating-5` w `:root`, `.dark` i `@theme inline`, z tekstem `primary-foreground`:

```css
--rating-1: oklch(0.3166 0.0919 297.43);
--rating-2: oklch(0.3791 0.114 297.39);
--rating-3: oklch(0.4402 0.1351 297.99);
--rating-4: oklch(0.5178 0.1628 301.38);
--rating-5: oklch(0.572 0.1649 301.81);
```

Piąty odcień jest minimalnie ciemniejszy niż w makiecie, żeby cyfra miała kontrast co najmniej 4,5. Wybór pokazuje ramka `foreground` z odstępem i `aria-checked`. Role, klawiatura i podpisy końców skali zostają.

#### 2. Ekran utworu

**File**: `src/components/bands/RateSongs.tsx`, `src/pages/bands/[id]/rate.astro`

**Intent**: Odwzorować plansze Rate i RateMobile.

**Contract**: Karta utworu to płaszczyzna `accent`. Link powrotu i pasek postępu są neutralne: bieżący odcinek `foreground`, ocenione jaśniejsze od nieocenionych. „Next song” jest wypełniony po ocenieniu bieżącego utworu, a wcześniej ma obrys i nadal działa. Na telefonie pod kartą jest „Swipe to move between songs”, tylko gdy utworów jest więcej niż jeden. „Your ratings” traci ramkę i fioletowe odznaki. Przesuwanie, kolejka zapisów, błędy i fokus bez zmian.

#### 3. Ekrany po głosowaniu

**File**: `src/components/bands/RateSongs.tsx`, `SetlistReady.tsx`, `NotVotingInRound.astro`, `NoVotingRound.tsx`

**Intent**: Usunąć ozdobne fioletowe kółka i zostawić najwyżej jeden główny przycisk.

**Contract**: „All songs rated” ma neutralną listę i powrót z obrysem. „See the setlist” i „Vote in this round” pozostają głównymi przyciskami. Teksty bez zmian.

#### 4. Galeria i dokumentacja testów

**File**: `src/pages/dev/dashboard-states.astro`, `context/foundation/test-plan.md`

**Intent**: Pokazać stany oceniania i zapisać, co sprawdzają nowe testy.

**Contract**: Galeria ma utwór nieoceniony, oceniony i z długim tytułem. W test-planie zmieniają się tylko fakty w §4, §6 i §8, bez ponownej oceny ryzyk.

### Success Criteria:

#### Automated Verification:

- Testy danych przechodzą: `npm test`
- Testy HTTP przechodzą na świeżym podglądzie: `npm run test:http`
- Lint i build z kontrolą typów przechodzą: `npm run lint` i `npm run build`
- Cyfry skali i tekst na płaszczyźnie mają w przeglądarce kontrast co najmniej 4,5

#### Manual Verification:

- Ekran oceniania i ekrany po głosowaniu zgadzają się z makietą na 1440 i 375 px
- Ocenianie działa myszą, klawiaturą i przesunięciem palcem, a fokus widać także na wybranej ocenie
- Pełny cykl dwóch osób, od pustego zespołu do setlisty, ma na każdym ekranie najwyżej jedną płaszczyznę i jeden główny przycisk

---

## Testing Strategy

### Unit Tests:

- Wybór wyróżnionego zespołu i teksty stanów (`test/dashboard-bands.test.ts`), z oczekiwanymi zdaniami wpisanymi ręcznie.

### Integration Tests:

- Istniejące testy HTTP chronią teksty, uprawnienia i miejsca błędów. Zmiana oczekiwania musi wynikać z tego planu.
- Podgląd do testów trzeba uruchomić po buildzie na wolnym porcie i podać w `BASE_URL`. Podgląd uruchomiony przed buildem zwraca strony bez stylów.

### Browser Tests:

- Test granicy zespołu wymaga konta testowego z `.env` w lokalnej bazie. Podczas audytu logowanie na nie kończyło się błędem „Invalid login credentials”, więc przed fazą 1 trzeba je odtworzyć.

### Manual Testing Steps:

1. Nowy zespół: następny krok, dodanie utworów, zaproszenie drugiej osoby.
2. Start rundy, ocenienie części utworów, powrót na dashboard i „Rate songs”.
3. Dwie rundy naraz: wyróżniona jest ta, która zaczęła się wcześniej.
4. Ostatnia ocena, przejście do setlisty i drugi start rundy.
5. Te same ekrany na 375 px, z klawiaturą i z wyłączonym JavaScriptem przy „New band” i „Add a song”.

## Performance Considerations

Dashboard wykonuje dwa dodatkowe zapytania na każdą trwającą rundę, równolegle. Przy kilku zespołach na osobę nie potrzeba osobnej funkcji w bazie.

## Migration Notes

Brak zmian w danych. Wycofanie to cofnięcie PR.

## References

- Makieta: https://claude.ai/artifact/4JjRvfjJrwQS7KtLBJtXaw
- Zmiana: `context/changes/calm-violet-ui/change.md`
- Poprzedni układ setlisty: `context/archive/` (`rehearsal-setlist-from-votes`)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Dashboard

#### Automated

- [x] 1.1 Testy danych przechodzą: `npm test` — d8719f5
- [x] 1.2 Testy HTTP przechodzą na świeżym podglądzie: `npm run test:http` — d8719f5
- [x] 1.3 Test granicy zespołu w przeglądarce przechodzi: `npx playwright test tests/e2e/own-band-boundary.spec.ts` — d8719f5
- [x] 1.4 Lint i build z kontrolą typów przechodzą: `npm run lint` i `npm run build` — d8719f5

#### Manual

- [x] 1.5 Dashboard z czekającą rundą, bez niej i bez zespołów zgadza się z makietą i decyzjami na 1440 i 375 px — d8719f5
- [x] 1.6 „New band” otwiera się myszą i klawiaturą, a błąd nazwy jest widoczny po powrocie na stronę — d8719f5

### Phase 2: Strona zespołu

#### Automated

- [x] 2.1 Testy danych przechodzą: `npm test` — f703871
- [x] 2.2 Testy HTTP przechodzą na świeżym podglądzie: `npm run test:http` — f703871
- [x] 2.3 Lint i build z kontrolą typów przechodzą: `npm run lint` i `npm run build` — f703871

#### Manual

- [x] 2.4 Strona ownera i membera bez setlisty, z setlistą i podczas rundy zgadza się z makietą na 1440 i 375 px — f703871
- [x] 2.5 Dodanie utworu, zmiana wielkości, start, pominięcie i anulowanie działają bez przeładowania, a strona nie skacze i fokus nie ginie — f703871
- [x] 2.6 Długie tytuły, setlista z 10 utworami i pusta pula nie rozpychają strony na 375 px — f703871

### Phase 3: Ocenianie

#### Automated

- [x] 3.1 Testy danych przechodzą: `npm test` — f43d8d3
- [x] 3.2 Testy HTTP przechodzą na świeżym podglądzie: `npm run test:http` — f43d8d3
- [x] 3.3 Lint i build z kontrolą typów przechodzą: `npm run lint` i `npm run build` — f43d8d3
- [x] 3.4 Cyfry skali i tekst na płaszczyźnie mają w przeglądarce kontrast co najmniej 4,5 — f43d8d3

#### Manual

- [x] 3.5 Ekran oceniania i ekrany po głosowaniu zgadzają się z makietą na 1440 i 375 px — f43d8d3
- [x] 3.6 Ocenianie działa myszą, klawiaturą i przesunięciem palcem, a fokus widać także na wybranej ocenie — f43d8d3
- [x] 3.7 Pełny cykl dwóch osób, od pustego zespołu do setlisty, ma na każdym ekranie najwyżej jedną płaszczyznę i jeden główny przycisk — f43d8d3
