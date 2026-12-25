# Dodawanie utworów do puli — plan implementacji

## Overview

Członek zespołu dodaje utwór (tytuł, wykonawca, link) do wspólnej puli, widzi całą pulę i może usunąć własny utwór. Zmiana realizuje S-03 z roadmapy i FR-004; bez puli nie da się uruchomić rundy (S-05).

## Current State Analysis

- Nie ma tabeli, serwisu ani widoku utworów.
- Bezpośrednie zapisy do tabel blokuje RLS, a zapis idzie przez funkcje `security definer` (`supabase/migrations/20261224120000_create_band_invites.sql`).
- `src/pages/bands/[id].astro` pokazuje nazwę, rolę i datę, a ownerowi także kartę zaproszenia. Parametr `?error=` trafia tylko do tej karty.
- Typ `Database` jest pisany ręcznie w `src/lib/services/bands.ts`.

## Desired End State

Anna i Bob są w „Night Shift”. Bob dodaje „Creep” Radiohead z linkiem i widzi go na górze puli z dopiskiem „Added by you”. Anna widzi ten sam utwór bez dopisku i bez przycisku usuwania. Gdy Anna doda „creep” radiohead, zobaczy błąd, że utwór już jest w puli. Osoba spoza zespołu nie widzi puli i nie może do niej pisać.

### Ustalone decyzje

- **Link:** wymagany, tylko `http://` lub `https://`.
- **Duplikat:** ten sam tytuł i wykonawca w jednym zespole, bez względu na wielkość liter i skrajne spacje, jest odrzucany. Ten sam utwór w innym zespole jest dozwolony.
- **Usuwanie:** tylko osoba, która dodała utwór. Owner nie usuwa cudzych.
- **Autor:** zapisany w bazie; w UI tylko „Added by you” przy własnych utworach, bez e-maili.
- **Miejsce:** karta „Song pool” na stronie zespołu, nad kartą zaproszenia.

### Przyjęte bez pytania (popraw, jeśli się nie zgadzasz)

- Tytuł i wykonawca mają po 1–200 znaków, link do 2048.
- Najnowsze utwory są na górze.
- Usunięcie jest trwałe i wymaga potwierdzenia w oknie przeglądarki.

## What We're NOT Doing

- Edycja utworu i usuwanie cudzych utworów przez ownera.
- Wykrywanie podobnych tytułów, literówek i wersji „(live)”.
- Sprawdzanie, czy link działa, podgląd, odtwarzacz i integracje z katalogami.
- Pokazywanie autora innym członkom.
- Rundy, losowanie i setlista (S-05–S-07), powiadomienie o nowym utworze, stronicowanie.
- Nowe testy Playwright: test danych i HTTP dają ten sam sygnał taniej.

## Implementation Approach

Regułę rozstrzyga baza: RLS ogranicza odczyt do członków, a dwie funkcje obsługują zapis. Serwis mapuje dane, endpointy przyjmują zwykłe formularze `POST` i przekierowują na stronę zespołu. Walidacja w formularzu tylko przyspiesza informację o błędzie.

## Critical Implementation Details

- **Bezpieczeństwo linku:** adres trafia do `href`, więc schemat musi sprawdzać baza, a nie tylko formularz. `javascript:` i `data:` muszą zostać odrzucone także przy bezpośrednim wywołaniu funkcji.
- **Osobny parametr błędu:** błędy puli idą przez `?songError=`. Dotychczasowe `?error=` zostaje dla zaproszeń.

## Phase 1: Baza, serwis i testy danych

### Overview

