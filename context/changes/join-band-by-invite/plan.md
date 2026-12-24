# Join Band by Invite Implementation Plan

## Overview

Owner tworzy link zaproszenia na stronie zespołu i wysyła go poza aplikacją. Osoba z linkiem loguje się, widzi nazwę zespołu, potwierdza i zostaje członkiem z rolą `member`. Zmiana realizuje S-02 i FR-003 oraz dowodzi ryzyka #7 z test-planu (rollout §3 Phase 4).

## Current State Analysis

Zespoły i członkostwo istnieją od S-01, ale jedyną drogą do `band_members` jest `create_band`, które zapisuje ownera. Nie ma tabeli zaproszeń, widoku dołączania ani powrotu do pierwotnego adresu po logowaniu.

### Key Discoveries:

- Bezpośrednie zapisy do `bands` i `band_members` blokuje RLS; zapisuje funkcja `security definer` (`supabase/migrations/20261007220000_create_bands.sql:46-118`).
- Klucz główny `(band_id, user_id)` wyklucza podwójne członkostwo (`supabase/migrations/20261007220000_create_bands.sql:18`).
- `getMyBand` i `listMyBands` nie filtrują po użytkowniku; polegają na tym, że RLS zwraca tylko własne wiersze `band_members` (`src/lib/services/bands.ts:102-106`, `src/lib/services/bands.ts:128-131`).
- Middleware odsyła na `/auth/signin` bez zapamiętania adresu (`src/middleware.ts:18-21`), a logowanie kończy się na `/` (`src/pages/api/auth/signin.ts:19`). Smoke i testy HTTP oczekują `/`.
- Prefiks `/bands` w `PROTECTED_ROUTES` nie obejmuje `/api/bands`, więc endpointy sprawdzają sesję same (`src/pages/api/bands.ts:15-20`).
- `npm test` wyklucza po nazwie tylko `test/band-http.test.ts` (`vitest.config.ts`), a `test:http` uruchamia tylko ten plik (`package.json:15`).
- Teardown kasuje `band_members`, potem `bands` (`test/helpers/remove-created-rows.ts:100-106`, `tests/e2e/helpers/e2e-teardown.ts:63-68`).

## Desired End State

Anna, owner „Night Shift”, tworzy link i wysyła go na czat. Niezalogowany Bob otwiera link, loguje się i wraca do zaproszenia. Widzi „Night Shift”, klika „Join band” i trafia na stronę zespołu z rolą Member. Celina używa później tego samego linku. Gdy Anna wygeneruje nowy link, stary pokazuje „Invite not found”, a Bob i Celina pozostają członkami. Anna po otwarciu własnego linku i kliknięciu „Join band” trafia do zespołu i nadal jest ownerem.

## What We're NOT Doing

- Termin ważności, limit użyć ani linki jednorazowe.
- Udostępnianie linku przez rolę `member`.
- Wyłączanie linku bez utworzenia następnego.
- Lista członków, usuwanie członków i opuszczanie zespołu.
- Wysyłka zaproszeń e-mailem i publiczne wyszukiwanie zespołów.
- Reguła dla osób dołączających w trakcie rundy (pytanie przy S-05).
- Test Playwright i uruchamianie Vitest w CI (rollout §3 Phase 5).
- Przebudowa istniejącego wyglądu strony zespołu i formularzy logowania.

## Implementation Approach

Tabela `band_invites` przechowuje jeden losowy token na zespół. Trzy funkcje `security definer` obsługują utworzenie lub wymianę linku, podgląd zespołu i dołączenie. Link powstaje na żądanie, więc istniejące zespoły nie wymagają uzupełniania danych. Uprawnienia rozstrzyga baza; interfejs tylko ukrywa niedostępne działania.

Token przechodzi przez logowanie w ciasteczku HttpOnly. Dzięki temu przetrwa także rejestrację i potwierdzenie e-maila w tej samej przeglądarce, a formularze logowania nie wymagają zmian. Ciasteczko zawiera wyłącznie token, więc nie może przekierować poza aplikację.

## Critical Implementation Details

- **Polityka SELECT na `band_invites`** wymaga własnego wiersza `band_members` z rolą `owner`. Nie rozszerzaj SELECT na `band_members`: `getMyBand` używa `maybeSingle()` i przestałoby działać przy wielu widocznych członkach.
- **Kolejność w middleware:** ciasteczko trzeba ustawić przed przekierowaniem na `/auth/signin`.
- **Kolejność wdrożenia:** migracja na hostowanym Supabase musi poprzedzić wdrożenie aplikacji, bo strona zespołu ownera odczytuje nową tabelę.

