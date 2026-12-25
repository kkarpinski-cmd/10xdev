# Ujednolicenie UI pod jednym motywem JamSet: brief

> Full plan: `context/changes/unify-ui-theme/plan.md`

## What & Why

Widoki JamSet mają dziś dwa różne style i układ typowo mobilny. Wprowadzamy jeden motyw, wspólną nawigację i układy na komputer, zanim S-04–S-07 dołożą kolejne ekrany.

## Starting Point

Styl „cosmic” ze startera miesza się z neutralnymi tokenami shadcn. Nie ma wspólnej nawigacji, wylogować można się tylko ze strony startowej Astro, a widoki to jedna wąska kolumna.

## Desired End State

Wejście na aplikację prowadzi na logowanie albo dashboard. Po zalogowaniu zespoły są zawsze w panelu bocznym, a strona zespołu pokazuje pulę, dodawanie i zaproszenie obok siebie. Na telefonie te same funkcje są w jednej kolumnie.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Motyw | Tylko ciemny, głęboki fiolet | Wyraźnie różni się od Spotify i nie zlewa się z błędami. |
| Dwa odcienie | Ametyst do wypełnień, jasny ametyst do linków i fokusu | Ciemny fiolet jako tekst byłby nieczytelny. |
| Nawigacja | Panel boczny, na telefonie pasek z menu | Szybkie przełączanie zespołów na komputerze. |
| Strona zespołu | Pula i kolumna boczna | Wszystko widać naraz, a runda i setlista będą miały miejsce. |
| Lista zespołów | Nazwa, rola, data | ID i sekundy nic nie mówią muzykowi. |
| Strona `/` | Samo przekierowanie | Ekran startera nie jest częścią produktu. |
| Inspiracje | Mobbin przed planem | Plan opisuje konkretne układy. |
| Dostarczenie | Jeden PR, commit na fazę | Produkcja nie pokazuje dwóch stylów naraz. |

## Scope

**In scope:**

- Tokeny, wspólne kontrolki i nawigacja
- Dashboard, strona zespołu i jej 404
- Logowanie, rejestracja, potwierdzenie, zaproszenie
- Przekierowania z `/` i testy, które od nich zależą

**Out of scope:**

- Tryb jasny, nowy krój pisma, logo i favicon
- Funkcje S-04–S-07 i integracja ze Spotify
- Zmiany w bazie i własne okna potwierdzeń

## Architecture / Approach

Kolory żyją w rolach shadcn w `global.css`, a `dark` jest ustawiony raz na `<html>`. Strony po zalogowaniu używają `AppLayout` z nawigacją, a strony z jednym zadaniem `FocusLayout`. Wspólne pola przechodzą do `src/components/forms/`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Motyw i wspólne komponenty | Nowe tokeny i kontrolki | Nieczytelne kontrolki na starym tle auth |
| 2. Powłoka i usunięcie startera | Nawigacja i przekierowania | Zgubienie powrotu do zaproszenia po logowaniu |
| 3. Dashboard i strona zespołu | Układy na komputer i telefon | Testy czytają kolejność i liczbę elementów w HTML |
| 4. Ekrany z jednym zadaniem | Wspólny układ logowania i zaproszeń | Zmiana tekstów, od których zależą testy |
| 5. Sprzątanie i kontrola | Brak starego stylu, zasady w `AGENTS.md` | Przeoczony stan widoku |

**Prerequisites:** lokalny Supabase, `.env` z danymi dla testów, w tym `E2E_USERNAME` i `E2E_PASSWORD`.
**Estimated effort:** średnia zmiana, 5 faz.

## Open Risks & Assumptions

- Na telefonie pula stoi nad formularzem utworu (decyzja po obejrzeniu fazy 3). Po błędzie serwera strona przewija się do formularza.
- Logowanie na komputerze dostaje panel marki obok formularza. Makieta pokazywała sam wyśrodkowany formularz.
- Dwa zespoły o tej samej nazwie, roli i dacie będą wyglądały tak samo.
- Przycisk główny ma kontrast 3,1:1 z kartą, blisko zalecanego minimum 3:1.

## Success Criteria (Summary)

- Każdy widok wygląda jak część tej samej aplikacji w 1440 i 375 px.
- Na komputerze da się przejść między zespołami, dodać utwór i skopiować zaproszenie bez zbędnego przewijania.
- Zaproszenia, prywatność zespołów i pula działają jak wcześniej, a wszystkie testy przechodzą.
