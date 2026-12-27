<!-- PLAN-REVIEW-REPORT -->

# Plan Review: Setlista na próbę po głosach

- **Plan**: `context/changes/rehearsal-setlist-from-votes/plan.md`
- **Mode**: Deep
- **Date**: 2026-12-27
- **Verdict**: SOUND po poprawkach (pierwotnie REVISE)
- **Findings**: 0 critical, 5 warnings, 4 observations

## Verdicts

| Dimension             | Verdict |
| --------------------- | ------- |
| End-State Alignment   | PASS    |
| Lean Execution        | PASS    |
| Architectural Fitness | PASS    |
| Blind Spots           | WARNING |
| Plan Completeness     | WARNING |

## Grounding

Grounding: 18/18 paths ✓, brief↔plan ✓, Progress↔Phase ✓. Twierdzenia o kodzie sprawdził niezależny agent przez lekturę; SQL, testów i przeglądarki nie uruchamiano.

## Findings

### F1 — Poprawka zrobiona przed wysłaniem ostatniej oceny może przepaść

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 3, punkt 1
- **Detail**: Oceny czekają w kolejce i są wysyłane po kolei (`src/lib/rate-songs-state.ts`, akcja `rate`). Przy wolnym łączu ktoś klika 2, zmienia na 5, a dwójka wysyła się pierwsza, kończy rundę i trafia do setlisty. Piątka jest odrzucana.
- **Fix**: Nowa ocena zastępuje niewysłaną ocenę tego samego utworu, a ocena kończąca komplet czeka na końcu kolejki. Testy obu przypadków.
  - Strength: Setlista używa tego, co osoba widziała na ekranie.
  - Tradeoff: Niewielka zmiana logiki kolejki.
  - Confidence: HIGH — kolejka jest czystą funkcją z testami.
  - Blind spot: Poprawka zrobiona już podczas wysyłania ostatniej oceny nadal przepada.
- **Decision**: FIXED — poprawka w planie

### F2 — Pytanie o zakończenie rundy opiera się na nieświeżej stronie

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 3, punkt 2
- **Detail**: Strona nie odświeża się sama. Gdy w międzyczasie skończy ktoś inny, „I'm not voting” zakończy rundę bez pytania, a owner przeczyta nieprawdziwe „They can come back until it ends”.
- **Fix**: Zawsze pytać, także przy „I'm not voting”, i w zwykłych pytaniach dodać „If everyone else has voted, the round ends now.”
  - Strength: Prawdziwe niezależnie od wieku strony.
  - Tradeoff: Jedno dodatkowe kliknięcie przy każdym wypisaniu się z rundy.
  - Confidence: HIGH — zmienia tylko teksty i warunek pytania.
  - Blind spot: None significant.
- **Decision**: FIXED — poprawka w planie

### F3 — Po pominięciu setlista może być poza ekranem telefonu

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 3, punkt 2
- **Detail**: `changeVotingRound` ustawia fokus z `preventScroll`. Osoba przewinięta do swojego wiersza na liście może nie zobaczyć nagłówka setlisty.
- **Fix**: Gdy runda właśnie się skończyła, fokus idzie na nagłówek setlisty dla obu ról i strona do niego przewija. Ręczny krok 3.6 obejmuje 375 px po przewinięciu do ostatniej osoby.
- **Decision**: FIXED — poprawka w planie

### F4 — Ręcznego kroku 1.5 nie da się wykonać w zapisanej kolejności

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1, Success Criteria
- **Detail**: Reset stosuje od razu nową migrację na pustej bazie, więc runda sprzed migracji nie może istnieć. To jedyne sprawdzenie nieodwracalnego kroku.
- **Fix**: Zresetować do `20261231120000`, utworzyć rundę z kompletem głosów, uruchomić `npx supabase migration up` i dopiero potem sprawdzić pełny reset.
- **Decision**: FIXED — poprawka w planie

### F5 — Kontrakt migracji pomija uprawnienia i blokadę

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1, punkt 1
- **Detail**: Postgres domyślnie pozwala każdemu wywołać nową funkcję, więc „bez grant execute” nie wystarczy (wzór: `20261230120000_skip_round_members.sql:296-299`). Zamykanie rund w migracji nie blokuje zespołów, więc ocena zapisana w tej samej chwili może zostawić rundę otwartą.
- **Fix**: Zapisać cztery `revoke` dla funkcji wewnętrznej, odebranie i nadanie uprawnień dla `rate_song` oraz blokadę zespołów w migracji. Test oczekuje błędu przy bezpośrednim wywołaniu.
- **Decision**: FIXED — poprawka w planie

### F6 — Strona może przez chwilę nie pokazać ani rundy, ani setlisty

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2, punkty 2 i 3
- **Detail**: Rundę i setlistę czytają równoległe zapytania, więc zamknięcie między nimi daje pustą stronę. Dashboard po przycisku Wstecz może też pokazać stare „Voting”.
- **Fix**: Czytać setlistę po rundzie. Dashboard dostaje `no-store` i przeładowanie po Wstecz, jak strona zespołu.
- **Decision**: FIXED — poprawka w planie

### F7 — Skrypt sprawdzający tokeny pominie nowe pliki

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2 i 3
- **Detail**: `scripts/check-dashboard-tokens.mjs` ma stałą listę plików. Plan nie wspomina też o wydzieleniu linku z `SongPool.astro:54-63`, który zostałby skopiowany.
- **Fix**: Dodać nowe pliki do skryptu i uruchamiać go w fazach 2 i 3. Wydzielić `SongLink.astro` dla puli i setlisty.
- **Decision**: FIXED — poprawka w planie

### F8 — Zakres zmian w teście HTTP jest większy, niż mówi plan

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1, punkt 4
- **Detail**: `test/song-ratings-http.test.ts:138` i `:143` porównują całą odpowiedź, a scenariusz z osobą dołączającą po komplecie głosów (`:189-192`) nie może już zajść.
- **Fix**: Wymienić te miejsca w planie; osoba dołącza przed ostatnim głosem.
- **Decision**: FIXED — poprawka w planie

### F9 — Rzadki stary tekst na podsumowaniu

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 1, punkt 3
- **Detail**: Gdy inna osoba zakończy rundę między zapisem oceny a policzeniem głosów, odpowiedź nie powie o końcu rundy. Osoba zobaczy „You can change your ratings until the round ends”, a następna zmiana pokaże ekran zakończonej rundy.
- **Fix**: Zapisać jako znane ograniczenie, bez dodatkowego kodu.
- **Decision**: FIXED — poprawka w planie
