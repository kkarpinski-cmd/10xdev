<!-- PLAN-REVIEW-REPORT -->

# Plan Review: Liczba utworów na setliście

- **Plan**: context/changes/owner-sets-setlist-size/plan.md
- **Mode**: Deep
- **Date**: 2026-12-25
- **Verdict**: REVISE → SOUND po poprawkach
- **Findings**: 0 critical, 5 warnings, 3 observations

## Verdicts

Stan przed poprawkami.

| Dimension             | Verdict |
| --------------------- | ------- |
| End-State Alignment   | PASS    |
| Lean Execution        | PASS    |
| Architectural Fitness | WARNING |
| Blind Spots           | WARNING |
| Plan Completeness     | WARNING |

## Grounding

10/10 ścieżek ✓, symbole ✓, brief↔plan ✓. Przegląd samego kodu: układ, fokus i bfcache nie były sprawdzone w przeglądarce.

## Findings

### F1 — Powrót przyciskiem Wstecz blokuje poprawny zapis

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2, formularz
- **Detail**: Strona z bfcache porównuje liczbę z nieaktualną wartością zapisaną.
- **Fix**: Przeładować stronę przywróconą z pamięci przeglądarki.
- **Decision**: FIXED

### F2 — Stan po błędzie różni się od mockupu

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Completeness
- **Location**: Phase 2, formularz
- **Detail**: Mockup pokazuje wybraną liczbę, plan liczbę z bazy.
- **Fix**: Zostaje liczba z bazy; różnica zapisana w planie (decyzja użytkownika).
- **Decision**: FIXED

### F3 — Bardzo duża liczba daje ogólny błąd

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2, endpoint
- **Detail**: `99999999999` przepełnia `integer`, zanim funkcja sprawdzi zakres.
- **Fix**: Endpoint sprawdza zakres 1–10; nowy przypadek HTTP.
- **Decision**: FIXED

### F4 — Odmowa dla `null` bez testu

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1, migracja
- **Detail**: Porównanie z `null` w PL/pgSQL niczego nie odrzuca.
- **Fix**: Jawny warunek i test przez `rpc`.
- **Decision**: FIXED

### F5 — Roadmapa nie zna zależności S-05 od S-04

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architectural Fitness
- **Location**: context/foundation/roadmap.md
- **Detail**: S-05 zmieni `set_setlist_size`, a roadmapa opisuje oba przekroje jako równoległe.
- **Fix**: S-04 jest warunkiem wstępnym S-05.
- **Decision**: FIXED

### F6 — Skan kolorów pomija nowe pliki

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2, dokumentacja
- **Detail**: `scripts/check-dashboard-tokens.mjs` ma stałą listę plików.
- **Fix**: Dopisać komponenty i uruchomić skan.
- **Decision**: FIXED

### F7 — Utrata fokusu na granicy zakresu

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2, formularz
- **Detail**: Natywnie wyłączony przycisk może zgubić fokus klawiatury.
- **Fix**: `aria-disabled` zamiast `disabled`.
- **Decision**: FIXED

### F8 — Niedopowiedzenia w kontrakcie

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2
- **Detail**: Brak wierszy siatki, miejsca `id`, widoczności błędu dla członka i kroku migracji na hostowanej bazie.
- **Fix**: Doprecyzowane w planie; migracja dodana do Progress.
- **Decision**: FIXED
