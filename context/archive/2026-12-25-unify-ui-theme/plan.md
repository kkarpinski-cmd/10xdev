# Ujednolicenie UI pod jednym motywem JamSet: plan implementacji

## Overview

Wszystkie istniejące widoki przechodzą na jeden ciemny motyw JamSet (głęboki fiolet) i wspólną powłokę. Na komputerze dostają układ wykorzystujący szerokość ekranu, a nie wąską kolumnę kart. Znika ekran startowy Astro: `/` tylko przekierowuje.

## Current State Analysis

W aplikacji są dwa style naraz. `/`, ekrany auth i nagłówek zespołu używają stylu „cosmic” z literalnymi kolorami, a `/dashboard` i `/invite/[token]` neutralnych tokenów shadcn. `src/pages/bands/[id].astro` miesza oba.

Nie ma wspólnej powłoki. `src/layouts/Layout.astro` renderuje tylko baner i slot, a `dark` jest ustawiany osobno w widokach. `Topbar.astro`, jedyne miejsce z wylogowaniem, jest używany wyłącznie w `Welcome.astro`.

Widoki po zalogowaniu mają `max-w-lg` lub `max-w-sm` bez układu na większe ekrany.

## Desired End State

- Wylogowany wchodzi na `/` i widzi logowanie. Zalogowany trafia na `/dashboard`.
- Po zalogowaniu na każdej stronie aplikacji jest nawigacja: Dashboard, lista zespołów, adres e-mail i wylogowanie. Od `lg` to panel boczny, poniżej górny pasek z rozwijanym menu.
- `/dashboard` pokazuje siatkę zespołów z nazwą, rolą i datą. `/bands/[id]` pokazuje pulę w wierszach i kolumnę boczną z dodawaniem utworu i zaproszeniem.
- Logowanie, rejestracja, potwierdzenie i zaproszenie mają wspólny układ bez nawigacji aplikacji.
- W `src/**/*.astro` i `src/**/*.tsx` nie ma literalnych kolorów ani `bg-cosmic` (wyjątek: `text-white` w `ui/button.tsx` z rejestru shadcn).

### Key Discoveries:

- `src/pages/api/auth/signin.ts` i `signout.ts` przekierowują na `/`. Dokładnego `/` oczekują `test/helpers/http-session.ts:143` oraz `test/band-invite-http.test.ts:259,260,273`, a `scripts/smoke.mjs` oczekuje 200 na `/`.
- `test/band-invite-http.test.ts` (`expectBandRole`) bierze **pierwsze** `>Owner<` lub `>Member<` w HTML strony zespołu.
- `test/song-pool-http.test.ts:152` dzieli HTML po `Invite link</h2>`: nagłówek musi wystąpić dokładnie raz, a błąd utworu musi być przed nim.
- `addSongOverHttp` w tym samym pliku oczekuje dokładnie jednego `input name="songId"`, więc listy utworów nie wolno renderować dwa razy (osobno dla mobile i desktopu).
- Playwright w trybie strict szuka nagłówka „Bands”, linku „Dashboard” i tekstu „Not found”; dopasowuje fragment bez względu na wielkość liter.
- `listMyBands` (`src/lib/services/bands.ts:212`) zwraca już nazwę, rolę i datę. Nowe zapytania ani migracje nie są potrzebne.
- `FormField` ma `bg-input` i `border-input`, więc ramka zlewa się z tłem pola.

## What We're NOT Doing

- Tryb jasny i przełącznik motywu.
- Funkcje S-04–S-07: rundy, ocenianie, setlista, powiadomienia. Bez pustych miejsc „wkrótce”.
- Integracja ze Spotify, okładki i odtwarzacz.
- Zmiany w bazie, RLS i serwisach. Liczba utworów na liście zespołów odpada.
- Zamiana `window.confirm` na własne okna dialogowe.
- Rozróżnianie zespołów o tej samej nazwie, roli i dacie. Świadomie usuwamy ID i sekundy.
- Nowy krój pisma, logo, favicon i nazwa pakietu.
- Testy wizualne (`test-plan.md` §7).

