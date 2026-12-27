# Setlista na próbę po głosach — Plan Brief

> Full plan: `context/changes/rehearsal-setlist-from-votes/plan.md`
> Research: `context/changes/rehearsal-setlist-from-votes/research.md`

## What & Why

Runda głosowania nie daje dziś żadnego wyniku. Po ostatnim głosie zespół ma od razu dostać setlistę na próbę. To ostatni brakujący krok głównego cyklu z PRD.

## Starting Point

Zespół losuje utwory, ocenia je i może pominąć osobę, która nie głosuje. Rundę kończy tylko anulowanie.

## Desired End State

Ostatnia ocena lub pominięcie ostatniej brakującej osoby kończy rundę. Setlista jest na stronie zespołu, a na dashboardzie znacznik „Setlist ready”. Utwory zostają w puli.

## Key Decisions Made

| Decision               | Choice                                                    | Why                                                  | Source     |
| ---------------------- | --------------------------------------------------------- | ---------------------------------------------------- | ---------- |
| Remis                  | Więcej piątek, potem utwór wcześniej dodany do puli, id   | Wynik jest powtarzalny                               | Użytkownik |
| Zamknięcie             | Od razu po ostatnim głosie lub pominięciu                 | Zgodne z PRD i zasadą 6 z S-08                       | Użytkownik |
| Wybrane utwory         | Zostają w puli i mogą być wylosowane ponownie             | PRD nie mówi o ich usuwaniu                          | Użytkownik |
| Średnie                | Niewidoczne, tylko kolejność                              | W duecie średnia zdradza ocenę drugiej osoby         | Użytkownik |
| Powiadomienie          | Setlista na stronie i znacznik, bez „nieprzeczytane”      | Tak samo działa start rundy                          | Użytkownik |
| Czas życia setlisty    | Do końca następnej rundy                                  | Zespół ma wynik pod ręką podczas głosowania          | Użytkownik |
| Przechowywanie         | Osobna setlista z kopią utworów; runda i oceny są usuwane | Istniejące sprawdzenia rundy działają bez zmian      | Użytkownik |
| Układ                  | Nad pulą, w głównej kolumnie                              | Zatwierdzona makieta                                 | Użytkownik |
| Wypisanie i pominięcie | Zawsze pytanie, że runda może się skończyć                | Strona może być nieświeża, a akcji nie da się cofnąć | Przegląd   |

## Scope

**In scope:** zamknięcie rundy, setlista na stronie zespołu, znacznik na dashboardzie, ekran po ostatniej ocenie, komunikaty po pominięciu, aktualizacja PRD i test-planu.

**Out of scope:** historia rund i setlist, średnie, „nieprzeczytane”, e-mail i push, ręczna edycja setlisty, wdrożenie na produkcję.

## Architecture / Approach

Jedna wewnętrzna funkcja SQL sprawdza komplet głosów, zapisuje top N i usuwa rundę. Wywołują ją `rate_song` i `skip_round_member`, które już blokują zespół, więc równoczesne głosy nie utworzą dwóch wyników. Strony tylko odczytują gotową setlistę.

## Phases at a Glance

| Phase                                         | What it delivers                         | Key risk                             |
| --------------------------------------------- | ---------------------------------------- | ------------------------------------ |
| 1. Zamknięcie rundy w bazie                   | Setlista po ostatnim głosie, testy zasad | Równoczesne ostatnie głosy           |
| 2. Setlista na stronie zespołu i dashboardzie | Nowa sekcja i znacznik                   | Odświeżanie strony bez przeładowania |
| 3. Moment zakończenia rundy                   | Ekran wyniku, komunikaty, dokumentacja   | Oceny czekające w kolejce            |

**Prerequisites:** lokalny Supabase; S-04, S-06 i S-08 są gotowe.
**Estimated effort:** średnia zmiana, trzy fazy z przystankiem na sprawdzenie po każdej.

## Open Risks & Assumptions

- Oceny z zakończonej rundy są tracone na stałe. Migracja zamknie też rundy, które już mają komplet głosów.
- Na produkcji migracja musi być przed kodem. Stanu migracji tam nie sprawdzano.
- Ostatnia głosująca osoba nie poprawi już swoich ocen po ich wysłaniu.

## Success Criteria (Summary)

- Po ostatnim głosie zespół widzi te same utwory w tej samej kolejności.
- Setlista nie powstaje wcześniej i nie widzi jej nikt spoza zespołu.
- Żaden utwór nie znika z puli z powodu głosowania.
