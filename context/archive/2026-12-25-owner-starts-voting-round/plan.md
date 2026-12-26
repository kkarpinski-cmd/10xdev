# Start rundy głosowania — Implementation Plan

## Overview

Owner uruchamia rundę: baza losuje do 10 utworów z puli, a członkowie widzą w aplikacji, że runda trwa. Owner może ją anulować. Zmiana realizuje S-05, FR-005 i FR-006.

## Current State Analysis

- Zespoły, zaproszenia, pula i liczba utworów na setliście działają. Rund nie ma.
- Zapis tylko dla ownera ma gotowy wzorzec: `set_setlist_size` (`supabase/migrations/20261226120000_add_setlist_size.sql`).
- `band_members_select_own` pokazuje każdemu tylko jego własne członkostwo, więc strona nie zna liczby osób w zespole.
- `listSongs` dostaje przez API najwyżej 1000 wierszy, więc losowanie musi działać w SQL.
- Utwór usuwa się tylko przez `remove_song_from_pool`; bezpośredni `delete` blokuje RLS.
- Formularze strony zespołu zapisują w tle przez `postInPlace` i potwierdzają toastem; dodanie utworu podmienia tylko `#song-pool` (`src/lib/refresh-song-pool.ts`).

## Desired End State

Owner zespołu z co najmniej 2 osobami i 2 utworami klika „Start voting round”. Baza zapisuje rundę z 10 losowymi utworami albo z całą mniejszą pulą. Każdy członek widzi na stronie zespołu pasek „Voting round is on” z liczbą utworów, a na dashboardzie znacznik „Voting”. Do końca rundy nie można zmienić „Setlist size” ani usunąć wylosowanego utworu. Owner może rundę anulować, a wtedy utwory zostają w puli i można zacząć nową.

### Key Discoveries:

- Pasek musi się odświeżyć także po dodaniu utworu w tle, bo drugi utwór odblokowuje start.
- Lista wylosowanych utworów jest ukryta do głosowania (decyzja użytkownika), więc interfejs nie może jej zdradzić wyglądem przycisków „Remove”. Zmiana po fazie 2 (prośba użytkownika): autor widzi to przy własnych utworach, zob. „Uzupełnienie”.
- Klucz service role służy tylko do sprzątania po testach, więc testy sprawdzają losowanie przez zachowanie: autor usuwa niewylosowane utwory, a wylosowanych nie może.

## What We're NOT Doing

- Ocenianie, ekran głosowania i odsłuch w nim (S-06).
- Pomijanie osób, które nie głosują, lista członków i imiona (S-08).
- Setlista, zakończenie rundy po głosach i powiadomienie o wyniku (S-07).
- Lista wylosowanych utworów w interfejsie i w odczycie przez API, poza własnymi utworami autora (zob. „Uzupełnienie”). Otworzy ją S-06.
- Historia rund: anulowana runda znika.
- Centrum powiadomień, odświeżanie na żywo, e-mail i push.
- Nowe testy E2E.

## Implementation Approach

Runda i jej utwory to dwie nowe tabele. Wszystkie zasady rozstrzyga baza w funkcjach `security definer`, a interfejs powtarza warunek startu tylko dla wygody. „Powiadomieniem” jest stan rundy, pokazywany przy każdym wejściu na stronę; osobnych wpisów o powiadomieniach nie ma.

## Critical Implementation Details

- **Wyścigi**: start, anulowanie, `set_setlist_size` i `remove_song_from_pool` najpierw blokują wiersz zespołu (`for no key update`). Bez tego utwór mógłby zniknąć w trakcie losowania. Słabsza blokada niż `for update` nie wstrzymuje dodawania utworów.
- **Usuwanie zespołu**: `voting_round_songs.song_id` ma `on delete cascade`. Bez tego usunięcie zespołu mogłoby się nie udać, bo utwory znikają przed rundą. Przed usunięciem wylosowanego utworu chroni funkcja, a nie klucz obcy.
- **Podmiana części strony**: skrypty wstawione z odpowiedzi serwera same się nie uruchamiają, więc trzeba je odtworzyć w każdej podmienionej części. Wysokość formularza mierzy się raz przed i raz po wszystkich podmianach.
- **Kolejność wdrożenia**: strona zespołu czyta nową tabelę i bez migracji zwróci 503. Migracja na hostowanym Supabase musi wejść przed aplikacją, za osobną zgodą użytkownika.