## Implementation Approach

Najpierw tokeny i wspólne komponenty, potem powłoka, na końcu widoki. Dzięki temu każdy widok zmienia się raz. Całość idzie jednym PR z brancha `unify-ui-theme`, z commitem na fazę.

Motyw żyje w rolach shadcn, bez nowych nazw tokenów. Ciemny fiolet to `primary` (wypełnienia), a jasny ametyst to `accent-foreground` i `ring` (aktywna pozycja, linki, fokus).

| Rola w `.dark` | Wartość (hex) |
| --- | --- |
| `background` | `#0e0a13` |
| `card`, `popover`, `sidebar` | `#18121f` |
| `foreground` i `*-foreground` dla card, popover, sidebar, secondary | `#f6f1fa` |
| `primary` / `primary-foreground` | `#7a4bb5` / `#fcf9ff` |
| `accent` / `accent-foreground` | `#2a1a42` / `#b58af2` |
| `secondary`, `muted` | `#231a2d` |
| `muted-foreground` | `#a99fb4` |
| `border` / `input` | `#33283f` / `#4a3d59` |
| `ring` | `#b58af2` |
| `destructive` | `#ff6b6b` |

Role `sidebar-*` przyjmują wartości odpowiednich ról głównych. Zmierzone kontrasty: tekst na przycisku 5,8:1, jasny ametyst na `accent` 5,9:1, tekst pomocniczy na karcie 7,3:1, przycisk na karcie 3,1:1.

## Critical Implementation Details

- **Jasny ametyst, nie `primary`, w tekście.** `text-primary` na tle strony ma tylko 3,3:1. Linki używają `text-accent-foreground`; dotyczy to też wariantu `link` w `button.tsx`.
- **Role w nawigacji.** Panel i menu nie pokazują „Owner” ani „Member”, bo `expectBandRole` czyta pierwsze wystąpienie.
- **Nagłówki.** Etykieta „Bands” w nawigacji i tekst „You have no bands yet” nie są nagłówkami. Widoczny może być tylko jeden link „Dashboard” naraz, a logo ma dostępną nazwę „JamSet”.
- **Kolejność w DOM strony zespołu:** nagłówek, dodawanie utworu, pula, zaproszenie. Desktop przestawia je siatką CSS, a mobile zachowuje tę kolejność. Błąd utworu zostaje przed zaproszeniem i jest widoczny bez przewijania listy.

## Phase 1: Motyw i wspólne komponenty

### Overview

Jedno źródło kolorów i kontrolki, które z niego korzystają.

### Changes Required:

#### 1. Tokeny

**File**: `src/styles/global.css`

**Intent**: Wprowadzić głęboki fiolet jako motyw aplikacji.

**Contract**: Wartości `.dark` według tabeli wyżej, zapisane w `oklch` jak reszta pliku. `.dark` ustawia `color-scheme: dark`. `:root` zostaje nieużywanym domyślnym zestawem shadcn. `bg-cosmic` zostaje do fazy 5.

#### 2. Motyw w jednym miejscu

**File**: `src/layouts/Layout.astro`

**Intent**: Ustawić ciemny motyw raz dla całej aplikacji, także pod banerem i przy przewijaniu poza stronę.

**Contract**: `class="dark"` na `<html>`; domyślny tytuł `JamSet`. Lokalne `dark` w widokach znikają, gdy dany widok jest przebudowywany.

#### 3. Wspólne kontrolki

**File**: `src/components/forms/` (przeniesione z `src/components/auth/`: `FormField`, `ServerError`, `SubmitButton`, `PasswordToggle`)

**Intent**: Kontrolki używane w całej aplikacji nie powinny leżeć w `auth/`. Przy okazji tracą literalne kolory.

**Contract**: Te same eksporty i propsy, zaktualizowane importy. Pole ma tło `background` i ramkę `input`. `PasswordToggle` używa `muted-foreground` i ma widoczny fokus.

#### 4. Pozostałe literalne kolory

