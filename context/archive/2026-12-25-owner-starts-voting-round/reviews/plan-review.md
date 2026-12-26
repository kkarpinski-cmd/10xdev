<!-- PLAN-REVIEW-REPORT -->

# Plan Review: Start rundy głosowania

- **Plan**: context/changes/owner-starts-voting-round/plan.md
- **Mode**: Deep
- **Date**: 2026-12-25
- **Verdict**: REVISE → SOUND po poprawkach
- **Findings**: 0 critical, 4 warnings, 2 observations

## Verdicts

| Dimension             | Verdict |
| --------------------- | ------- |
| End-State Alignment   | PASS    |
| Lean Execution        | PASS    |
| Architectural Fitness | WARNING |
| Blind Spots           | WARNING |
| Plan Completeness     | WARNING |

## Grounding

Grounding: ścieżki ✓, symbole ✓, brief↔plan ✓. Na lokalnej bazie, w wycofanych transakcjach: bez `on delete cascade` na `song_id` usunięcie zespołu kończy się błędem, a z nim przechodzi; `for no key update` nie wstrzymuje dodawania utworów, a `for update` wstrzymuje.

## Findings

### F1 — Start i anulowanie przez przeładowanie strony

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 2, pkt 1–2
- **Detail**: Zwykły formularz daje trzy błędy. (1) Drugie kliknięcie startu pokazuje błąd „A voting round is already on” mimo udanego startu, bo `SubmitButton` nie blokuje się przy zwykłym `POST` (`SubmitButton.tsx:22`). (2) `?roundError=` zostaje w adresie, więc po odświeżeniu stary błąd stoi obok aktywnego przycisku. (3) Przycisk „Wstecz” może przywrócić stronę sprzed startu lub anulowania.
- **Fix A ⭐ Recommended**: Start i anulowanie w tle przez istniejące `postInPlace`, z odświeżeniem części strony i toastem.
  - Strength: Usuwa wszystkie trzy problemy i działa jak zapis „Setlist size” i dodawanie utworu.
  - Tradeoff: Po podmianie paska trzeba ustawić fokus klawiatury.
  - Confidence: HIGH — ten sam mechanizm działa już w dwóch formularzach.
  - Blind spot: Safari nie było dotąd sprawdzane.
- **Fix B**: Zostawić przeładowanie i załatać osobno blokadę przycisku, czyszczenie adresu i powrót „Wstecz”.
  - Strength: Mniej podmieniania elementów strony.
  - Tradeoff: Trzy osobne poprawki i inne zachowanie niż w sąsiednich formularzach.
  - Confidence: MEDIUM — powrót z pamięci przeglądarki trudno sprawdzić automatycznie.
  - Blind spot: None significant.
- **Decision**: FIXED (Fix A)

### F2 — Niepełny opis odświeżania strony

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2, pkt 3
- **Detail**: Plan odświeża pulę i pasek, ale nie kartę „Setlist size”, więc runda uruchomiona w innej karcie zostawi edytowalny formularz pod paskiem „Voting round is on”. Nie mówi też, że skrypty trzeba uruchomić w obu miejscach; bez tego przyciski mogą być martwe (`refresh-song-pool.ts:23`).
- **Fix**: Jedna funkcja podmienia pasek i pulę przy jednym pomiarze wysokości i uruchamia skrypty w każdej podmienionej części; kartę „Setlist size” podmienia tylko wtedy, gdy zmieniła się blokada, żeby nie skasować niezapisanej liczby.
- **Decision**: FIXED

### F3 — SubmitButton nie da układu z mockupu

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architectural Fitness
- **Location**: Phase 2, pkt 2
- **Detail**: `SubmitButton` ma na stałe pełną szerokość (`form-button.ts:2`) i nie przyjmuje klas, a na mockupie przycisk od `lg` ma szerokość treści.
- **Fix**: Kontener paska ogranicza szerokość przycisku od `lg`; `SubmitButton` bez zmian.
- **Decision**: FIXED

### F4 — Nieopisane stany

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1, pkt 2; Phase 2, pkt 2–3
- **Detail**: Brakuje opisu: co widzi członek z błędem i bez rundy, że zablokowana karta ownera pokazuje błąd serwera, że zdanie o brakach nie może pojawić się dwa razy oraz co robi `countBandMembers`, gdy baza zwróci `null`.
- **Fix**: Członek widzi sam komunikat błędu; zablokowana karta pokazuje `ServerError`; błąd równy opisowi paska się nie powtarza; `countBandMembers` zwraca `number | null`.
- **Decision**: FIXED

### F5 — Czwarta kopia wzorca UUID

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architectural Fitness
- **Location**: Phase 2, pkt 1
- **Detail**: Ten sam wzorzec jest już w `songs.ts:12`, `invites.ts:4` i `[id].astro:18`, a anulowanie dodałoby czwarty.
- **Fix**: Jedna funkcja `isUuid` w `src/lib/uuid.ts`, używana we wszystkich czterech miejscach.
- **Decision**: FIXED

### F6 — Niezapisana liczba przepada przy starcie

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2, pkt 3
- **Detail**: Owner ustawia 5, nie klika „Save” i uruchamia rundę. Runda rusza z zapisaną liczbą 3.
- **Fix**: Toast po starcie podaje obowiązującą liczbę: „Voting round started: top 3 songs make the setlist”. Owner od razu widzi pomyłkę i może anulować.
- **Decision**: FIXED