## Phase 1: Baza, serwis i testy danych

### Overview

Zasady rundy działają i są sprawdzone testami, zanim powstanie interfejs.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261227120000_create_voting_rounds.sql`

**Intent**: Zapisać rundę z wylosowanymi utworami i pilnować jej zasad.

**Contract**:

- `voting_rounds`: `id`, `band_id` (`on delete cascade`, `unique`, czyli najwyżej jedna runda na zespół), `song_count integer` (2–10), `started_at`. Odczyt ma członek zespołu, bezpośrednie zapisy są zablokowane.
- `voting_round_songs`: `round_id` i `song_id` (oba `on delete cascade`), klucz główny z obu. Odczyt ma tylko autor wylosowanego utworu (druga migracja), zapisy zablokowane.
- `start_voting_round(target_band_id uuid) returns uuid`. Kolejność odmów: `Not authenticated`; `Only the owner can start a voting round` (to samo zdanie dla członka, obcego i nieistniejącego zespołu); `A voting round is already on`; `To start, the pool needs at least 2 songs and the band at least 2 people`. Losuje przez `order by random() limit 10`, a `song_count` to liczba faktycznie zapisanych utworów.
- `cancel_voting_round(target_band_id uuid, target_round_id uuid) returns void`. Odmowy: `Not authenticated`; `Only the owner can cancel the voting round`; `This voting round has already ended`. Identyfikator rundy chroni nową rundę przed anulowaniem ze starej karty przeglądarki. Anulowanie usuwa rundę.
- `count_band_members(target_band_id uuid) returns integer`: liczba dla członka zespołu, `null` dla pozostałych.
- `set_setlist_size`: po dotychczasowych odmowach dochodzi `Setlist size cannot change during a voting round`.
- `remove_song_from_pool`: autor wylosowanego utworu dostaje `This song is in the voting round. You can remove it when the round ends`. Każdy inny dostaje dotychczasowe zdanie, więc nie dowie się, co wylosowano.
- `execute` na nowych funkcjach ma tylko `authenticated`. Obie istniejące funkcje zmienia `create or replace`, które zachowuje ich uprawnienia.

#### 2. Serwis i typy

**File**: `src/lib/services/voting-rounds.ts`, `src/lib/services/bands.ts`, `src/lib/services/songs.ts`, `src/lib/services/invites.ts`, `src/lib/uuid.ts`, `src/types.ts`

**Intent**: Udostępnić rundę reszcie aplikacji.

**Contract**: Typ `Database` obejmuje nową tabelę rund i funkcje. Typ `VotingRound` ma `id`, `songCount` i `startedAt`. Nowe funkcje: `getVotingRound(supabase, bandId): Promise<VotingRound | null>`, `listBandIdsInVoting(supabase): Promise<Set<string>>`, `countBandMembers(supabase, bandId): Promise<number | null>` (`null` dla osoby spoza zespołu), `startVotingRound(supabase, bandId): Promise<string>`, `cancelVotingRound(supabase, bandId, roundId): Promise<void>`. Eksportowane są progi (2 i 2) oraz komunikaty wszystkich nowych odmów; dwa z nich leżą przy `setSetlistSize` i `removeSong`. `listMyBands` bez zmian. `isUuid(value)` w `src/lib/uuid.ts` zastępuje trzy kopie tego samego wzorca (`songs.ts`, `invites.ts`, `src/pages/bands/[id].astro`).

#### 3. Testy danych

**File**: `test/voting-round.test.ts`

**Intent**: Udowodnić zasady na lokalnym Supabase, według wzorca `test/setlist-size.test.ts`.

**Contract**: Przypadki:

- z puli 12 utworów wchodzi 10: autor usuwa dokładnie 2, a 10 odmów mówi o rundzie;
- z puli 2 i 10 utworów wchodzą wszystkie;
- 1 osoba albo 1 utwór nie wystarcza i runda nie powstaje;
- członek, obcy i nieistniejący zespół dostają to samo zdanie przy starcie; członek i obcy nie anulują rundy;
- drugi start jest odrzucony, a z dwóch równoczesnych udaje się dokładnie jeden;
- członek widzi rundę, także gdy dołączy po starcie; obcy jej nie widzi, a `countBandMembers` nic mu nie zdradza;
- wylosowany utwór odczyta z `voting_round_songs` tylko jego autor, a system nie zostawia śladu losowania w kolumnach `songs`; bezpośrednie zapisy do obu tabel niczego nie zmieniają;
- utwór dodany w trakcie nie wchodzi do rundy: `songCount` się nie zmienia, a autor może go usunąć;
- członek, który nie jest autorem wylosowanego utworu, dostaje przy usuwaniu dotychczasowe zdanie;
- „Setlist size” nie zmienia się w trakcie rundy, a po anulowaniu znów można je zmienić;
- po anulowaniu pula jest cała, wylosowany utwór można usunąć i można zacząć nową rundę; stary identyfikator rundy nie anuluje nowej;
- runda jednego zespołu nie blokuje drugiego zespołu tego samego ownera;
- klient bez sesji dostaje odmowę.

Oczekiwane wartości i komunikaty są wpisane w teście, a nie importowane z serwisu.

### Success Criteria:

#### Automated Verification:

- Migracja wchodzi na lokalną bazę z istniejącymi danymi: `npx supabase migration up`
- Testy danych przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typy przechodzą: `npx astro check`

#### Manual Verification:

- Losowanie nie faworyzuje utworów: w 200 losowaniach z puli 20 utworów, wycofanych na końcu z lokalnej bazy, każdy utwór pojawia się i żaden nie wchodzi zawsze

**Implementation Note**: Po tej fazie zatrzymaj się i poczekaj na potwierdzenie użytkownika.

---

## Phase 2: Interfejs i testy HTTP

### Overview

Owner uruchamia i anuluje rundę, a członkowie ją widzą. Układ zaakceptowany 2026-12-25: `mockup/voting-round.png`.

### Changes Required:

#### 1. Endpointy

**File**: `src/pages/api/bands/[id]/voting-round.ts`, `src/pages/api/bands/[id]/voting-round/cancel.ts`, `src/pages/api/bands/[id]/setlist-size.ts`, `src/pages/api/bands/[id]/songs/remove.ts`

**Intent**: Przyjąć start i anulowanie oraz pokazać nowe odmowy, według wzorca `setlist-size.ts`.

**Contract**: `POST` startu nie ma pól, a anulowanie ma `roundId`; wartość, która nie jest UUID, daje `This voting round has already ended` bez wywołania bazy. Sukces: `/bands/{id}`. Odmowa: `/bands/{id}?roundError=…`. Brak sesji: `/auth/signin`. Nieznany błąd jest logowany, a użytkownik widzi `Could not start the voting round` albo `Could not cancel the voting round`. Endpointy „Setlist size” i usuwania dopisują nowe zdania do pokazywanych komunikatów.

#### 2. Pasek rundy

**File**: `src/components/bands/VotingRoundStrip.astro`, `src/components/bands/StartRoundButton.tsx`, `src/components/bands/CancelRoundButton.tsx`

**Intent**: Pokazać stan rundy i akcję ownera nad pulą.

**Contract**: Pasek ma trzy stany z mockupu:

- przed startem, tylko owner: „Voting round”, „Draw up to 10 random songs from the pool for the band to rate”, przycisk „Start voting round”;
- za mało osób lub utworów, tylko owner: „To start, the pool needs at least 2 songs and the band at least 2 people”, przycisk nieaktywny;
- runda trwa: „Voting round is on”, „{n} songs drawn from the pool · Started {data}”; owner ma też „Cancel round”.

Członek przed startem nie widzi paska; po odmowie widzi sam komunikat błędu. Błąd pokazuje `ServerError` w pasku, chyba że to samo zdanie jest już jego opisem.

Start i anulowanie idą w tle przez `postInPlace` z parametrem `roundError`, a przycisk jest nieaktywny do końca zapisu. Po sukcesie strona podmienia pasek, pulę i kartę „Setlist size” bez zmiany wysokości, fokus przechodzi na nagłówek paska, a toast mówi „Voting round started: top {n} songs make the setlist” (dla 1: „the top song makes the setlist”) albo „Voting round cancelled”. Liczba w toaście to N zapisane w bazie. Bez JavaScriptu start działa jako zwykły formularz.

„Cancel round” pyta `window.confirm`: „Cancel this voting round? The songs stay in the pool, and you can start a new round.”. Od `lg` przycisk stoi po prawej i ma szerokość treści, na telefonie zajmuje całą szerokość. Szerokość ogranicza kontener w pasku, a `SubmitButton` się nie zmienia. Wyspy w pasku używają `client:load`.

#### 3. Strona zespołu

**File**: `src/pages/bands/[id].astro`, `src/lib/refresh-song-pool.ts` (nowa nazwa: `src/lib/refresh-band-page.ts`), `src/components/bands/AddSongForm.tsx`, `src/components/bands/SetlistSizeCard.astro`

**Intent**: Podłączyć pasek i zablokować kartę na czas rundy.

**Contract**: Strona czyta rundę, a dla ownera także liczbę osób. Kontener paska ma stałe `id="voting-round"` i istnieje także, gdy jest pusty. Po każdym zapisie, który odświeża stronę (dodanie utworu, start, anulowanie), podmieniają się pula i pasek, a użyty formularz lub pasek zostaje na tej samej wysokości ekranu. Karta „Setlist size” podmienia się tylko wtedy, gdy zmieniła się jej blokada, więc niezapisana liczba nie ginie po dodaniu utworu. W trakcie rundy karta ownera pokazuje zdanie z liczbą i „You can change this when the voting round ends” zamiast formularza, także w wersji bez JavaScriptu, oraz błąd serwera, jeśli jest. Przyciski „Remove” zmieniają się tylko autorowi wylosowanego utworu (zob. „Uzupełnienie”).

#### 4. Dashboard

**File**: `src/pages/dashboard.astro`, `src/components/bands/BandCard.astro`

**Intent**: Pokazać trwającą rundę od razu po zalogowaniu.

**Contract**: `BandCard` dostaje `voting?: boolean` i pokazuje znacznik „Voting” z ikoną w prawym górnym rogu. Błąd odczytu rund jest logowany i nie ukrywa listy zespołów.

#### 5. Testy HTTP

**File**: `test/voting-round-http.test.ts`, `package.json`, `vitest.config.ts`

**Intent**: Sprawdzić przekierowania, komunikaty i różnice między rolami.

**Contract**: Owner startuje, a on i członek widzą pasek z liczbą utworów i znacznik na dashboardzie; tylko owner ma „Cancel round”. Przed startem członek nie widzi paska. Za mało osób lub utworów daje nieaktywny przycisk, a bezpośredni `POST` odmowę. `POST` startu i anulowania od członka jest odrzucony. W trakcie rundy karta „Setlist size” nie ma formularza, a `POST` rozmiaru i usunięcia wylosowanego utworu wraca z wyjaśnieniem. Strona zdradza wylosowany utwór tylko jego autorowi. Po anulowaniu pasek i znacznik znikają u członka. Brak sesji prowadzi do logowania. Zły identyfikator zespołu lub rundy nie ujawnia komunikatu bazy. Plik jest dopisany do `test:http` i `exclude`.

#### 5a. Uzupełnienie po obejrzeniu przez użytkownika

**File**: `supabase/migrations/20261227130000_show_own_drawn_songs.sql`, `src/lib/services/songs.ts`, `src/components/bands/RemoveSongButton.tsx`, `src/components/bands/SongPool.astro`, `src/components/ui/tooltip.tsx` (pakiet `@radix-ui/react-tooltip`), `src/components/bands/AddSongForm.tsx`, `src/components/bands/SetlistSizeForm.tsx`, `src/layouts/Layout.astro`, `src/styles/global.css`

**Intent**: Powiedzieć z góry, dlaczego utworu nie da się usunąć, i nie pokazywać nieaktualnych błędów.

**Contract**: `Song.inRound` jest prawdą tylko dla autora wylosowanego utworu; pilnuje tego RLS. Autor nie dowiaduje się niczego nowego, bo to samo mówi mu odmowa usunięcia. Jego „Remove” ma `aria-disabled` i tooltip z powodem po najechaniu, fokusie i dotknięciu. Błąd z adresu pokazuje się raz: `Layout.astro` usuwa go z adresu. Błąd w „Add a song” i „Setlist size” znika przy edycji. Aktywne przyciski mają `cursor: pointer`. Wiersz puli nie ma napisu „Added by you”, bo „Remove” widzi tylko autor, a przycisk kończy się równo z linią.

#### 6. Kitchen sink i dokumentacja

**File**: `src/pages/dev/dashboard-states.astro`, `scripts/check-dashboard-tokens.mjs`, `context/foundation/test-plan.md`

**Intent**: Pokazać stany i opisać, co jest sprawdzone.

**Contract**: Kitchen sink pokazuje wszystkie stany paska z błędem włącznie, kartę zespołu ze znacznikiem i zablokowaną kartę „Setlist size”. Nowe komponenty są w skanie kolorów. Plan testów wymienia nowe pliki w §4 i §6: z Risk #5 pokryty jest start tylko przez ownera, z Risk #6 wielkość losowania. Pozostałe części obu ryzyk zostają otwarte.

### Success Criteria:

#### Automated Verification:

- Lint przechodzi: `npm run lint`
- Typy i build przechodzą: `npm run build`
- Testy danych przechodzą: `npm test`
- Testy HTTP przechodzą na świeżym preview: `npm run test:http`
- Smoke przechodzi: `BASE_URL=http://localhost:4321 npm run smoke`
- Skan kolorów obejmuje nowe komponenty i przechodzi: `node scripts/check-dashboard-tokens.mjs`