**File**: `src/components/auth/SignUpForm.tsx`, `src/components/ui/button.tsx`, `src/components/Banner.astro`, `src/lib/config-status.ts`

**Intent**: Usunąć kolory spoza motywu i jedyny polski tekst w angielskim UI.

**Contract**: Podpowiedź hasła używa `muted-foreground`, wariant `link` `accent-foreground`. Baner korzysta z roli `destructive` i traci nieużywane warianty; w `Layout.astro` i `config-status.ts` teksty są po angielsku.

#### 5. Podgląd stanów

**File**: `src/pages/dev/dashboard-states.astro`

**Intent**: Podgląd ma pokazywać nowe kontrolki od pierwszej fazy.

**Contract**: Zaktualizowane importy; siedem istniejących stanów zostaje.

### Success Criteria:

#### Automated Verification:

- Lint przechodzi: `npm run lint`
- Typy przechodzą: `npx astro check`
- Build przechodzi: `npm run build`
- Żaden import nie wskazuje na przeniesione pliki w `components/auth/`

#### Manual Verification:

- `/dev/dashboard-states` pokazuje kontrolki w nowym motywie w 1440 i 375 px, z widocznym fokusem i błędem
- Logowanie i rejestracja są czytelne mimo starego tła

**Implementation Note**: Po tej fazie i przejściu automatycznych kontroli zatrzymaj się na ręczne potwierdzenie.

---

## Phase 2: Powłoka i usunięcie startera

### Overview

Nawigacja na każdej stronie aplikacji i wejście prosto do logowania albo dashboardu.

### Changes Required:

#### 1. Powłoka aplikacji

**File**: `src/layouts/AppLayout.astro`, `src/components/AppNav.astro`

**Intent**: Dać stronom po zalogowaniu wspólną nawigację i szerokość.

**Contract**: `AppLayout` przyjmuje `title`, `bands` i opcjonalne `currentBandId`, a opakowuje `Layout`. `AppNav` pokazuje logo „JamSet” (link do `/dashboard`), „Dashboard”, zespoły, e-mail z `Astro.locals.user` i formularz `POST /api/auth/signout`. Aktywna pozycja ma `aria-current="page"`. Od `lg` stały panel, poniżej górny pasek z natywnym `<details>`, bez wyspy React. Długie nazwy zespołów są skracane, a długa lista przewija się w panelu. Bez zespołów pod etykietą „Bands” jest tekst „None yet”. Na telefonie otwarte menu wypełnia ekran pod paskiem, a konto jest na dole.

#### 2. Podłączenie stron

**File**: `src/pages/dashboard.astro`, `src/pages/bands/[id].astro`

**Intent**: Obie strony, także stan 404, dostają powłokę.

**Contract**: Strona sama wywołuje `listMyBands` i przekazuje wynik; dashboard nie pyta o zespoły drugi raz. Na stronie zespołu zapytania biegną równolegle, gdy nie zależą od siebie. Błąd `listMyBands` zachowuje się jak dziś na dashboardzie.

#### 3. Wejście na `/` i przekierowania

**File**: `src/pages/index.astro`, `src/pages/api/auth/signin.ts`, `src/pages/api/auth/signout.ts`

**Intent**: Usunąć ekran startowy Astro i zbędny przeskok przez `/`.

**Contract**: `/` odpowiada 302: z użytkownikiem na `/dashboard`, bez niego na `/auth/signin`. Logowanie bez zaproszenia prowadzi na `/dashboard`, a z zaproszeniem nadal na `/invite/{token}`. Wylogowanie prowadzi na `/auth/signin`. Usunięte: `Welcome.astro`, `Topbar.astro`, `ui/LibBadge.astro`.

#### 4. Testy przekierowań

**File**: `scripts/smoke.mjs`, `test/helpers/http-session.ts`, `test/band-invite-http.test.ts`

**Intent**: Testy mają opisywać nowe wejście do aplikacji.

**Contract**: Smoke: `/` bez sesji → 302 `/auth/signin`; nowy krok `/` z sesją → 302 `/dashboard`; logowanie → `/dashboard`; wylogowanie → `/auth/signin`. Testy HTTP zmieniają oczekiwane `/` na te same adresy. Asercje dotyczące zaproszeń zostają.

