<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Ujednolicenie UI pod jednym motywem JamSet

- **Plan**: context/changes/unify-ui-theme/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5
- **Date**: 2026-12-25
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 1 warning, 6 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Automatyczne kryteria uruchomiono na kodzie commita `da2343b` tuż przed jego zapisaniem: lint, astro check, build, skany kolorów, 32 testy danych, smoke, 26 testów HTTP i Playwright przechodzą. Nie powtarzano ich po commicie epilogu, bo zmienia tylko dokumenty. Ręczne punkty potwierdził użytkownik.

## Findings

### F1 — Błąd bazy po zalogowaniu daje pustą stronę błędu 500

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/pages/dashboard.astro:15, src/pages/bands/[id].astro:22
- **Detail**: `listMyBands` rzuca wyjątek przy błędzie Supabase, strony go nie łapią, a `500.astro` nie istnieje. Przed zmianą logowanie prowadziło na `/`, które nie pytało o tabele i miało wylogowanie. Teraz logowanie i `/` prowadzą na `/dashboard`, więc chwilowy błąd zostawia użytkownika bez nawigacji i wylogowania. Na stronie zespołu zapytanie potrzebne tylko nawigacji kładzie całą stronę.
- **Fix**: Na dashboardzie złapać błąd, zalogować go i pokazać w powłoce komunikat z odświeżeniem zamiast pustego stanu. Na stronie zespołu błąd samej listy nie blokuje treści.
  - Strength: Użytkownik zachowuje nawigację i wylogowanie; logowanie błędu jak w `src/pages/api/bands/[id]/songs.ts`.
  - Tradeoff: Nowy tekst w interfejsie i jeden stan więcej do utrzymania.
  - Confidence: HIGH — mechanizm potwierdzony w kodzie; częstość błędu nieznana.
  - Blind spot: Błąd nie został wywołany w działającej aplikacji.
- **Decision**: FIXED

### F2 — Błąd usuwania utworu pokazuje się w formularzu dodawania

- **Severity**: 📝 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/bands/[id]/songs/remove.ts:15,31,36; src/pages/bands/[id].astro:52
- **Detail**: Usuwanie używa tego samego parametru `songError` co dodawanie. Po usunięciu utworu w innej karcie komunikat o odmowie pojawia się pod polami „Add a song”, a na telefonie strona przewija się od listy do formularza.
- **Fix**: Osobny parametr `removeError`, pokazywany nad listą w `SongPool`, i dostosowanie oczekiwań w `test/song-pool-http.test.ts`.
- **Decision**: FIXED

### F3 — Przewinięcie do błędu wymaga JavaScriptu

- **Severity**: 📝 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/AddSongForm.tsx:41
- **Detail**: Na telefonie formularz jest pod pulą. Zanim wyspa się załaduje, użytkownik widzi górę strony bez informacji o odmowie.
- **Fix**: Dodać `#song-form` do przekierowań z błędem w `src/pages/api/bands/[id]/songs.ts` i usunąć efekt.
- **Decision**: FIXED

### F4 — Menu na telefonie zostaje otwarte po powrocie i po Escape

- **Severity**: 📝 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/AppNav.astro:29
- **Detail**: Po wyborze pozycji i przycisku Wstecz przeglądarka może przywrócić stronę z otwartym menu, które zakrywa treść. Escape menu nie zamyka.
- **Fix**: Mały skrypt zamykający menu przy `pageshow` z `persisted` i po Escape, z powrotem fokusu na przycisk.
- **Decision**: FIXED

### F5 — plan.md opisuje układ sprzed decyzji użytkownika

- **Severity**: 📝 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/unify-ui-theme/plan.md:70,164,218,226,368
- **Detail**: Plan mówi o formularzu przed pulą i `index.astro`. Nie wspomina o przycisku „Add a song”, kontrolkach 44 px, zasadzie o Mobbinie ani o tym, że wiersz puli i dwie kolumny zespołów pojawiają się dopiero od ok. 1256 i 1280 px.
- **Fix**: Dopisać na końcu planu krótką sekcję z odstępstwami, bez przepisywania faz.
- **Decision**: FIXED

### F6 — Ramki pól mają niski kontrast

- **Severity**: 📝 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/styles/global.css (`--input`)
- **Detail**: Ramka pola ma ok. 1,9:1 do tła i karty; WCAG 1.4.11 zaleca 3:1. Kolor pochodzi z planu i zaakceptowanych makiet.
- **Fix**: Rozjaśnić `--input` do co najmniej 3:1 względem `card`.
  - Strength: Granice pól widoczne dla osób słabowidzących; jeden token.
  - Tradeoff: Zmienia zaakceptowany wygląd także przycisków drugorzędnych i pustych stanów.
  - Confidence: HIGH — kontrast policzony z tokenów.
  - Blind spot: Nowy wygląd nie był oglądany.
- **Decision**: FIXED

### F7 — Zły adres zespołu daje 500 zamiast „Not found” (sprzed zmiany)

- **Severity**: 📝 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/bands/[id].astro:22; src/lib/services/bands.ts:168
- **Detail**: Dla id, które nie jest UUID, Postgres zwraca błąd, a `getMyBand` rzuca wyjątek. Usterka istniała na `main`.
- **Fix**: Sprawdzić format id na stronie przed zapytaniem i pokazać istniejący widok „Not found”.
- **Decision**: FIXED