Udowodnione reguły puli, jeszcze bez interfejsu.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_create_songs.sql`

**Intent**: Przechować utwory zespołu i dopuścić zapis tylko przez funkcje, które sprawdzają członkostwo i autora.

**Contract**:
- Tabela `public.songs`: `id`, `band_id` (FK do `bands`, `on delete cascade`), `title`, `artist`, `url`, `added_by` (FK do `auth.users`), `created_at`; ograniczenia długości, przycięcia i schematu linku.
- Unikalny indeks na `(band_id, lower(title), lower(artist))`.
- RLS: `select` dla członków zespołu; osobne polityki odmowy dla `insert`, `update` i `delete`.
- `add_song_to_pool(target_band_id uuid, song_title text, song_artist text, song_url text) returns uuid`: przycina pola, sprawdza sesję, członkostwo i wartości, a naruszenie unikalności zamienia na `This song is already in the pool`.
- `remove_song_from_pool(target_band_id uuid, target_song_id uuid) returns void`: usuwa tylko utwór wołającego w zespole, którego jest członkiem. Cudzy i nieistniejący utwór dają ten sam błąd: `You can only remove songs you added`.
- `execute` tylko dla `authenticated`, jak w istniejących funkcjach.

#### 2. Typy i serwis

**File**: `src/types.ts`, `src/lib/services/bands.ts`, `src/lib/services/songs.ts`

**Intent**: Dać stronie i endpointom jeden interfejs do puli.

**Contract**:
- Typ `Song`: `id`, `title`, `artist`, `url`, `createdAt`, `addedByMe`. Identyfikator autora nie wychodzi poza serwis.
- `listSongs(supabase, bandId, userId)`, `addSong(supabase, bandId, input)` i `removeSong(supabase, bandId, songId)`.
- Kolejność: `created_at` malejąco, potem `id`.
- Wspólne komunikaty walidacji eksportowane z serwisu, jak `BAND_NAME_ERROR`.
- `Database` rozszerzone o `songs` i obie funkcje.

#### 3. Testy danych

**File**: `test/song-pool.test.ts`

**Intent**: Pokryć część ryzyk #2 i #3 dotyczącą puli na prawdziwych sesjach lokalnego Supabase.

**Contract**:
- Owner i członek dodają utwory i widzą tę samą pulę; `addedByMe` różni się między nimi.
- Obca osoba dostaje pustą listę i błąd przy dodaniu, także gdy zna id zespołu. Klient bez sesji nic nie czyta ani nie zapisuje.
- Odrzucone i niezapisane: puste pola, same spacje, 201 znaków, brak linku, `javascript:`, `data:` i `ftp:`. Granice 1 i 200 znaków przechodzą.
- „Creep” i „ creep ” tego samego wykonawcy to duplikat; w drugim zespole i u innego wykonawcy przechodzi.
- Autor usuwa swój utwór i może dodać go ponownie. Owner i inny członek nie usuną cudzego.
- Bezpośrednie `insert`, `update` i `delete` na tabeli niczego nie zmieniają.

### Success Criteria:

#### Automated Verification:

- Migracja przechodzi na lokalnej bazie: `npx supabase migration up`
- Testy danych przechodzą: `npm test`
- Lint i typy przechodzą: `npm run lint` i `npx astro check`

## Phase 2: Dodawanie i lista na stronie zespołu

### Overview

Każdy członek widzi pulę i dodaje do niej utwór w przeglądarce.

### Changes Required:

#### 1. Endpoint dodawania

**File**: `src/pages/api/bands/[id]/songs.ts`

**Intent**: Przyjąć formularz i odesłać na stronę zespołu, według wzoru `src/pages/api/bands/[id]/invite.ts`.

**Contract**: `POST` z polami `title`, `artist` i `url`. Sukces przekierowuje na `/bands/{id}`, błąd na `/bands/{id}?songError=…`, brak sesji na `/auth/signin`.

#### 2. Formularz

**File**: `src/components/bands/AddSongForm.tsx`

**Intent**: Zebrać trzy pola i pokazać błąd przy właściwym polu jeszcze przed wysłaniem.

**Contract**: Wyspa React na istniejących `FormField`, `ServerError` i `SubmitButton`; propsy `bandId` i `serverError`.

#### 3. Karta puli

**File**: `src/pages/bands/[id].astro`, `src/components/bands/SongPool.astro`

**Intent**: Pokazać pulę każdemu członkowi, nad kartą zaproszenia ownera.

**Contract**:
- Nagłówek „Song pool”, formularz, a pod nim lista: tytuł, wykonawca, link i „Added by you”.
- Pusty stan: „No songs in the pool yet”.
- Link otwiera się w nowej karcie z `rel="noopener noreferrer"`.
- Długie tytuły zawijają się i nie rozpychają karty. Kolory tylko z tokenów ról.
- Utwory są pobierane dopiero po potwierdzeniu członkostwa przez `getMyBand`.

#### 4. Testy HTTP

**File**: `test/song-pool-http.test.ts`, `package.json`, `vitest.config.ts`

**Intent**: Sprawdzić mapowanie formularza, przekierowań i strony.

**Contract**: Członek dodaje utwór i widzi go na stronie; duplikat wraca z `songError`; obca osoba nie dodaje utworu i nadal dostaje 404; żądanie bez sesji trafia na logowanie. Plik dopisany do skryptu `test:http` i do `exclude`.

### Success Criteria:

#### Automated Verification:

- Build przechodzi: `npm run build`
- Testy HTTP przechodzą na działającym preview: `npm run test:http`
- Testy danych i lint nadal przechodzą: `npm test` i `npm run lint`
- Zrzuty strony zespołu przy 1440 px i 375 px obejmują pustą pulę, długie tytuły i błąd, bez poziomego przewijania

#### Manual Verification:

- Drugi członek widzi utwór dodany przez pierwszego, a „Added by you” ma tylko autor
- Błąd duplikatu pojawia się przy puli, a nie w karcie zaproszenia

**Implementation Note**: po tej fazie zatrzymaj się na ręczne potwierdzenie.

## Phase 3: Usuwanie własnego utworu i dokumentacja

### Overview

Autor naprawia własną pomyłkę, a plan testów opisuje nowe pokrycie.

### Changes Required:

#### 1. Endpoint usuwania

**File**: `src/pages/api/bands/[id]/songs/remove.ts`

**Intent**: Usunąć utwór wskazany w formularzu.

**Contract**: `POST` z polem `songId`; te same przekierowania co przy dodawaniu. Niepoprawny identyfikator daje ten sam błąd co cudzy utwór.

#### 2. Przycisk usuwania

**File**: `src/components/bands/RemoveSongButton.tsx`, `src/components/bands/SongPool.astro`

**Intent**: Dać autorowi usuwanie z potwierdzeniem.

**Contract**: Widoczny tylko przy `addedByMe`; dostępna nazwa zawiera tytuł utworu. Jak w `InviteLink.tsx`, przed hydracją nie może wysłać formularza bez potwierdzenia.

#### 3. Testy HTTP usuwania

**File**: `test/song-pool-http.test.ts`

**Intent**: Potwierdzić, że ukryty przycisk nie jest jedynym zabezpieczeniem.

**Contract**: Autor usuwa utwór i znika on ze strony. Żądanie innego członka wraca z `songError`, a utwór zostaje.

#### 4. Plan testów

**File**: `context/foundation/test-plan.md`

**Intent**: Dopisać nowe pliki testów i część ryzyk #2 i #3, którą pokrywają.

**Contract**: Tylko §4, §6 i §8; strategia i mapa ryzyk bez zmian.

### Success Criteria:

#### Automated Verification:

- Build i testy HTTP przechodzą: `npm run build` i `npm run test:http`
- Pełne testy danych i lint przechodzą: `npm test` i `npm run lint`
- Zrzuty puli z przyciskiem usuwania przy 1440 px i 375 px nie pokazują nachodzących elementów

#### Manual Verification:

- Anulowanie potwierdzenia zostawia utwór, a zatwierdzenie go usuwa
- Owner nie widzi przycisku usuwania przy cudzym utworze

**Implementation Note**: po tej fazie zatrzymaj się na ręczne potwierdzenie.

## Testing Strategy

- **Dane:** wszystkie reguły puli, bez mocków, na lokalnym Supabase.
- **HTTP:** przekierowania, treść strony i odmowa dla niewłaściwej osoby.
- **Ręcznie:** dwie przeglądarki, Anna jako owner i Bob jako członek; dodanie, duplikat, usunięcie.

## Migration Notes

- Lokalnie użyj `npx supabase migration up`, które zachowuje dane; `db reset` nie jest potrzebne.
- Na hostowanym Supabase migracja musi wejść przed wdrożeniem aplikacji, bo strona zespołu od razu czyta `songs`. Wymaga to osobnej zgody.
- Migracja tylko dodaje obiekty, więc starsza wersja aplikacji działa z nią bez zmian.

## Open Risks & Assumptions

- **Dla S-05:** plan rundy musi ustalić, co się dzieje, gdy autor usuwa utwór wylosowany do trwającego głosowania.
- Własny utwór, którego nie ma w sieci, nie wejdzie do puli, bo link jest wymagany.
- Po błędzie z serwera, np. duplikacie, formularz wraca pusty.

## References

- Roadmapa: `context/foundation/roadmap.md`, S-03; PRD: FR-004
- Wzór: `context/archive/2026-12-24-join-band-by-invite/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Baza, serwis i testy danych