### Success Criteria:

#### Automated Verification:

- Lint, typy i build przechodzą: `npm run lint && npm run build`
- Smoke przechodzi na preview: `BASE_URL=http://localhost:4321 npm run smoke`
- Testy HTTP przechodzą na preview: `npm run test:http`
- Playwright przechodzi: `npx playwright test`

#### Manual Verification:

- Wejście na `/` prowadzi na logowanie albo dashboard, bez mignięcia startera
- Panel na komputerze i menu na telefonie pozwalają zmienić zespół i się wylogować, także z klawiatury

**Implementation Note**: Po tej fazie i przejściu automatycznych kontroli zatrzymaj się na ręczne potwierdzenie.

---

## Phase 3: Dashboard i strona zespołu

### Overview

Dwa główne widoki dostają układy na komputer i telefon.

### Changes Required:

#### 1. Dashboard

**File**: `src/pages/dashboard.astro`, `src/components/bands/BandCard.astro`

**Intent**: Pokazać zespoły w siatce i wygodnie zakładać nowe.

**Contract**: `BandCard` to link z nazwą, rolą („Owner” albo „Member”) i datą bez godziny i ID. Od `lg` siatka zespołów obok formularza, na telefonie jedna kolumna: lista, potem formularz. H1 to „Bands”, pusty stan „You have no bands yet” z drugim zdaniem „Create one here, or open an invite link from a bandmate.”

#### 2. Strona zespołu

**File**: `src/pages/bands/[id].astro`

**Intent**: Zastąpić trzy wąskie karty jednym widokiem roboczym.

**Contract**: Nagłówek z nazwą, rolą i datą. Od `lg` dwie kolumny: szeroka pula oraz wąska z dodawaniem utworu i, dla ownera, zaproszeniem. Kolejność DOM jak w Critical Implementation Details. Link „Dashboard” z karty znika, bo jest w nawigacji.

#### 3. Pula utworów

**File**: `src/components/bands/SongPool.astro`, `src/components/bands/AddSongCard.astro`

**Intent**: Rozdzielić listę od formularza, żeby trafiły do osobnych kolumn, i pokazać utwory w zwartych wierszach.

**Contract**: Jedna lista `<ul>`, której wiersze zmieniają układ w CSS. Od `lg` w jednej linii: tytuł, wykonawca, link, „Added by you” i usuwanie. Na telefonie tytuł nad wykonawcą. `AddSongCard` zawiera `AddSongForm` i błąd serwera. Teksty, etykiety dostępności i zachowanie formularzy bez zmian.

#### 4. Brak dostępu

**File**: `src/pages/bands/[id].astro`

**Intent**: Strona 404 zespołu ma wyjaśniać sytuację i dawać drogę powrotu.

**Contract**: Status 404, nagłówek „Not found” użyty raz, zdanie „This band doesn't exist, or you don't have access to it.” (nie zdradza, czy zespół istnieje) i link „Back to your bands”.

#### 5. Podgląd stanów

**File**: `src/pages/dev/dashboard-states.astro`

**Intent**: Podgląd używa tych samych komponentów co aplikacja.

**Contract**: `BandCard` zamiast skopiowanego kodu, plus pusta pula i pula z długim tytułem, utworem własnym i cudzym.

### Success Criteria:

#### Automated Verification:

- Lint, typy i build przechodzą: `npm run lint && npm run build`
- Testy danych przechodzą: `npm test`
- Testy HTTP przechodzą na preview: `npm run test:http`
- Playwright przechodzi: `npx playwright test`

#### Manual Verification:

- Dashboard sprawdzony w 1440 i 375 px: pusty, z zespołami i z błędem formularza
- Strona zespołu sprawdzona w 1440 i 375 px: owner i member, pusta i pełna pula, błąd utworu, zaproszenie przed utworzeniem linku i po nim
- Długie nazwy i linki nie powodują przewijania w poziomie
- Dodanie i usunięcie utworu oraz kopiowanie i zmiana linku działają jak wcześniej

