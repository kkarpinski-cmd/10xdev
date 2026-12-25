# Liczba utworów na setliście — Plan Brief

> Full plan: `context/changes/owner-sets-setlist-size/plan.md`

## What & Why

Owner ustawia, ile najlepszych utworów z rundy wchodzi na setlistę (N). Bez tej reguły S-07 nie może zamknąć setlisty. Zmiana realizuje S-04 i FR-011.

## Starting Point

Zespoły, zaproszenia i pula działają. Zespół nie ma żadnych ustawień, a rund i setlist jeszcze nie ma.

## Desired End State

Każdy zespół ma od razu N = 3. Owner zmienia je w karcie „Setlist size” na stronie zespołu. Członek widzi w tej karcie samą liczbę.

## Key Decisions Made

| Decision               | Choice                                    | Why (1 sentence)                                |
| ---------------------- | ----------------------------------------- | ----------------------------------------------- |
| Wartość domyślna       | 3, także w istniejących zespołach         | Przykład z PRD; runda nie czeka na konfigurację |
| Zakres                 | Liczba całkowita od 1 do 10               | Pełna runda ma 10 utworów                       |
| Zmiana w trakcie rundy | Zablokowana; blokadę wdroży S-05          | Nie ma wątpliwości, które N obowiązuje          |
| Runda mniejsza niż N   | Wchodzą wszystkie utwory; wdroży S-07     | Zespół z krótką pulą też przejdzie cały cykl    |
| Widoczność             | Członek widzi liczbę bez edycji           | Reguła wyniku jest jawna                        |
| Układ                  | Karta między „Add a song” a „Invite link” | Pasuje do obecnych kart; mockup zaakceptowany   |

## Scope

**In scope:**

- Kolumna w `bands`, funkcja zapisu tylko dla ownera, testy danych
- Karta, endpoint i testy HTTP
- Wymagania dla S-05 i S-07 w roadmapie

**Out of scope:**

- Rundy, ocenianie, setlista i sama blokada w trakcie rundy
- Reguła dla remisów
- Osobna strona ustawień i nowe testy E2E

## Architecture / Approach

Regułę rozstrzyga baza: ograniczenie pilnuje zakresu, a funkcja `security definer` sprawdza ownera. Endpoint przyjmuje formularz `POST` i wraca do karty na stronie zespołu.

## Phases at a Glance

| Phase                          | What it delivers               | Key risk                               |
| ------------------------------ | ------------------------------ | -------------------------------------- |
| 1. Baza, serwis i testy danych | Udowodniona reguła bez UI      | Zapis od osoby, która nie jest ownerem |
| 2. Karta na stronie zespołu    | Owner zmienia N, członek widzi | Układ prawej kolumny przy długiej puli |

**Prerequisites:** lokalny Supabase i `.env` z lokalnymi kluczami.
**Estimated effort:** Dwie fazy; po każdej potrzebne jest ręczne sprawdzenie.

## Open Risks & Assumptions

- Migracja na hostowanym Supabase musi wejść przed wdrożeniem aplikacji, inaczej strony zespołów zwrócą 503; wymaga osobnej zgody.
- Do czasu S-05 i S-07 liczba jest zapisana, ale na nic jeszcze nie wpływa.
- Po błędzie zapisu karta pokazuje liczbę z bazy, a nie odrzuconą; to zatwierdzona różnica względem mockupu.
- S-05 zależy teraz od S-04, bo dokłada blokadę do funkcji zapisu.

## Success Criteria (Summary)

- Owner zmienia N od 1 do 10 i widzi zapisaną wartość.
- Członek widzi tę samą liczbę i nie może jej zmienić.
- Nikt poza ownerem nie zapisze N, także z pominięciem interfejsu.
