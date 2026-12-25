# Liczba utworów na setliście — Implementation Plan

## Overview

Owner ustawia, ile najlepszych utworów z rundy wchodzi na setlistę (N). Członkowie widzą tę liczbę, ale jej nie zmieniają. Zmiana realizuje S-04 i FR-011.

## Current State Analysis

- Tabela `bands` ma tylko `id`, `name` i `created_at`, a bezpośrednie zapisy blokuje RLS (`supabase/migrations/20261007220000_create_bands.sql`).
- Zapis tylko dla ownera ma gotowy wzorzec: funkcja `rotate_band_invite` (`supabase/migrations/20261224120000_create_band_invites.sql`).
- `getMyBand` w `src/lib/services/bands.ts` czyta zespół i rolę. Typ `Database` jest pisany ręcznie w tym samym pliku.
- Strona `src/pages/bands/[id].astro` ma w prawej kolumnie formularz utworu i, dla ownera, zaproszenie.
- Rund i setlist jeszcze nie ma.

## Desired End State

Każdy zespół, także założony wcześniej, ma N = 3. Owner zmienia N na liczbę całkowitą od 1 do 10 w karcie „Setlist size”. Członek widzi w tej karcie „Top 3 songs from each round make the setlist”. Baza odrzuca zapis od członka, osoby spoza zespołu i osoby niezalogowanej oraz każdą wartość spoza zakresu.

### Key Discoveries:

- Odczyt N nie wymaga nowej polityki: `bands_select_member` już ogranicza wiersz do członków.
- Endpoint utworów pokazuje tylko znane komunikaty, a resztę loguje (`src/pages/api/bands/[id]/songs.ts`). Nowy endpoint robi tak samo.
- Nowy plik testów HTTP trzeba dopisać w dwóch miejscach: w skrypcie `test:http` w `package.json` i w `exclude` w `vitest.config.ts`.

## What We're NOT Doing

- Rundy, losowanie, ocenianie i setlista (S-05–S-07).
- Blokada zmiany N w trakcie głosowania. Decyzja zapadła, ale wymaga rund, więc wdroży ją S-05.
- Setlista krótsza niż N, gdy runda jest mała. Decyzja zapadła: wchodzą wszystkie utwory z rundy. Wdroży ją S-07.
- Reguła dla remisów. To otwarte pytanie S-07.
- Osobna strona ustawień zespołu, zmiana nazwy zespołu, historia zmian N.
- Nowe testy E2E.

## Implementation Approach

N jest kolumną w `bands`, bo to jedna wartość na zespół, widoczna dla tych samych osób co zespół. Regułę rozstrzyga baza: ograniczenie pilnuje zakresu, a funkcja `security definer` sprawdza ownera. Interfejs powtarza zakres tylko dla wygody.

## Critical Implementation Details

- **State sequencing**: `getMyBand` zacznie czytać nową kolumnę. Bez migracji każda strona zespołu zwróci 503, więc migracja na hostowanym Supabase musi wejść przed wdrożeniem aplikacji. Wymaga to osobnej zgody użytkownika.
- **User experience spec**: Po zapisie i po błędzie strona wraca do karty przez fragment `#setlist-size`, bo na telefonie karta jest pod pulą. Po błędzie karta pokazuje liczbę zapisaną w bazie, a nie tę odrzuconą. To świadoma różnica względem stanu „Błąd zapisu” na mockupie, zatwierdzona 2026-12-25.

## Phase 1: Baza, serwis i testy danych

### Overview