## Phase 1: Baza, serwis i testy danych

### Overview

Reguła zaproszeń działa i jest udowodniona na lokalnym Supabase, bez interfejsu.

### Changes Required:

#### 1. Migracja zaproszeń

**File**: `supabase/migrations/20261224120000_create_band_invites.sql`

**Intent**: Dodać przechowywanie linku i trzy operacje, których RLS nie pozwala wykonać bezpośrednio.

**Contract**: Tabela `public.band_invites`: `band_id uuid` (PK, FK do `bands` z `on delete cascade`), `token uuid not null unique default gen_random_uuid()`, `created_at timestamptz not null default now()`. RLS włączone: SELECT tylko dla ownera zespołu, osobne polityki odmowy dla INSERT, UPDATE i DELETE. Funkcje są `security definer` z `set search_path = public`, odrzucają pusty `auth.uid()` i mają `execute` tylko dla `authenticated` (z `revoke` jak przy `create_band`):

- `rotate_band_invite(target_band_id uuid) returns uuid`: tylko owner; tworzy wiersz albo zastępuje jego token i `created_at`; w innym przypadku rzuca `Only the owner can manage the invite`, także dla nieistniejącego zespołu.
- `get_invited_band(invite_token uuid)`: zwraca `band_id` i `band_name` albo zero wierszy.
- `join_band_by_invite(invite_token uuid) returns uuid`: wstawia wywołującego z rolą `member` z `on conflict do nothing` i zwraca id zespołu; dla nieznanego tokenu zwraca `null` i niczego nie zapisuje.

#### 2. Serwis zaproszeń

**File**: `src/lib/services/invites.ts`, `src/lib/services/bands.ts`, `src/types.ts`

**Intent**: Udostępnić typowane operacje dla stron i endpointów, w stylu serwisu zespołów.

**Contract**: `getBandInviteToken(supabase, bandId): Promise<string | null>`, `rotateBandInvite(supabase, bandId): Promise<string>`, `getInvitedBand(supabase, token): Promise<InvitedBand | null>`, `joinBandByInvite(supabase, token): Promise<string | null>` oraz `isInviteToken(value): boolean`. Niepoprawny format tokenu daje `null` bez zapytania do bazy; pozostałe błędy bazy są rzucane jako `Error`. `InvitedBand` (`id`, `name`) trafia do `src/types.ts`. Typ `Database` i `databaseClient` z `bands.ts` obejmują nową tabelę i funkcje oraz są współdzielone, nie kopiowane.

#### 3. Testy danych ryzyka #7

**File**: `test/band-invite.test.ts`

**Intent**: Udowodnić na prawdziwych sesjach, że do zespołu wchodzi się tylko z jego aktualnym zaproszeniem.

**Contract**: Osobne przypadki: ważny token daje rolę `member` w zespole A i nie daje dostępu do zespołu B; dwie osoby używają tego samego tokenu; losowy i źle sformatowany token zwraca `null` i nie zmienia listy zespołów; po wymianie stary token nie działa, a wcześniejszy członek zostaje; obcy i `member` nie odczytują tokenu ani go nie wymieniają; bezpośredni zapis do `band_invites` nie zmienia tokenu; ponowne dołączenie ownera zachowuje rolę `owner`; klient bez sesji nie dołącza. Teardown przez istniejący `removeRowsThisRunCreated`; zaproszenia znikają kaskadowo.

### Success Criteria:

#### Automated Verification:

- Migracje stosują się od zera: `npx supabase db reset`
- Testy danych przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Kontrola typów przechodzi: `npx astro check`

**Implementation Note**: `npx supabase db reset` usuwa lokalne dane, w tym użytkownika E2E z `.env`. Uprzedź o tym użytkownika przed uruchomieniem.

---

## Phase 2: Link u ownera

### Overview

Owner tworzy, kopiuje i wymienia link na stronie zespołu.

### Changes Required:

#### 1. Endpoint linku

**File**: `src/pages/api/bands/[id]/invite.ts`

**Intent**: Utworzyć lub wymienić link po wysłaniu formularza przez ownera.

**Contract**: `POST` bez sesji przekierowuje na `/auth/signin`; po sukcesie na `/bands/{id}`; po błędzie na `/bands/{id}?error=...`. O uprawnieniach decyduje `rotate_band_invite`.

#### 2. Sekcja zaproszenia

**File**: `src/components/bands/InviteLink.tsx`, `src/pages/bands/[id].astro`

**Intent**: Pokazać ownerowi link i działania; pozostali członkowie nie widzą sekcji.

