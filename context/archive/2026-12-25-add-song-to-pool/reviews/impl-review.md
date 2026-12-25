<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Dodawanie utworów do puli

- **Plan**: context/changes/add-song-to-pool/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-25
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Automatyczne kryteria uruchomione ponownie po commitach: migracja, lint, build, 32 testy danych i 26 testów HTTP przechodzą. Ręczne punkty 2.5, 2.6, 3.4 i 3.5 potwierdził użytkownik.

## Findings

### F1 — Podwójne kliknięcie „Add song” pokazuje fałszywy błąd

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/AddSongForm.tsx (handleSubmit, SubmitButton)
- **Detail**: Formularz ma tekstowe `action`, więc `useFormStatus` nie zgłasza wysyłania i przycisk zostaje aktywny. Drugi POST trafia na indeks unikalności. Sprawdzone w przeglądarce: 5 z 5 podwójnych kliknięć wysłało dwa żądania i skończyło się komunikatem „This song is already in the pool”, choć utwór został dodany. Dane są poprawne.
- **Fix**: Po udanej walidacji ustawić `submitted`, przekazać je do `SubmitButton` jako `forcedPending` i zerować przy powrocie na stronę przyciskiem Wstecz.
- **Decision**: FIXED — 5 z 5 podwójnych kliknięć wysyła jedno żądanie; przycisk wraca po błędzie walidacji i po Wstecz

### F2 — Nieoczekiwane błędy bazy znikają bez śladu

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/bands/[id]/songs.ts, src/pages/api/bands/[id]/songs/remove.ts (catch)
- **Detail**: Komunikat spoza listy znanych jest zamieniany na ogólny, ale nic go nie loguje, a Sentry go nie widzi, bo wyjątek jest przechwycony. Przy braku migracji na hostowanej bazie każde dodanie kończyłoby się ogólnym błędem bez śladu przyczyny.
- **Fix**: W gałęzi nieznanego błędu wywołać `console.error` z błędem, bez wartości z formularza. Logi Workers są włączone w `wrangler.jsonc`.
- **Decision**: FIXED — `console.error` w obu endpointach; wpisy widoczne w logach serwera

### F3 — Lista utworów kończy się na limicie wierszy API

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/songs.ts (listSongs)
- **Detail**: `supabase/config.toml` ma `max_rows = 1000`, więc przy większej puli najstarsze utwory znikłyby z listy bez informacji. Plan wyklucza stronicowanie, a małe zespoły tego progu raczej nie osiągną.
- **Fix**: Bez zmian teraz. Losowanie w S-05 zrobić w SQL, a nie na wyniku `listSongs`.
- **Decision**: ACCEPTED — uwaga dla S-05 dopisana w roadmapie

### F4 — Członek może odczytać `added_by` bezpośrednio z API Supabase

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261225120000_create_songs.sql (songs_select_member)
- **Detail**: Aplikacja pokazuje tylko „Added by you”, ale RLS udostępnia członkom cały wiersz z identyfikatorem autora. Nie ma w nim e-maila ani nazwy, a osoby spoza zespołu nie widzą nic.
- **Fix**: Zaakceptować; decyzja z planu dotyczyła nieujawniania e-maili.
- **Decision**: ACCEPTED — plan chronił e-maile, a tych w wierszu nie ma

### F5 — Strona zespołu wymaga migracji przed wdrożeniem

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/bands/[id].astro (listSongs)
- **Detail**: Bez tabeli `songs` strona każdego istniejącego zespołu zwróci błąd 500. Plan wymaga tej kolejności, ale w repo nie ma kroku, który by jej pilnował.
- **Fix**: Wpisać do opisu PR, że migrację trzeba zastosować na hostowanym Supabase przed wdrożeniem.
- **Decision**: ACCEPTED — do opisu PR
