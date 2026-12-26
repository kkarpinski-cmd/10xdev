# Pomijanie osoby w rundzie — Plan Brief

> Full plan: `context/changes/skip-member-in-round/plan.md`

## What & Why

Setlista czeka na wszystkich, więc jedna nieaktywna osoba blokuje zespół. Członek będzie mógł wypisać się z rundy, a owner pominąć osobę, która nie skończyła.

## Key Decisions Made

| Decision               | Choice                                    | Source     |
| ---------------------- | ----------------------------------------- | ---------- |
| Nazwa osoby            | Imię konta, jedno we wszystkich zespołach | Użytkownik |
| Istniejące konta       | Podają imię raz, na `/account/name`       | Użytkownik |
| Oceny osoby pominiętej | Zostają, bez wpływu na setlistę           | Użytkownik |
| Kto widzi stan osób    | Cały zespół, bez ocen                     | Użytkownik |
| Powrót                 | Przyciskiem, tylko sama osoba             | Użytkownik |
| Liczby „X of Y”        | Liczone z listy osób                      | Plan       |

## Scope

**In scope:** imiona, pominięcie, powrót, lista osób w pasku rundy, aktualizacja PRD.

**Out of scope:** zamknięcie rundy i setlista (S-07), usuwanie osób z zespołu, zmiana imienia, produkcja.

## Phases at a Glance

| Phase                       | What it delivers                     | Key risk                          |
| --------------------------- | ------------------------------------ | --------------------------------- |
| 1. Imiona kont              | Imię przy rejestracji i uzupełnienie | Błąd triggera blokuje rejestrację |
| 2. Zasady pomijania w bazie | Pominięcie, powrót, lista osób       | Równoczesne kliknięcia            |
| 3. Ekrany                   | Lista i akcje w pasku rundy          | Zbyt ciasny pasek na telefonie    |

## Success Criteria (Summary)

- Zespół widzi po imieniu, na kogo czeka runda.
- Zasad 1–5 z S-08 nie da się obejść poza interfejsem.
- Pominięta osoba może wrócić i dokończyć ocenianie.