**Contract**: Strona odczytuje token tylko dla roli `owner` i składa adres z `Astro.url.origin` oraz `/invite/{token}`. Bez linku widać „Create invite link”. Z linkiem widać pole tylko do odczytu, „Copy” z komunikatem powodzenia lub niepowodzenia oraz „Generate new link” z potwierdzeniem, że stary link przestanie działać. Sekcja używa `Card`, `Button`, `SubmitButton`, `ServerError` i tokenów ról.

#### 3. Testy HTTP

**File**: `test/helpers/http-session.ts`, `test/band-http.test.ts`, `test/band-invite-http.test.ts`, `vitest.config.ts`, `package.json`

**Intent**: Sprawdzić endpoint i widoczność linku, bez kopiowania obsługi ciasteczek z istniejącego testu.

**Contract**: Wspólne funkcje sesji, przekierowań i sprzątania przechodzą z `band-http.test.ts` do helpera bez zmiany asercji. `npm test` wyklucza oba pliki HTTP, a `npm run test:http` uruchamia oba. Przypadki: owner tworzy link i widzi go na stronie; `member` widzi stronę bez linku (dołącza przez serwis lub RPC w przygotowaniu testu); próba wymiany przez obcego nie zmienia linku; brak sesji prowadzi do logowania.

### Success Criteria:

#### Automated Verification:

- Testy danych nadal przechodzą: `npm test`
- Build przechodzi: `npm run build`
- Testy HTTP przechodzą na preview: `npm run test:http`
- Lint przechodzi: `npm run lint`

#### Manual Verification:

- Owner tworzy, kopiuje i wymienia link, a anulowanie wymiany zachowuje stary
- Sekcja linku wygląda poprawnie na zrzutach przy 1440 px i 375 px

**Implementation Note**: Po automatycznej weryfikacji zatrzymaj się i poczekaj na potwierdzenie ręcznej.

---

## Phase 3: Dołączanie i powrót po logowaniu

### Overview

Osoba z linkiem przechodzi od otwarcia adresu do strony zespołu, także gdy zaczyna bez sesji.

### Changes Required:

#### 1. Zapamiętanie zaproszenia

**File**: `src/middleware.ts`, `src/pages/api/auth/signin.ts`, `src/lib/invite-cookie.ts`

**Intent**: Zachować zaproszenie na czas logowania lub rejestracji.

**Contract**: `/invite` trafia do `PROTECTED_ROUTES`. Dla `/invite/{uuid}` bez sesji middleware zapisuje token w ciasteczku: `HttpOnly`, `SameSite=Lax`, `Path=/`, 24 h, `Secure` przy HTTPS. Udane logowanie z poprawnym tokenem usuwa ciasteczko i przekierowuje na `/invite/{token}`; bez niego nadal na `/`. Nieudane logowanie zachowuje ciasteczko. Niepoprawna wartość jest usuwana i ignorowana.

#### 2. Strona i endpoint dołączania

**File**: `src/pages/invite/[token].astro`, `src/pages/api/invites/join.ts`

**Intent**: Pokazać, do czego dołącza użytkownik, i zapisać członkostwo dopiero po potwierdzeniu.

**Contract**: GET pokazuje nazwę zespołu i formularz „Join band” z ukrytym polem `token`; niczego nie zapisuje. Nieznany, wymieniony i źle sformatowany token dają 404 i „Invite not found”. `POST /api/invites/join` bez sesji prowadzi do logowania; po sukcesie lub przy istniejącym członkostwie na `/bands/{id}`; przy nieznanym tokenie na `/invite/{token}`, czyli stronę 404; przy innym błędzie na `/invite/{token}?error=...`. Token w adresie jest kodowany. Widok używa tokenów ról i istniejących komponentów.

#### 3. Testy przejścia

**File**: `test/band-invite-http.test.ts`

**Intent**: Pokryć fragment, którego nie widzą testy danych: ciasteczko, przekierowania i brak zapisu przy GET.

**Contract**: Przypadki: niezalogowany z linkiem wraca po logowaniu do zaproszenia; to samo po rejestracji; samo GET pozostawia `/bands/{id}` jako 404; POST otwiera zespół; zły i wymieniony token dają 404; kolejne logowanie bez zaproszenia kończy się na `/`; niepoprawne ciasteczko nie zmienia celu logowania.

#### 4. Test-plan

**File**: `context/foundation/test-plan.md`

**Intent**: Odnotować dowód ryzyka #7 i wzorzec dla kolejnych testów.

**Contract**: §3 Phase 4 wskazuje `context/changes/join-band-by-invite/` i aktualny status; §4, §6.2, §6.4 i §6.6 opisują nowe pliki i zakres `test:http`. Strategia w §1–§2 pozostaje bez zmian.