#### Manual Verification:

- Strona zespołu i dashboard w 1440 i 375 px zgadzają się z mockupem dla ownera i członka
- Dodanie drugiego utworu odblokowuje „Start voting round” bez przeładowania i bez przeskoku strony
- Owner uruchamia i anuluje rundę samą klawiaturą, a anulowanie wymaga potwierdzenia
- Podwójne kliknięcie startu nie pokazuje błędu, a strona po starcie i anulowaniu nie przeskakuje
- Niezapisana liczba w „Setlist size” zostaje po dodaniu utworu, a toast po starcie podaje liczbę zapisaną
- Obie migracje weszły na hostowany Supabase przed wdrożeniem aplikacji, za osobną zgodą użytkownika

**Implementation Note**: Po tej fazie zatrzymaj się i poczekaj na potwierdzenie użytkownika.

---

## Testing Strategy

### Unit Tests:

- Osobnych testów jednostkowych nie ma: zasady żyją w bazie, więc sprawdzają je testy danych.

### Integration Tests:

- `test/voting-round.test.ts`: losowanie, uprawnienia, blokady, wyścig dwóch startów i RLS.
- `test/voting-round-http.test.ts`: formularze, przekierowania i widok ról.

### Manual Testing Steps:

1. Jako owner bez drugiej osoby sprawdź nieaktywny przycisk.
2. Zaproś drugie konto, dodaj dwa utwory i uruchom rundę.
3. Jako członek sprawdź dashboard i stronę zespołu.
4. Spróbuj zmienić „Setlist size” i usunąć wylosowany utwór.
5. Anuluj rundę i sprawdź, że pula jest cała.
6. Powtórz w 375 px.

