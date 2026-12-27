<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Setlista na próbę po głosach

- **Plan**: context/changes/rehearsal-setlist-from-votes/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-27
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings, 4 observations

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

Bramki uruchomiono na kodzie fazy 3 przed commitem `01a93fc`; od tego czasu zmieniły się tylko dokumenty zmiany. Nie powtarzano ich w ramach przeglądu.

- `npm test` 88/88, `npm run test:http` 54/54, `npm run smoke`, `npm run lint`, `npm run build` z `astro check` i skrypt tokenów przechodzą.
- `npx supabase db reset` przeszedł w fazie 1. Migracja nie zmieniła się od `bb13e06`.
- Punkty ręczne sprawdzono w przeglądarce i potwierdził je użytkownik.

Drobne różnice bez ustalenia: wiersz setlisty jest jedną linią dopiero, gdy kolumna jest dość szeroka (tak samo jak w puli), a ekran wyniku jest osobnym plikiem `SetlistReady.tsx`.

## Findings

### F1 — Ocena kończąca rundę może wyprzedzić nowszą poprawkę

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/rate-songs-state.ts:76
- **Detail**: `enqueue` rozpoznaje ocenę kończącą tylko po `completingSongId`. Po nieudanym zapisie dwa utwory mogą być naraz bez zapisanej oceny. Sekwencja: oceń A, zmień C, oceń B, zapis A się nie udaje, oceń A ponownie, C się zapisuje, zmień D. Kolejka to wtedy A, B, D (potwierdzone uruchomieniem). B kończy rundę, a poprawka D przepada. Plan mówi, że poprawki sprzed wysłania trafiają do setlisty.
- **Fix**: Stawiać nową ocenę przed każdą niewysłaną oceną utworu, który nie ma jeszcze zapisanej oceny, i dodać test tej sekwencji.
- **Decision**: FIXED

### F2 — Nieudana poprawka ginie bez komunikatu

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/RateSongs.tsx:118
- **Detail**: Ktoś poprawia utwór C i ocenia ostatni brakujący. Zapis C się nie udaje, a ostatnia ocena kończy rundę. Setlista liczy starą ocenę C, a ekran „The setlist is ready” nic o tym nie mówi, choć błąd jest w stanie (potwierdzone uruchomieniem). Plan nie opisuje tego przypadku.
- **Fix**: Na ekranie wyniku pokazać zdanie, że części zmian nie udało się zapisać przed końcem rundy.
  - Strength: Osoba wie, dlaczego wynik różni się od jej ocen; informacja już jest w stanie ekranu.
  - Tradeoff: Nowe zdanie w interfejsie, którego nie ma na makiecie. Oceny i tak nie da się już poprawić.
  - Confidence: HIGH — mała zmiana w jednym komponencie.
  - Blind spot: Przy zerwanym połączeniu serwer mógł zapisać poprawkę mimo błędu, więc zdanie nie może twierdzić na pewno, że przepadła.
- **Decision**: FIXED

### F3 — Fokus ginie, gdy runda skończyła się przed kliknięciem członka

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/change-voting-round.ts:39
- **Detail**: Członek naciska „Vote in this round” lub „I'm not voting”, gdy runda już się skończyła. Członek bez rundy nie ma nagłówka paska, więc `focus()` nic nie robi, a klawiatura zaczyna od góry strony. Kod jest starszy, ale rundy kończą się teraz same, więc przypadek będzie częstszy.
- **Fix**: Gdy nie ma nagłówka paska, przenieść fokus na nagłówek setlisty.
- **Decision**: FIXED

### F4 — Głos oddany w trakcie migracji może zostawić kompletną rundę otwartą

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20270101120000_create_setlists.sql:331
- **Detail**: Wywołanie starej funkcji, które czeka na blokadę podczas migracji, dokończy się starym kodem i nie zamknie rundy. Okno trwa tyle, co migracja. Wynika to z działania PostgreSQL, nie odtworzono tego. Zmiana dowolnej oceny przez głosującego zamyka taką rundę.
- **Fix**: Dopisać do Migration Notes, żeby po migracji sprawdzić, czy nie została kompletna otwarta runda.
- **Decision**: SKIPPED (decyzja użytkownika)

### F5 — Brak testu bezpośredniego dodania i zmiany wiersza `setlists`

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: test/setlist.test.ts:213
- **Detail**: Test próbuje wszystkich zapisów w `setlist_songs`, ale w `setlists` tylko usuwania. Reguły blokujące istnieją, lecz ich późniejsze poluzowanie przeszłoby przez testy.
- **Fix**: Dodać próbę insert i update w `setlists`.
- **Decision**: FIXED

### F6 — Plan testów nadal pokazuje reguły setlisty jako nierozpoczęte

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: context/foundation/test-plan.md:78
- **Detail**: §3 faza 3 ma status „not started”, choć §6 opisuje te testy jako gotowe. Akapit pod tabelą mówi, że rundy są dopiero proponowane, a §8 nie ma wpisu z 2026-12-27. `/10x-test-plan` uznałby tę fazę za pracę do zrobienia.
- **Fix**: Oznaczyć fazę 3 jako `complete` z odesłaniem do zmian, w których powstały testy, poprawić akapit i dopisać wpis w §8.
- **Decision**: FIXED
