# Ocenianie utworów w rundzie — Plan Brief

> Full plan: `context/changes/member-rates-round-songs/plan.md`

## What & Why

Członkowie zespołu oceniają wylosowane utwory w skali 1–5, po kolei. Bez ocen nie powstanie setlista, czyli główny cel aplikacji.

## Starting Point

Owner może uruchomić i anulować rundę, a system losuje do 10 utworów. Zespół nie widzi jeszcze, co wylosowano, i nie może oceniać.

## Desired End State

Z paska rundy wchodzi się na ekran z jednym utworem, linkiem do odsłuchu i przyciskami 1–5. Po ocenie wszystkich utworów widać własne oceny i liczbę osób, na które zespół czeka.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Przesunięcie | Tylko przechodzi między utworami | Ocena wymaga świadomego kliknięcia |
| Telefon | Bez „Previous” i „Next”, bez brzegu sąsiedniej karty | Decyzja użytkownika; tutorial powstanie później |
| Zmiana oceny | Do końca rundy | Pomyłkę można poprawić |
| Pomijanie utworu | Można wrócić później | Nie każdy zna utwór od razu |
| Kolejność | Losowa dla osoby, stała w rundzie | Pierwsze utwory nie są faworyzowane |
| Postęp innych | Tylko liczba osób, które skończyły | Cudze oceny nie wpływają na głos |
| Koniec | Podsumowanie własnych ocen | Widać, że głos jest gotowy |
| Odpowiedź endpointu | JSON zamiast przekierowania | Ekran nie pobiera całej strony po każdej ocenie |

## Scope

**In scope:** zapis ocen i zasady dostępu, ekran oceniania, podsumowanie, nowy pasek rundy, ostrzeżenie przy anulowaniu.

**Out of scope:** setlista i zamknięcie rundy (S-07), pomijanie osób (S-08), tutorial przesuwania, odtwarzacz, odświeżanie na żywo, produkcja.

## Architecture / Approach

Tabela `song_ratings` i trzy funkcje bazy pilnują zasad. Strona `/bands/{id}/rate` wczytuje utwory, a jedna wyspa React obsługuje kartę, przesuwanie i zapis przez `POST /api/bands/{id}/voting-round/rate`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Baza i zasady | Oceny, dostęp i testy | Wgląd w cudze oceny |
| 2. Ekran oceniania i podsumowanie | Karta, przesuwanie, zapis | Gest pomylony z kliknięciem lub przewijaniem |
| 3. Strona zespołu | Pasek z postępem i wejściem do oceniania | Błędny stan paska dla danej osoby |

**Prerequisites:** S-05 w `main`, działający lokalny Supabase.
**Estimated effort:** trzy fazy, każda z osobnym sprawdzeniem i commitem.

## Open Risks & Assumptions

- Do S-07 runda po ocenach wszystkich trwa dalej, a owner może ją tylko anulować, co usuwa oceny. Wdrożenie na produkcję wymaga osobnej decyzji.
- Bez tutorialu część osób może nie zauważyć, że kartę na telefonie się przesuwa.

## Success Criteria (Summary)

- Każdy członek może ocenić wszystkie utwory rundy, a baza trzyma jedną jego ocenę na utwór.
- Nikt nie widzi cudzych ocen, a osoba spoza zespołu nie widzi rundy.
- Zespół wie, ile osób już skończyło.
