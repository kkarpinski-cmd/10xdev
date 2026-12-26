# Start rundy głosowania — Plan Brief

> Full plan: `context/changes/owner-starts-voting-round/plan.md`

## What & Why

Owner uruchamia rundę: baza losuje do 10 utworów z puli, a członkowie widzą w aplikacji, że runda trwa. Bez rundy nie ma czego oceniać (S-06). Zmiana realizuje S-05, FR-005 i FR-006.

## Starting Point

Zespoły, zaproszenia, pula i „Setlist size” działają. Rund, głosów i powiadomień jeszcze nie ma.

## Desired End State

Owner klika „Start voting round” nad pulą. Zespół widzi pasek „Voting round is on” z liczbą utworów i znacznik „Voting” na dashboardzie. Owner może rundę anulować, a utwory zostają w puli.

## Key Decisions Made

| Decision                            | Choice                                       | Why (1 sentence)                                  |
| ----------------------------------- | -------------------------------------------- | ------------------------------------------------- |
| Kto głosuje                         | Każdy, także osoba, która dołączy po starcie | Wszyscy w zespole mają głos                       |
| Usuwanie wylosowanego utworu        | Zablokowane do końca rundy                   | Wszyscy oceniają te same utwory                   |
| Anulowanie                          | Owner, z potwierdzeniem                      | Do czasu S-07 to jedyny sposób zakończenia rundy  |
| Osoba, która nie głosuje            | Osobny punkt S-08, między S-06 i S-07        | Wymaga głosów, imion i listy członków             |
| Warunek startu                      | 2 osoby i 2 utwory                           | Jest z kim i między czym wybierać                 |
| Powiadomienie                       | Pasek w zespole i znacznik na dashboardzie   | Widać je zaraz po zalogowaniu, do końca rundy     |
| Wylosowane utwory przed głosowaniem | Widać ich liczbę; autor widzi swoje          | Odsłuch i ocena będą na ekranie głosowania z S-06 |
| Układ                               | Pasek nad pulą                               | Mockup zaakceptowany 2026-12-25                   |

## Scope

**In scope:**

- Tabele rundy, losowanie, start, anulowanie i testy danych
- Blokada „Setlist size” i usuwania wylosowanych utworów
- Pasek, znacznik na dashboardzie, endpointy i testy HTTP

**Out of scope:**

- Ocenianie, pomijanie osób i setlista (S-06, S-08, S-07)
- Historia rund, centrum powiadomień i odświeżanie na żywo
- Nowe testy E2E

## Architecture / Approach

Zasady rozstrzyga baza w funkcjach `security definer`, które blokują wiersz zespołu, więc start i usuwanie utworu się nie ścigają. Start i anulowanie zapisują się w tle, z toastem, jak pozostałe formularze. „Powiadomieniem” jest stan rundy czytany przy każdym wejściu na stronę. Z API autor dowie się tylko, które z jego utworów wylosowano.

## Phases at a Glance

| Phase                          | What it delivers                   | Key risk                                  |
| ------------------------------ | ---------------------------------- | ----------------------------------------- |
| 1. Baza, serwis i testy danych | Udowodnione zasady rundy bez UI    | Równoczesny start i usuwanie utworu       |
| 2. Interfejs i testy HTTP      | Start, anulowanie i widok członków | Pasek nieaktualny po dodaniu utworu w tle |

**Prerequisites:** lokalny Supabase i `.env` z lokalnymi kluczami.
**Estimated effort:** Dwie fazy; po każdej potrzebne jest ręczne sprawdzenie.

## Open Risks & Assumptions

- Po wdrożeniu samego S-05 członkowie zobaczą rundę, w której nie da się jeszcze głosować.
- Obie migracje na hostowanym Supabase muszą wejść przed aplikacją, inaczej strony zespołów zwrócą 503; wymaga osobnej zgody.
- Autor wylosowanego utworu widzi, że utwór jest w rundzie, bo ma zablokowane „Remove”.
- S-07 musi dodać stan zakończonej rundy; dziś zapisana runda zawsze oznacza trwającą.

## Success Criteria (Summary)

- Owner uruchamia rundę z 10 losowymi utworami albo z całą mniejszą pulą.
- Każdy członek widzi trwającą rundę na dashboardzie i na stronie zespołu.
- Nikt poza ownerem nie uruchomi ani nie anuluje rundy, także z pominięciem interfejsu.