**Implementation Note**: Po tej fazie i przejściu automatycznych kontroli zatrzymaj się na ręczne potwierdzenie.

---

## Phase 4: Logowanie, rejestracja, potwierdzenie, zaproszenie

### Overview

Cztery widoki z jednym zadaniem dostają wspólny układ bez nawigacji aplikacji.

### Changes Required:

#### 1. Układ skupiony

**File**: `src/layouts/FocusLayout.astro`

**Intent**: Zastąpić szklaną kartę układem, który wypełnia ekran komputera.

**Contract**: Od `lg` dwie części: panel marki z nazwą JamSet i jednym zdaniem („Build your next setlist together.”) oraz formularz bez karty, o szerokości do ok. 380 px. Poniżej `lg` nazwa nad formularzem.

#### 2. Ekrany konta

**File**: `src/pages/auth/signin.astro`, `src/pages/auth/signup.astro`, `src/pages/auth/confirm-email.astro`

**Intent**: Przenieść ekrany na nowy układ i usunąć gradienty oraz emoji.

**Contract**: H1 „Sign in” i „Sign up” bez zmian. Potwierdzenie używa ikon lucide (`MailCheck`, `CircleCheck`) i zachowuje obie wersje treści.

#### 3. Zaproszenie

**File**: `src/pages/invite/[token].astro`

**Intent**: Jeden komunikat i jeden główny przycisk.

**Contract**: Nazwa zespołu, „Join band” i drugorzędny link „Dashboard”. Nieważny link zachowuje 404 i „Invite not found”. Samo otwarcie strony niczego nie zapisuje.

### Success Criteria:

#### Automated Verification:

- Lint, typy i build przechodzą: `npm run lint && npm run build`
- Testy HTTP przechodzą na preview: `npm run test:http`
- Playwright przechodzi: `npx playwright test`

#### Manual Verification:

- Logowanie i rejestracja sprawdzone w 1440 i 375 px: domyślne, z błędem pola, z błędem serwera i podpowiedzią hasła
- Potwierdzenie oraz ważne i nieważne zaproszenie sprawdzone w 1440 i 375 px

**Implementation Note**: Po tej fazie i przejściu automatycznych kontroli zatrzymaj się na ręczne potwierdzenie.

---

## Phase 5: Sprzątanie i kontrola końcowa

### Overview

Usunąć resztki starego stylu i zostawić zasady dla kolejnych zmian.

### Changes Required:

#### 1. Resztki stylu

**File**: `src/styles/global.css` oraz widoki

**Intent**: Nie zostawić drugiego stylu, do którego można wrócić przez pomyłkę.

**Contract**: Usunięte `bg-cosmic`, lokalne klasy `dark` i nieużywane komponenty.

#### 2. Zasady

**File**: `AGENTS.md`

**Intent**: S-04–S-07 mają zaczynać od gotowych wzorców.

**Contract**: Sekcja `## UI` dopisuje: aplikacja jest tylko ciemna; `primary` do wypełnień, `accent-foreground` do linków i aktywnych pozycji; strony po zalogowaniu używają `AppLayout`, a strony z jednym zadaniem `FocusLayout`; wspólne pola są w `src/components/forms/`; każdy widok ma układ od `lg` i jest sprawdzany w 1440 i 375 px.

### Success Criteria:

#### Automated Verification:

- Skan kolorów nic nie zwraca: `grep -rnE "bg-cosmic|(bg|text|border|from|via|to|ring)-(white|black|(slate|gray|zinc|neutral|red|amber|green|blue|indigo|purple|pink)-[0-9]+)|#[0-9a-fA-F]{6}" src --include='*.astro' --include='*.tsx' | grep -v 'ui/button.tsx'`
- `bg-cosmic` nie występuje w `src/`
- Pełny zestaw przechodzi: `npm run lint`, `npm run build`, `npm test`, `npm run smoke`, `npm run test:http`, `npx playwright test`

#### Manual Verification:

- Wszystkie widoki obejrzane kolejno w 1440 i 375 px wyglądają jak jedna aplikacja
- Pełna ścieżka działa: rejestracja, logowanie, zespół, utwór, zaproszenie drugiej osoby, wylogowanie

**Implementation Note**: Po tej fazie zmiana jest gotowa do przeglądu implementacji i archiwizacji przed merge.

---

## Testing Strategy

### Unit Tests:

- Bez nowych. Zmiana nie dodaje reguł biznesowych.

### Integration Tests:

- Smoke i testy HTTP opisują nowe przekierowania, w tym `/` z sesją i bez niej.
- Istniejące testy zaproszeń, puli i prywatności przechodzą bez osłabiania asercji.

### Manual Testing Steps:

1. Otwórz link zaproszenia bez sesji, zaloguj się i sprawdź, że wracasz na zaproszenie, a nie na dashboard.
2. Dodaj duplikat utworu na telefonie i sprawdź, że błąd widać bez przewijania listy.
3. Przejdź całą nawigację klawiaturą w 1440 i 375 px.

## Performance Considerations

Strona zespołu wykonuje jedno zapytanie więcej (`listMyBands`), dlatego niezależne zapytania biegną równolegle. Nawigacja nie dodaje JavaScriptu.

## Migration Notes

Bez migracji danych. Wycofanie to revert PR.

## Odstępstwa od planu

Decyzje podjęte w trakcie wdrożenia. Gdzie przeczą wcześniejszym sekcjom, obowiązuje ta lista.

- **Kolejność na stronie zespołu (użytkownik, faza 3):** nagłówek, pula, dodawanie utworu, zaproszenie. Błąd dodawania przenosi do formularza przez `#song-form`.
- **Przycisk „Add a song” (użytkownik, faza 3):** poniżej `lg`, przy niepustej puli, obok nagłówka „Song pool”. Ma 36 px, żeby nie dotykał linii pod nagłówkiem.
- **Kontrolki 44 px (użytkownik, faza 5):** pola i przyciski formularzy w całej aplikacji (`src/components/forms/form-button.ts`). „Remove” w wierszu puli zostaje zwarte.
- **Mobbin (użytkownik, faza 1):** zasada o referencjach i akceptacji układu przed nowym widokiem w `AGENTS.md`.
- **`/` jako `src/pages/index.ts`:** `Astro.redirect()` na najwyższym poziomie `.astro` wywraca regułę lintu `no-misused-promises`.
- **Progi szerokości:** wiersz puli jest w jednej linii od ok. 1256 px, a dwie kolumny zespołów od 1280 px; między `lg` a tymi progami brakuje na to miejsca.
- **Ramki pól (użytkownik, po przeglądzie):** `input` to `#6f5f82` zamiast `#4a3d59`, czyli 3,17:1 na karcie (WCAG 1.4.11).
- **Po przeglądzie:** błąd bazy zostawia nawigację i pokazuje „Try again”; błąd usuwania ma własny parametr `removeError` i stoi nad listą; menu zamyka się klawiszem Escape i po powrocie; niepoprawne id zespołu daje 404.

## References