Reguła działa i jest sprawdzona testami, zanim powstanie interfejs.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261226120000_add_setlist_size.sql`

**Intent**: Dodać N do każdego zespołu i pozwolić zmieniać je tylko ownerowi.

**Contract**: Kolumna `bands.setlist_size integer not null default 3` z ograniczeniem `bands_setlist_size_check` (od 1 do 10 włącznie). Funkcja `set_setlist_size(target_band_id uuid, new_size integer) returns void`, `security definer`, `set search_path = public`. Kolejność odmów: `Not authenticated`, `Only the owner can change the setlist size` (to samo zdanie dla członka, obcego i nieistniejącego zespołu), `Setlist size must be 1–10 songs` (także dla `null`, przez jawny warunek `new_size is null or …`, bo samo porównanie z `null` niczego nie odrzuca). `execute` ma tylko `authenticated`, jak w poprzednich migracjach. Istniejące polityki bez zmian.

#### 2. Serwis i typy

**File**: `src/lib/services/bands.ts`, `src/types.ts`

**Intent**: Udostępnić odczyt i zapis N reszcie aplikacji.

**Contract**: Typ `Database` obejmuje kolumnę i funkcję. `getMyBand` zwraca dodatkowo `setlistSize: number`; `listMyBands` i typ `Band` bez zmian. Nowa funkcja `setSetlistSize(supabase, bandId, size): Promise<void>` rzuca `Error` z komunikatem bazy. Eksportowane stałe: `SETLIST_SIZE_MIN`, `SETLIST_SIZE_MAX`, `SETLIST_SIZE_ERROR`, `SETLIST_SIZE_OWNER_ONLY_ERROR`.

#### 3. Testy danych

**File**: `test/setlist-size.test.ts`

**Intent**: Udowodnić regułę na lokalnym Supabase, według wzorca `test/band-invite.test.ts`.

**Contract**: Przypadki:

- nowy zespół ma 3, a członek czyta tę samą liczbę co owner;
- owner zapisuje 1 i 10;
- 0, 11, -1 i `null` (wysłany bezpośrednio przez `rpc`) są odrzucone z komunikatem o zakresie, a zapisana wartość się nie zmienia;
- członek, osoba spoza zespołu i nieistniejący zespół dostają to samo zdanie o ownerze, a wartość się nie zmienia;
- zmiana w jednym zespole nie rusza drugiego zespołu tego samego ownera;
- bezpośredni `update` na `bands` niczego nie zmienia, nawet od ownera;
- klient bez sesji dostaje odmowę.

Oczekiwane wartości i komunikaty są wpisane w teście, a nie importowane z serwisu.

### Success Criteria:

#### Automated Verification:

- Migracja wchodzi na lokalną bazę z istniejącymi zespołami: `npx supabase migration up`
- Testy danych przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typy przechodzą: `npx astro check`

#### Manual Verification:

- Zespół założony przed migracją ma w lokalnej bazie N = 3

**Implementation Note**: Po tej fazie zatrzymaj się i poczekaj na potwierdzenie użytkownika.

---

## Phase 2: Karta na stronie zespołu

### Overview

Owner zmienia N na stronie zespołu, a członek je widzi. Układ zaakceptowany 2026-12-25: `mockup/setlist-size.png`.

### Changes Required:

#### 1. Endpoint

**File**: `src/pages/api/bands/[id]/setlist-size.ts`

**Intent**: Przyjąć formularz i wrócić na stronę zespołu, według wzorca `songs.ts`.

**Contract**: `POST` z polem `size`. Po sprawdzeniu sesji wartość inna niż liczba całkowita od 1 do 10 zapisana cyframi daje `SETLIST_SIZE_ERROR` bez wywołania bazy; bardzo duża liczba przepełniłaby typ `integer` i dała ogólny błąd. Sukces: `/bands/{id}#setlist-size`. Odmowa: `/bands/{id}?sizeError=…#setlist-size`. Brak sesji: `/auth/signin`. Nieznany błąd jest logowany, a użytkownik widzi `Could not save the setlist size`.

#### 2. Formularz ownera

**File**: `src/components/bands/SetlistSizeForm.tsx`

**Intent**: Zmieniać N przyciskami − / + i zapisywać osobnym „Save”.

**Contract**: Wyspa React z props `bandId`, `setlistSize`, `serverError`. Używa `Button`, `SubmitButton` i `ServerError`. Opis: „How many top-rated songs from each round make the setlist”. Przyciski 44 px mają nazwy „Fewer songs” i „More songs”, a zmiana liczby jest ogłaszana czytnikom ekranu. Liczba idzie w ukrytym polu `size`. − przy 1 i + przy 10 mają `aria-disabled` i nic nie robią, ale zachowują fokus klawiatury; wyglądają jak nieaktywne. „Save” jest nieaktywny przy liczbie równej zapisanej. − i + mają `type="button"`. Po wysłaniu „Save” pokazuje „Saving...”; strona przywrócona z pamięci przeglądarki (`pageshow` z `event.persisted`) przeładowuje się, bo jej zapisana liczba może być nieaktualna. Odmiana: „1 song”, „3 songs”.

#### 3. Karta i strona zespołu

**File**: `src/components/bands/SetlistSizeCard.astro`, `src/pages/bands/[id].astro`

**Intent**: Pokazać kartę między „Add a song” a „Invite link”, każdej roli w jej wersji.

