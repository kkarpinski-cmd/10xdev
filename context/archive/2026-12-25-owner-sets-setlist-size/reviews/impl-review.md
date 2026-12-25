<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Liczba utworów na setliście

- **Plan**: context/changes/owner-sets-setlist-size/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2
- **Date**: 2026-12-25
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Success criteria

Uruchomione ponownie na `61be764`: lint, `astro check`, build, skan kolorów, smoke i testy HTTP (31/31) przeszły. Testy danych: 38/38 osobno; w przebiegu równoległym z resztą dwa stare testy przekroczyły limit 5 s (F3). Krok 2.10 (migracja na hostowanym Supabase) czeka na osobną zgodę; wdrożenie aplikacji przed nim da 503 na stronach zespołów.

## Findings

### F1 — Powrót przyciskiem Wstecz czyści formularz utworu

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/SetlistSizeForm.tsx:24
- **Detail**: Karta przeładowuje całą stronę przy każdym powrocie z pamięci przeglądarki, więc owner może stracić tekst wpisany w „Add a song”, np. po odrzuconym duplikacie. Wniosek z kodu, nieodtworzony w przeglądarce.
- **Fix**: Przeładować tylko wtedy, gdy wcześniej wysłano formularz liczby utworów.
- **Decision**: FIXED: przeładowanie tylko po wysłaniu formularza; sprawdzone w przeglądarce

### F2 — Test błędu sprawdza dane, a nie widoczny tekst

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: test/setlist-size-http.test.ts:130
- **Detail**: Komunikat jest też w atrybucie `props` wyspy, więc test przejdzie, nawet gdy formularz przestanie pokazywać błąd.
- **Fix**: Sprawdzać `visibleText(sizeCard)`.
- **Decision**: FIXED

### F3 — Dwa starsze testy są wrażliwe na obciążenie

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: test/own-band-read.test.ts:19, test/rejected-band-write.test.ts:52
- **Detail**: Mają domyślny limit 5 s, a nowsze pliki 30 s. Problem sprzed tej zmiany.
- **Fix**: Ustawić w obu plikach limit 30 s, jak w sąsiednich.
- **Decision**: FIXED

### F4 — Bez JavaScriptu nie da się zmienić liczby

- **Severity**: OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/SetlistSizeForm.tsx:84
- **Detail**: „Save” jest nieaktywny, dopóki liczba się nie zmieni, a − i + wymagają JavaScriptu.
- **Fix**: Zaakceptować; pole natywne zmieniłoby zatwierdzony układ.
- **Decision**: FIXED: bez JavaScriptu karta pokazuje pole liczbowe

### F5 — Brak potwierdzenia zapisu

- **Severity**: OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/bands/[id]/setlist-size.ts:48
- **Detail**: Po zapisie strona wraca do karty z nową liczbą, ale bez komunikatu, także dla czytnika ekranu. Tak samo działają pozostałe formularze.
- **Fix**: Zostawić; jeśli dodawać, to we wszystkich formularzach w osobnej zmianie.
- **Decision**: FIXED: toast po zapisie, wersja B wybrana przez użytkownika; pozostałe formularze bez zmian