### Success Criteria:

#### Automated Verification:

- Testy danych przechodzą: `npm test`
- Build przechodzi: `npm run build`
- Testy HTTP przechodzą na preview: `npm run test:http`
- Smoke przechodzi na preview, z logowaniem kończącym się na `/`: `npm run smoke`
- Lint przechodzi: `npm run lint`

#### Manual Verification:

- Anna i Bob przechodzą pełną drogę w dwóch przeglądarkach, a Bob zaczyna bez sesji
- Widok zaproszenia i stan „Invite not found” wyglądają poprawnie przy 1440 px i 375 px

**Implementation Note**: Po automatycznej weryfikacji zatrzymaj się i poczekaj na potwierdzenie ręcznej.

---

## Testing Strategy

### Unit Tests:

- Format tokenu jest sprawdzany w `test/band-invite.test.ts` przez publiczne funkcje serwisu.

### Integration Tests:

- `test/band-invite.test.ts` sprawdza regułę i RLS na lokalnym Supabase z sesjami użytkowników; service role służy tylko do sprzątania.
- `test/band-invite-http.test.ts` sprawdza endpointy i powrót po logowaniu na działającym preview.

### Manual Testing Steps:

1. Jako Anna utwórz link w „Night Shift” i skopiuj go.
2. W drugiej przeglądarce otwórz link bez sesji, zaloguj się jako Bob i dołącz.
3. Jako Anna wygeneruj nowy link; sprawdź, że stary daje „Invite not found”, a Bob nadal widzi zespół.
4. Otwórz nowy link jako Anna i sprawdź, że pozostaje ownerem.

## Performance Considerations

Wyszukiwanie po tokenie korzysta z indeksu unikalnego. Strona zespołu wykonuje jedno dodatkowe zapytanie, tylko dla ownera.

## Migration Notes

Migracja tylko dodaje obiekty, więc obecna wersja aplikacji działa po jej zastosowaniu. Na hostowanym Supabase stosuje ją użytkownik albo agent po osobnej zgodzie, przed wdrożeniem aplikacji. Wycofanie aplikacji nie wymaga cofania migracji.

## References

- Zmiana: `context/changes/join-band-by-invite/change.md`
- Roadmapa: `context/foundation/roadmap.md` (S-02)
- Ryzyko #7: `context/foundation/test-plan.md` §2, §3 Phase 4
- Podobna implementacja: `supabase/migrations/20261007220000_create_bands.sql:78-118`, `src/pages/api/bands.ts`
- Wcześniejszy plan: `context/archive/2026-10-04-owner-creates-band/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza, serwis i testy danych

#### Automated

- [x] 1.1 Migracje stosują się od zera: `npx supabase db reset` — 0120223
- [x] 1.2 Testy danych przechodzą: `npm test` — 0120223
- [x] 1.3 Lint przechodzi: `npm run lint` — 0120223
- [x] 1.4 Kontrola typów przechodzi: `npx astro check` — 0120223

### Phase 2: Link u ownera

#### Automated

- [x] 2.1 Testy danych nadal przechodzą: `npm test` — 191cfa1
- [x] 2.2 Build przechodzi: `npm run build` — 191cfa1
- [x] 2.3 Testy HTTP przechodzą na preview: `npm run test:http` — 191cfa1
- [x] 2.4 Lint przechodzi: `npm run lint` — 191cfa1

#### Manual

- [x] 2.5 Owner tworzy, kopiuje i wymienia link, a anulowanie wymiany zachowuje stary — 191cfa1
- [x] 2.6 Sekcja linku wygląda poprawnie na zrzutach przy 1440 px i 375 px — 191cfa1

### Phase 3: Dołączanie i powrót po logowaniu

#### Automated

- [x] 3.1 Testy danych przechodzą: `npm test` — bd008dc
- [x] 3.2 Build przechodzi: `npm run build` — bd008dc
- [x] 3.3 Testy HTTP przechodzą na preview: `npm run test:http` — bd008dc
- [x] 3.4 Smoke przechodzi na preview, z logowaniem kończącym się na `/`: `npm run smoke` — bd008dc
- [x] 3.5 Lint przechodzi: `npm run lint` — bd008dc

#### Manual

- [x] 3.6 Anna i Bob przechodzą pełną drogę w dwóch przeglądarkach, a Bob zaczyna bez sesji — bd008dc
- [x] 3.7 Widok zaproszenia i stan „Invite not found” wyglądają poprawnie przy 1440 px i 375 px — bd008dc