#### Automated

- [x] 1.1 Migracja przechodzi na lokalnej bazie: `npx supabase migration up` — bccb187
- [x] 1.2 Testy danych przechodzą: `npm test` — bccb187
- [x] 1.3 Lint i typy przechodzą: `npm run lint` i `npx astro check` — bccb187

### Phase 2: Dodawanie i lista na stronie zespołu

#### Automated

- [x] 2.1 Build przechodzi: `npm run build` — b094e3b
- [x] 2.2 Testy HTTP przechodzą na działającym preview: `npm run test:http` — b094e3b
- [x] 2.3 Testy danych i lint nadal przechodzą: `npm test` i `npm run lint` — b094e3b
- [x] 2.4 Zrzuty strony zespołu przy 1440 px i 375 px obejmują pustą pulę, długie tytuły i błąd, bez poziomego przewijania — b094e3b

#### Manual

- [x] 2.5 Drugi członek widzi utwór dodany przez pierwszego, a „Added by you” ma tylko autor — b094e3b
- [x] 2.6 Błąd duplikatu pojawia się przy puli, a nie w karcie zaproszenia — b094e3b

### Phase 3: Usuwanie własnego utworu i dokumentacja

#### Automated

- [x] 3.1 Build i testy HTTP przechodzą: `npm run build` i `npm run test:http` — df29f26
- [x] 3.2 Pełne testy danych i lint przechodzą: `npm test` i `npm run lint` — df29f26
- [x] 3.3 Zrzuty puli z przyciskiem usuwania przy 1440 px i 375 px nie pokazują nachodzących elementów — df29f26

#### Manual

- [x] 3.4 Anulowanie potwierdzenia zostawia utwór, a zatwierdzenie go usuwa — df29f26
- [x] 3.5 Owner nie widzi przycisku usuwania przy cudzym utworze — df29f26
