<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Join Band by Invite

- **Plan**: context/changes/join-band-by-invite/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-24
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Success criteria

Uruchomione 2026-12-24 na commicie `30ac306`:

- `npm test`: 23/23. `npm run lint`: 0 błędów i ostrzeżeń. `npx astro check`: 0 błędów. `npm run build`: PASS.
- Testy HTTP na świeżym preview: 14/14 (oba pliki z `test:http`, uruchomione równolegle). `npm run smoke`: PASS.
- `npx supabase db reset` nie był powtarzany, bo usuwa lokalne dane. Przeszedł w Fazie 1; teraz sprawdzono, że obie migracje są zastosowane lokalnie.
- Punkty ręczne 2.5, 2.6, 3.6 i 3.7 potwierdził użytkownik.

## Findings

### F1 — „Create invite link” może po cichu unieważnić działający link

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/bands/[id]/invite.ts:22, src/components/bands/InviteLink.tsx:46-53
- **Detail**: „Create invite link” i „Generate new link” wysyłają ten sam POST, który zawsze wymienia token. Potwierdzenie ma tylko drugi przycisk. Owner z nieodświeżoną stroną na laptopie, który wcześniej utworzył i wysłał link z telefonu, klika „Create” i unieważnia wysłany link bez ostrzeżenia. Potwierdzone w kodzie, nieodtworzone w przeglądarce.
- **Fix**: „Generate new link” wysyła ukryte pole `replace`; bez niego endpoint zostawia istniejący token. Dodać test HTTP, że ponowne „Create” zachowuje link, i dostosować testy, które wymieniają link zwykłym POST. Migracja bez zmian.
- **Decision**: FIXED — zgodnie z propozycją

### F2 — Tokeny zaproszeń mogą trafiać do Sentry w adresach stron

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: sentry.client.config.ts:5-11, sentry.server.config.ts:16-26
- **Detail**: Gdy DSN jest ustawiony, tracing i replay obejmują też `/invite/{token}`, a konfiguracja nie usuwa tokenu z adresów. Link nie wygasa, więc osoba z dostępem do telemetrii i kontem w aplikacji mogłaby dołączyć do zespołu aż do wymiany linku. Zawartość zdarzeń nie była sprawdzana, podobnie jak to, czy produkcja ma ustawiony DSN.
- **Fix**: Zamieniać `/invite/{uuid}` na `/invite/[token]` w zdarzeniach, transakcjach, breadcrumbs i replay po obu stronach.
  - Strength: Usuwa token u źródła, bez zmiany adresu linku.
  - Tradeoff: Kilka hooków w dwóch konfiguracjach; trzeba sprawdzić prawdziwe zdarzenie.
  - Confidence: MED — brak filtrowania potwierdzony, dokładne pola zdarzeń nie.
  - Blind spot: Logi Cloudflare mogą zawierać te same adresy.
- **Decision**: DEFERRED — osobna zmiana przed udostępnieniem aplikacji zespołom

### F3 — Zaproszenie ginie, gdy sesja skończy się na otwartej stronie zaproszenia

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/invites/join.ts:24-26
- **Detail**: POST bez sesji przekierowuje na logowanie, ale nie zapamiętuje tokenu, więc logowanie kończy się na `/` i link trzeba otworzyć ponownie. Zgodne z planem. Test wylogowanego dołączania używa osoby, która ma już ciasteczko, więc tego nie pokazuje.
- **Fix**: Zapisać ciasteczko zaproszenia także w tej gałęzi, gdy token ma poprawny format, i dodać test HTTP.
- **Decision**: FIXED — zgodnie z propozycją

### F4 — Wdrożenie przed migracją zepsuje ownerom stronę zespołu

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/bands/[id].astro:22-26
- **Detail**: Strona ownera odczytuje `band_invites`, a błąd bazy nie jest przechwytywany. Bez migracji na hostowanym Supabase każdy owner dostanie 500 na `/bands/{id}`. Plan wymaga migracji przed wdrożeniem, ale CI tego nie pilnuje.
- **Fix**: Zastosować migrację na hostowanym Supabase przed wdrożeniem, po osobnej zgodzie użytkownika. Kod bez zmian.
- **Decision**: ACCEPTED — bez zmian w kodzie; migracja przed wdrożeniem, po osobnej zgodzie

### F5 — Smoke nie dowodzi, że logowanie kończy się dokładnie na `/`

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: scripts/smoke.mjs:88
- **Detail**: Smoke porównuje adres przez `startsWith`, więc każdy adres względny pasuje do `/`. Słabość jest starsza niż ta zmiana. Dokładny cel sprawdzają testy HTTP, więc kryterium 3.4 ma dowód gdzie indziej.
- **Fix**: Porównywać dokładnie, gdy oczekiwanym adresem jest `/`.
- **Decision**: SKIPPED — dokładny cel sprawdzają testy HTTP
