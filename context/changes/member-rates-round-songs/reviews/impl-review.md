<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Ocenianie utworów w rundzie

- **Plan**: `context/changes/member-rates-round-songs/plan.md`
- **Scope**: Full plan (`1c34eef..3cf9a89`)
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-26
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Kryteria automatyczne uruchomione ponownie na `3cf9a89`: `npm test` (62), `npm run test:http` (44), `npm run smoke`, `npm run lint`, `npx astro check`, `npm run build` i kontrola kolorów przechodzą. Kroki ręczne potwierdził użytkownik. Klikalne kreski postępu są zmianą zatwierdzoną w `change.md`.

## Findings

### F1 — Tabele bez jawnych uprawnień mogą nie działać na produkcji

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261228120000_create_song_ratings.sql:5
- **Detail**: Od 2026-10-30 Supabase nie nadaje nowym tabelom w `public` uprawnień dla `anon`, `authenticated` i `service_role` (https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically.md). Żadna migracja w repo nie nadaje uprawnień do tabel. Lokalna baza nadal nadaje je sama, więc testy tego nie wykryją. Na produkcji strona oceniania odpowiadałaby 503. Ten sam brak mają tabele rund (S-05), bez których 503 zwraca cała strona zespołu, oraz `songs` i `band_invites`, jeśli ich migracje weszły na produkcję po tej dacie. Ustawień produkcji nie sprawdzono.
- **Fix**: Nowa migracja z jawnymi `grant` dla wszystkich tabel aplikacji, a przed wdrożeniem sprawdzenie uprawnień na produkcji.
  - Strength: Nie zmienia istniejących migracji, a powtórne nadanie uprawnienia jest nieszkodliwe.
  - Tradeoff: Obejmuje też tabele spoza tej zmiany.
  - Confidence: HIGH — brak uprawnień widać w migracjach, a zmianę potwierdza changelog Supabase.
  - Blind spot: Nie wiadomo, które migracje są już na produkcji i z jakimi uprawnieniami.
- **Decision**: FIXED — `20261228130000_grant_table_access.sql` daje `authenticated` odczyt wszystkich tabel. Sprawdzone na lokalnej bazie bez domyślnych uprawnień: bez migracji odczyt jest odrzucony, z nią przechodzą wszystkie testy HTTP. Cztery testy danych oczekują pustej listy dla niezalogowanej osoby, a bez domyślnych uprawnień dostaje ona odmowę. Uprawnienia na produkcji trzeba sprawdzić przed wdrożeniem.

### F2 — Po niepewnym zapisie ekran może pokazywać inną ocenę niż baza

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/rate-songs-state.ts:92
- **Detail**: Zapisana ocena to 3, osoba klika 5, baza zapisuje 5, ale odpowiedź ginie. Ekran wraca do 3 i pokazuje błąd. Kliknięcie 3 usuwa błąd i niczego nie wysyła, bo ocena wygląda na niezmienioną. Ekran pokazuje 3, a w bazie jest 5. Pomaga dopiero ponowne wczytanie strony.
- **Fix**: Zapamiętywać utwory z niepewnym zapisem, także po przejściu dalej, i dla nich zawsze wysyłać klikniętą ocenę. Dodać mały test reduktora.
  - Strength: Ponowne wysłanie tej samej oceny jest nieszkodliwe, bo zapis zastępuje poprzedni.
  - Tradeoff: Jedno dodatkowe pole w stanie ekranu.
  - Confidence: HIGH — scenariusz wynika wprost z kodu.
  - Blind spot: Częstość takich przypadków jest nieznana, prawdopodobnie mała.
- **Decision**: FIXED — pole `uncertain` w `src/lib/rate-songs-state.ts` i test `test/rate-songs-state.test.ts`, który pada na poprzednim kodzie.

### F3 — Szybkie wyjście na iPhonie może zgubić oceny czekające w kolejce

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/bands/RateSongs.tsx:86
- **Detail**: `keepalive` chroni tylko zapis, który już trwa. Następne oceny w kolejce chroni ostrzeżenie `beforeunload`, którego Safari na iOS prawdopodobnie nie pokazuje (niesprawdzone na urządzeniu). Dotyczy to wolnego łącza i wyjścia w ciągu jednego zapytania.
- **Fix**: Przy `pagehide` wysłać z `keepalive` najnowszą czekającą ocenę każdego utworu.
  - Strength: Zamyka lukę bez zmian w bazie i endpoincie.
  - Tradeoff: Przy dwóch szybkich ocenach tego samego utworu kolejność zapisu nie jest wtedy pewna.
  - Confidence: MEDIUM — zachowania iOS nie sprawdzono.
  - Blind spot: Wymaga testu na prawdziwym iPhonie.
- **Decision**: SKIPPED — rzadki przypadek, a poprawka osłabia pewność kolejności zapisów.

### F4 — Awaria logowania w Supabase wygląda jak wylogowanie

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/bands/[id]/voting-round/rate.ts:37
- **Detail**: Endpoint pomija błąd z `getUser()`, więc chwilowa awaria daje 401, przenosi na stronę logowania i porzuca niezapisane oceny. Inne endpointy działają tak samo.
- **Fix**: Zwracać 503, gdy `getUser()` zawiedzie z innego powodu niż brak lub wygaśnięcie sesji.
- **Decision**: SKIPPED — do naprawy we wszystkich endpointach razem.