**Contract**: Karta z nagłówkiem „Setlist size”: owner dostaje formularz, członek zdanie „Top 3 songs from each round make the setlist” (dla 1: „The top song from each round makes the setlist”). Kontener na stronie zespołu, a nie sama karta, ma `id="setlist-size"` i `scroll-mt` jak `#song-form`. Strona czyta `sizeError`, a karta pokazuje go obu rolom. Siatka od `lg`: `grid-rows-[auto_auto_1fr]`, pula zajmuje trzy wiersze, karta jest w drugim, zaproszenie w trzecim; komentarz przy siatce opisuje nowy układ. Od `lg` karta i zaproszenie leżą pod formularzem utworu w prawej kolumnie z odstępem jak między obecnymi kartami, także przy długiej puli. Na telefonie kolejność: pula, dodawanie, „Setlist size”, zaproszenie.

#### 4. Testy HTTP

**File**: `test/setlist-size-http.test.ts`, `package.json`, `vitest.config.ts`

**Intent**: Sprawdzić przekierowania, komunikaty i różnicę między rolami.

**Contract**: Owner zapisuje 5, a jego strona i strona członka pokazują 5. Członek nie widzi formularza, a jego `POST` jest odrzucony. Wartości `0`, `11`, `99999999999`, `2.5`, pusta i `abc` wracają z błędem zakresu w karcie „Setlist size”, a N się nie zmienia. Osoba spoza zespołu dostaje odmowę. Brak sesji prowadzi do logowania. Zły identyfikator zespołu nie ujawnia komunikatu bazy. Plik jest dopisany do `test:http` i `exclude`.

#### 5. Kitchen sink i dokumentacja

**File**: `src/pages/dev/dashboard-states.astro`, `scripts/check-dashboard-tokens.mjs`, `context/foundation/test-plan.md`, `context/foundation/roadmap.md`

**Intent**: Pokazać stany karty i przekazać decyzje do następnych przekrojów.

**Contract**: Kitchen sink pokazuje kartę ownera (domyślną, przy 1, przy 10, z błędem) i członka. Oba nowe komponenty są dopisane do listy plików w skanie kolorów. Plan testów wymienia nowe pliki w §4 i §6, bez zmiany ryzyk i bez oznaczania Risk #6 jako pokrytego. W roadmapie S-05 dostaje wymaganie: `set_setlist_size` odmawia zmiany, gdy trwa runda, a interfejs to pokazuje. S-07 dostaje regułę: setlista ma min(N, liczba utworów w rundzie).

### Success Criteria:

#### Automated Verification:

- Lint przechodzi: `npm run lint`
- Typy i build przechodzą: `npm run build`
- Testy danych przechodzą: `npm test`
- Testy HTTP przechodzą na świeżym preview: `npm run test:http`
- Smoke przechodzi: `BASE_URL=http://localhost:4321 npm run smoke`
- Skan kolorów obejmuje nowe komponenty i przechodzi: `node scripts/check-dashboard-tokens.mjs`

#### Manual Verification:

- Strona zespołu w 1440 i 375 px zgadza się z mockupem dla ownera i członka, także przy długiej puli; po błędzie karta pokazuje liczbę z bazy
- Owner zmienia liczbę i zapisuje ją samą klawiaturą, a po zapisie widzi kartę z nową liczbą
- Błąd z serwera pojawia się w karcie „Setlist size”, a nie w innej karcie
- Migracja weszła na hostowany Supabase przed wdrożeniem aplikacji, za osobną zgodą użytkownika

**Implementation Note**: Po tej fazie zatrzymaj się i poczekaj na potwierdzenie użytkownika.

---

## Testing Strategy

### Unit Tests:

- Osobnych testów jednostkowych nie ma: reguła żyje w bazie, więc sprawdzają ją testy danych.

### Integration Tests:

- `test/setlist-size.test.ts`: zakres, uprawnienia i RLS.
- `test/setlist-size-http.test.ts`: formularz, przekierowania i widok ról.

### Manual Testing Steps:

1. Jako owner zmień 3 na 5, zapisz i odśwież stronę.
2. Zejdź do 1 i wejdź na 10; sprawdź nieaktywne przyciski.
3. Jako członek otwórz ten sam zespół i sprawdź zdanie z liczbą.
4. Powtórz w 375 px.

## Performance Considerations

Brak. N przychodzi w zapytaniu, które strona już wykonuje.

## Migration Notes

