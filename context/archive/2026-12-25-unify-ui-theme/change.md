---
change_id: unify-ui-theme
title: Unify existing views under one JamSet theme
status: archived
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25T04:20:14Z
---

## Notes

Teraz widoki są trochę chaotyczne, niespójne, bez wyraźnego motywu przewodniego. Wdrożyć sensowny theme, zanim pójdziemy dalej (S-04–S-07), żeby kolejne zmiany opierały się na tym, co już jest. Docelowo będzie integracja ze Spotify, więc rozważyć oparcie apki na zielonym kolorze przewodnim. Lista widoków posłuży później do zaciągania inspiracji z Mobbina.

### Widoki do ujednolicenia

| # | Trasa | Plik | Stany | Stan obecny | Czego szukać w Mobbinie |
|---|-------|------|-------|-------------|-------------------------|
| 1 | `/` | `src/pages/index.astro`, `src/components/Welcome.astro`, `src/components/Topbar.astro` | wylogowany, zalogowany | cosmic; treść startera zamiast JamSet; tu trafia użytkownik po logowaniu. **Do usunięcia**, zostaje samo przekierowanie | nie dotyczy |
| 2 | `/auth/signin` | `src/pages/auth/signin.astro` | domyślny, błąd pola, błąd serwera, wysyłanie | cosmic + kontrolki na tokenach | sign in, dark |
| 3 | `/auth/signup` | `src/pages/auth/signup.astro` | jak wyżej + podpowiedź długości hasła | cosmic + kontrolki na tokenach | sign up, dark |
| 4 | `/auth/confirm-email` | `src/pages/auth/confirm-email.astro` | sprawdź skrzynkę, konto gotowe (dev) | cosmic, emoji jako ikona | check your email |
| 5 | `/dashboard` | `src/pages/dashboard.astro` | pusta lista, lista, błąd formularza | tokeny, neutralna szarość | groups / teams list, empty state |
| 6 | `/bands/[id]` | `src/pages/bands/[id].astro`, `src/components/bands/` | owner, member, pusta pula, pula z utworami, brak linku, link, błędy | mieszany: karta cosmic nad kartami na tokenach | playlist detail, add song, invite members |
| 7 | `/bands/[id]` → 404 | `src/pages/bands/[id].astro` | brak zespołu lub dostępu | sam tekst na tle cosmic, bez powrotu | not found, no access |
| 8 | `/invite/[token]` | `src/pages/invite/[token].astro` | zaproszenie, błąd, nieważny link (404) | tokeny, neutralna szarość | join group, accept invitation |

Pomocniczo: `src/pages/dev/dashboard-states.astro` (kitchen sink) aktualizować razem z komponentami.

### Decyzja: usuwamy ekran startowy Astro

Wejście na `/` nie pokazuje już przykładowego panelu startera:

- wylogowany trafia na `/auth/signin`,
- zalogowany trafia od razu na `/dashboard`.

Dotyczy też przekierowań na `/` po zalogowaniu (`src/pages/api/auth/signin.ts`) i wylogowaniu (`src/pages/api/auth/signout.ts`). `Welcome.astro` znika, a wylogowanie z `Topbar.astro` musi przejść do wspólnej powłoki, bo dziś jest dostępne tylko na `/`.

### Decyzja: pełnoprawne widoki desktopowe

Z aplikacji ma się wygodnie korzystać także na komputerze. Na desktopie nie zostawiamy typowo kartowo-mobilnego układu (jedna wąska kolumna kart na środku), tylko projektujemy układ wykorzystujący szerokość ekranu. Mobile zostaje wspierany.

- Dziś `/dashboard` i `/invite/[token]` mają `max-w-lg`, a `/bands/[id]` i ekrany auth `max-w-sm`, bez osobnego układu na większe ekrany.
- Najwięcej zyskają `/dashboard` i `/bands/[id]` (lista utworów, dodawanie, zaproszenie).
- Inspiracje z Mobbina zbieramy osobno dla web i mobile.
- Każdy widok sprawdzamy w 1440 px i 375 px.

### Elementy wspólne

- `src/layouts/Layout.astro`: brak wspólnej powłoki i nawigacji; `dark` ustawiany osobno w widokach; domyślny tytuł "10x Astro Starter".
- `src/components/Topbar.astro`: używany tylko na `/`, więc wylogowanie jest dostępne tylko tam.
- `src/components/Banner.astro`: kolory hex; tekst po polsku, reszta UI po angielsku.
- `src/components/auth/PasswordToggle.tsx`, podpowiedź w `SignUpForm.tsx`: literalne kolory.
- `FormField`, `ServerError`, `SubmitButton` są wspólne, ale leżą w `components/auth/`.
- `LibBadge.astro`: nieużywany.
- `bg-cosmic` w `src/styles/global.css`: do usunięcia po migracji widoków.

### Kolor: decyzja

Wybrany po obejrzeniu czterech wariantów: tylko ciemny motyw z głębokim fioletem (przyciski `#7a4bb5`, jasny ametyst `#b58af2` w linkach i fokusie). Zieleń odpada. Pełna tabela tokenów jest w `plan.md`.

- Polityka Spotify (VI.4) wymaga, by aplikacja była wizualnie odróżnialna od Spotify, także schematem kolorów: https://developer.spotify.com/policy
- Zielone logo Spotify tylko na czarnym lub białym tle, na innych logo monochromatyczne; okładek nie przycinać ani nie zakrywać: https://developer.spotify.com/documentation/design
- Integracja ze Spotify jest poza MVP (PRD, Non-Goals); ta zmiana jej nie buduje.

### Przyszłe widoki, które motyw ma udźwignąć

S-04 ustawienie liczby utworów; S-05 start rundy i powiadomienie w aplikacji; S-06 ocena 1–5 utwór po utworze; S-07 setlista z wynikiem. Tu tylko tokeny i wzorce, bez budowania tych widoków.

### Ograniczenia

- Testy zależą od tekstów i nagłówków, m.in. "Bands", "Sign in", "Not found", "You have no bands yet", "Invite not found", "Join band", oraz od linku "Dashboard" po zalogowaniu (`tests/e2e/auth.setup.ts`).
