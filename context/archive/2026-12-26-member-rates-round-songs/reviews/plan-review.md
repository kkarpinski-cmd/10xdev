<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Ocenianie utworów w rundzie

- **Plan**: `context/changes/member-rates-round-songs/plan.md`
- **Mode**: Deep (kod sprawdzony bezpośrednio, bez sub-agenta)
- **Date**: 2026-12-26
- **Verdict**: REVISE → SOUND po poprawkach
- **Findings**: 0 critical, 4 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | WARNING |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | PASS |

## Grounding

Grounding: ścieżki do zmiany istnieją ✓, symbole (`count_band_members`, `Song.inRound`, `cancelVotingRound`, `postInPlace`, `PROTECTED_ROUTES`) ✓, brief↔plan ✓, Progress↔Phase ✓

## Findings

### F1 — Strzałki zapisują oceny, których nikt nie wybrał

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: End-State Alignment
- **Location**: Phase 2, Ekran
- **Detail**: Skala ma być grupą radiową obsługiwaną strzałkami, a ocena zapisuje się od razu. W zwykłej grupie radiowej strzałka od razu wybiera, więc droga od 1 do 4 zapisałaby kolejno 2, 3 i 4. Przy ostatnim utworze pierwszy zapis otworzyłby podsumowanie.
- **Fix**: Strzałki przenoszą tylko fokus, a zapisuje Enter, spacja lub kliknięcie.
- **Decision**: FIXED

### F2 — W wąskim oknie na komputerze nie da się zmienić utworu myszą

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: End-State Alignment
- **Location**: Phase 2, Ekran
- **Detail**: Plan ukrywa „Previous” i „Next” według szerokości (poniżej `lg`). Okno przeglądarki na pół ekranu laptopa też jest węższe, a tam nie ma ekranu dotykowego ani listy utworów.
- **Fix**: Ukrywać przyciski tylko poniżej `lg` i zarazem przy obsłudze palcem (`pointer: coarse`). Telefon pozostaje bez przycisków.
- **Decision**: FIXED

### F3 — Szybkie wyjście z ekranu gubi ocenę

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2, Ekran; Critical Implementation Details
- **Detail**: Oceny czekają w kolejce. Przejście na inną stronę tuż po kliknięciu przerywa trwający zapis i kasuje czekające, bez komunikatu.
- **Fix**: Wysyłać zapis z `keepalive`, a przy niedokończonych zapisach ostrzegać przed opuszczeniem strony (`beforeunload`).
- **Decision**: FIXED

### F4 — Po „wstecz” pasek rundy pokazuje stary stan

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2, Strona; Phase 3, Pasek rundy
- **Detail**: Aplikacja nie ustawia `Cache-Control` i nie odświeża strony przywróconej z pamięci (`pageshow` obsługuje tylko menu w `AppNav.astro`). Po ocenieniu i cofnięciu pasek może nadal pokazywać „Rate songs” i starą liczbę osób, a ponowne wejście „dalej” — stare oceny.
- **Fix**: `Cache-Control: no-store` na stronie zespołu i oceniania oraz przeładowanie strony zespołu przywróconej z pamięci, gdy trwa runda.
- **Decision**: FIXED

### F5 — Podsumowanie może przerwać przechodzenie między utworami

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 2, Ekran
- **Detail**: Plan otwiera podsumowanie po zapisie ostatniej oceny. Nie mówi, co się dzieje, gdy osoba przeszła w tym czasie do innego utworu albo inny zapis się nie udał.
- **Fix**: Otwierać podsumowanie tylko, gdy wszystkie oceny są zapisane, a osoba nadal jest na ocenionym utworze. W innym razie zostaje przycisk „See your ratings”.
- **Decision**: FIXED