Istniejące zespoły dostają 3 z wartości domyślnej. Kolejność wdrożenia: migracja, potem aplikacja. Starsza wersja aplikacji działa z nową kolumną, więc wycofanie samej aplikacji jest bezpieczne.

## References

- Zakres: `context/foundation/roadmap.md` (S-04), `context/foundation/prd.md` (FR-011, US-01)
- Zapis tylko dla ownera: `supabase/migrations/20261224120000_create_band_invites.sql`
- Endpoint i błędy: `src/pages/api/bands/[id]/songs.ts`
- Układ: `context/changes/owner-sets-setlist-size/mockup/setlist-size.png`
- Referencje z Mobbin: [Booking.com](https://mobbin.com/screens/4cb99863-fca3-449e-8a7d-5c4f70897a7e), [Churnkey](https://mobbin.com/screens/1da23f5f-324c-4a2f-afff-daa24d465e42), [Shangri-La Circle](https://mobbin.com/screens/d21be7b4-fcf6-4b74-9600-a4b29ab5fb31), [Cherrypick](https://mobbin.com/screens/0bb449a6-4beb-43c8-a000-b8b1710a51a0)

## Addendum po przeglądzie implementacji (2026-12-25)

Zmiany zamówione przez użytkownika po `reviews/impl-review.md`:

- Formularz zapisuje liczbę w tle (`fetch`) i strona się nie przeładowuje, bo powrót do `#setlist-size` przewijał ją po każdym zapisie. Wynik formularz odczytuje z adresu przekierowania, więc endpoint się nie zmienia. Po błędzie karta pokazuje komunikat i ostatnią zapisaną liczbę.
- Po zapisie owner widzi toast „Setlist size saved: 5 songs” (wersja B z mockupu: `bg-accent` z fioletową ramką, na dole na środku), który znika po 4 s. Wspólny komponent: `src/components/SavedToast.tsx` na `sonner` z rejestru shadcn, bez `next-themes`.
- Dodanie utworu działa tak samo (prośba użytkownika): zapis w tle, toast „Song added: {tytuł}”, puste pola i lista podmieniona na świeżą z odpowiedzi serwera, bez zmiany wysokości strony. Po odmowie wpisany tekst zostaje. Wspólny zapis: `src/lib/post-in-place.ts`; podmiana listy: `src/lib/refresh-song-pool.ts`. Usuwanie utworu i link zaproszenia bez zmian.
- Bez JavaScriptu karta ownera pokazuje zwykłe pole liczbowe zamiast przycisków − / +.
- Przeładowanie po powrocie z pamięci przeglądarki jest zbędne i usunięte: strona po zapisie ma aktualną liczbę.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza, serwis i testy danych

#### Automated

- [x] 1.1 Migracja wchodzi na lokalną bazę z istniejącymi zespołami: `npx supabase migration up` — 7557bd8
- [x] 1.2 Testy danych przechodzą: `npm test` — 7557bd8
- [x] 1.3 Lint przechodzi: `npm run lint` — 7557bd8
- [x] 1.4 Typy przechodzą: `npx astro check` — 7557bd8

#### Manual

- [x] 1.5 Zespół założony przed migracją ma w lokalnej bazie N = 3 — 7557bd8

### Phase 2: Karta na stronie zespołu

#### Automated

- [x] 2.1 Lint przechodzi: `npm run lint` — 61be764
- [x] 2.2 Typy i build przechodzą: `npm run build` — 61be764
- [x] 2.3 Testy danych przechodzą: `npm test` — 61be764
- [x] 2.4 Testy HTTP przechodzą na świeżym preview: `npm run test:http` — 61be764
- [x] 2.5 Smoke przechodzi: `BASE_URL=http://localhost:4321 npm run smoke` — 61be764
- [x] 2.6 Skan kolorów obejmuje nowe komponenty i przechodzi: `node scripts/check-dashboard-tokens.mjs` — 61be764

#### Manual

- [x] 2.7 Strona zespołu w 1440 i 375 px zgadza się z mockupem dla ownera i członka, także przy długiej puli; po błędzie karta pokazuje liczbę z bazy — 61be764
- [x] 2.8 Owner zmienia liczbę i zapisuje ją samą klawiaturą, a po zapisie widzi kartę z nową liczbą — 61be764
- [x] 2.9 Błąd z serwera pojawia się w karcie „Setlist size”, a nie w innej karcie — 61be764
- [ ] 2.10 Migracja weszła na hostowany Supabase przed wdrożeniem aplikacji, za osobną zgodą użytkownika