## Performance Considerations

`order by random()` sortuje całą pulę zespołu. Przy pulach liczonych w setkach utworów nie ma to znaczenia, a start jest rzadki.

## Migration Notes

Kolejność wdrożenia: obie migracje, potem aplikacja. Starsza wersja aplikacji działa z nową bazą, więc wycofanie samej aplikacji jest bezpieczne. Jeśli jednak trwa wtedy runda, owner nie anuluje jej w starszej wersji, a „Setlist size” i usunięcie wylosowanego utworu pokażą ogólny błąd.

Do czasu S-06 i S-07 rundę kończy tylko anulowanie. S-07 doda stan zakończonej rundy i zastąpi ograniczenie `unique` na `band_id`.

## References

- Zakres: `context/foundation/roadmap.md` (S-05, S-08), `context/foundation/prd.md` (US-01, FR-005, FR-006)
- Zapis tylko dla ownera: `supabase/migrations/20261226120000_add_setlist_size.sql`
- Endpoint i błędy: `src/pages/api/bands/[id]/setlist-size.ts`
- Zapis w tle i toast: `src/lib/post-in-place.ts`, `src/components/SavedToast.tsx`
- Potwierdzenie przed akcją: `src/components/bands/RemoveSongButton.tsx`
- Układ: `context/changes/owner-starts-voting-round/mockup/voting-round.png`
- Referencje z Mobbin: [Confluence](https://mobbin.com/screens/31481830-4e41-4022-900f-a706d98e1bb4), [Clubhouse](https://mobbin.com/screens/e1a4b640-360a-477d-9c34-85359e60de87), [Instagram](https://mobbin.com/screens/ce1e0b09-61be-4309-8088-8fd8beb2596c)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza, serwis i testy danych

#### Automated

- [x] 1.1 Migracja wchodzi na lokalną bazę z istniejącymi danymi: `npx supabase migration up` — 01e5cdb
- [x] 1.2 Testy danych przechodzą: `npm test` — 01e5cdb
- [x] 1.3 Lint przechodzi: `npm run lint` — 01e5cdb
- [x] 1.4 Typy przechodzą: `npx astro check` — 01e5cdb

#### Manual

- [x] 1.5 Losowanie nie faworyzuje utworów: w 200 losowaniach z puli 20 utworów, wycofanych na końcu z lokalnej bazy, każdy utwór pojawia się i żaden nie wchodzi zawsze — 01e5cdb

### Phase 2: Interfejs i testy HTTP

#### Automated

- [x] 2.1 Lint przechodzi: `npm run lint` — d4c19c3
- [x] 2.2 Typy i build przechodzą: `npm run build` — d4c19c3
- [x] 2.3 Testy danych przechodzą: `npm test` — d4c19c3
- [x] 2.4 Testy HTTP przechodzą na świeżym preview: `npm run test:http` — d4c19c3
- [x] 2.5 Smoke przechodzi: `BASE_URL=http://localhost:4321 npm run smoke` — d4c19c3
- [x] 2.6 Skan kolorów obejmuje nowe komponenty i przechodzi: `node scripts/check-dashboard-tokens.mjs` — d4c19c3

#### Manual

- [x] 2.7 Strona zespołu i dashboard w 1440 i 375 px zgadzają się z mockupem dla ownera i członka — d4c19c3
- [x] 2.8 Dodanie drugiego utworu odblokowuje „Start voting round” bez przeładowania i bez przeskoku strony — d4c19c3
- [x] 2.9 Owner uruchamia i anuluje rundę samą klawiaturą, a anulowanie wymaga potwierdzenia — d4c19c3
- [x] 2.10 Podwójne kliknięcie startu nie pokazuje błędu, a strona po starcie i anulowaniu nie przeskakuje — d4c19c3
- [x] 2.11 Niezapisana liczba w „Setlist size” zostaje po dodaniu utworu, a toast po starcie podaje liczbę zapisaną — d4c19c3
- [ ] 2.12 Obie migracje weszły na hostowany Supabase przed wdrożeniem aplikacji, za osobną zgodą użytkownika