- Zmiana i lista widoków: `context/changes/unify-ui-theme/change.md`
- Podgląd motywu (prywatny, wariant „Głęboki fiolet”): https://claude.ai/artifact/CUAKBoJEuA6vHcnasaeJRb
- Podgląd koloru detali (prywatny, wariant „Jasny ametyst”): https://claude.ai/artifact/E35HDiokM5TE3PmWbgnD75
- Zaakceptowane układy widoków (prywatne): https://claude.ai/artifact/FN1cMpf3H5ar5mgcNrMVrD
- Strona zespołu: TIDAL https://mobbin.com/screens/b013a78e-2ce2-4ddd-a70b-3f09261052ff, Record Club https://mobbin.com/screens/f11bf017-f7b6-4255-ae42-b1251896459b
- Panel i dashboard: Gumloop https://mobbin.com/screens/e5c5297e-683d-4257-b533-62cc364bc55d
- Logowanie: Neon https://mobbin.com/screens/d5e839b2-2efa-4df7-a798-5c571b544790, Better Stack https://mobbin.com/screens/0c7a26d6-db6b-433c-bd7c-eec3f2c16762
- Zaproszenie: Jitter https://mobbin.com/screens/3b36a91c-c4b4-48b7-acb8-e2ac060a670f
- Mobile: Spotify Jam https://mobbin.com/screens/438ac8ae-b4cc-4c9e-bfe1-d01c2dd67089
- Wcześniejszy kontrakt dashboardu: `context/archive/2026-10-17-dashboard-design-contract/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Motyw i wspólne komponenty

#### Automated

- [x] 1.1 Lint przechodzi — 00d2d7e
- [x] 1.2 Typy przechodzą — 00d2d7e
- [x] 1.3 Build przechodzi — 00d2d7e
- [x] 1.4 Żaden import nie wskazuje na przeniesione pliki w `components/auth/` — 00d2d7e

#### Manual

- [x] 1.5 `/dev/dashboard-states` pokazuje kontrolki w nowym motywie w 1440 i 375 px, z widocznym fokusem i błędem — 00d2d7e
- [x] 1.6 Logowanie i rejestracja są czytelne mimo starego tła — 00d2d7e

### Phase 2: Powłoka i usunięcie startera

#### Automated

- [x] 2.1 Lint, typy i build przechodzą — 23b8931
- [x] 2.2 Smoke przechodzi na preview — 23b8931
- [x] 2.3 Testy HTTP przechodzą na preview — 23b8931
- [x] 2.4 Playwright przechodzi — 23b8931

#### Manual

- [x] 2.5 Wejście na `/` prowadzi na logowanie albo dashboard, bez mignięcia startera — 23b8931
- [x] 2.6 Panel na komputerze i menu na telefonie pozwalają zmienić zespół i się wylogować, także z klawiatury — 23b8931

### Phase 3: Dashboard i strona zespołu

#### Automated

- [x] 3.1 Lint, typy i build przechodzą — a1a63e0
- [x] 3.2 Testy danych przechodzą — a1a63e0
- [x] 3.3 Testy HTTP przechodzą na preview — a1a63e0
- [x] 3.4 Playwright przechodzi — a1a63e0

#### Manual

- [x] 3.5 Dashboard sprawdzony w 1440 i 375 px: pusty, z zespołami i z błędem formularza — a1a63e0
- [x] 3.6 Strona zespołu sprawdzona w 1440 i 375 px: owner i member, pusta i pełna pula, błąd utworu, zaproszenie przed utworzeniem linku i po nim — a1a63e0
- [x] 3.7 Długie nazwy i linki nie powodują przewijania w poziomie — a1a63e0
- [x] 3.8 Dodanie i usunięcie utworu oraz kopiowanie i zmiana linku działają jak wcześniej — a1a63e0

### Phase 4: Logowanie, rejestracja, potwierdzenie, zaproszenie

#### Automated

- [x] 4.1 Lint, typy i build przechodzą — 0239451
- [x] 4.2 Testy HTTP przechodzą na preview — 0239451
- [x] 4.3 Playwright przechodzi — 0239451

#### Manual

- [x] 4.4 Logowanie i rejestracja sprawdzone w 1440 i 375 px: domyślne, z błędem pola, z błędem serwera i podpowiedzią hasła — 0239451
- [x] 4.5 Potwierdzenie oraz ważne i nieważne zaproszenie sprawdzone w 1440 i 375 px — 0239451

### Phase 5: Sprzątanie i kontrola końcowa

#### Automated

- [x] 5.1 Skan kolorów nic nie zwraca — da2343b
- [x] 5.2 `bg-cosmic` nie występuje w `src/` — da2343b
- [x] 5.3 Pełny zestaw przechodzi — da2343b

#### Manual

- [x] 5.4 Wszystkie widoki obejrzane kolejno w 1440 i 375 px wyglądają jak jedna aplikacja — da2343b
- [x] 5.5 Pełna ścieżka działa: rejestracja, logowanie, zespół, utwór, zaproszenie drugiej osoby, wylogowanie — da2343b
