# Spokojniejszy fiolet — Plan Brief

> Full plan: `context/changes/calm-violet-ui/plan.md`

## What & Why

Dashboard, strona zespołu i ocenianie mają być tak przejrzyste jak logowanie. Dziś fiolet oznacza naraz stan, rolę, link, ikonę i przycisk, więc nic się nie wyróżnia.

## Starting Point

Ekrany działają i mają testy. Kolory są w tokenach, ale każdy ekran używa fioletu w wielu miejscach i ma kilka wypełnionych przycisków.

## Desired End State

Na każdym ekranie jest najwyżej jedna fioletowa płaszczyzna i jeden główny przycisk. Płaszczyzna pokazuje to, co jest teraz najważniejsze: czekającą rundę, setlistę albo oceniany utwór.

## Key Decisions Made

| Decision               | Choice                                        | Why                                            |
| ---------------------- | --------------------------------------------- | ---------------------------------------------- |
| Skala 1–5              | Odcienie fioletu, od ciemnego do jasnego      | Pokazuje stopień bez pięciu nowych barw        |
| Kilka czekających rund | Wyróżniona ta, która zaczęła się najwcześniej | Zostaje jeden główny przycisk                  |
| Żadna runda nie czeka  | Sama lista zespołów                           | Fiolet na dashboardzie znaczy „zrób coś teraz” |
| „New band”             | Rozwija formularz na stronie                  | Działa bez JavaScriptu                         |
| Wielkość setlisty      | „Save” pojawia się po zmianie                 | Zapis działa jak dziś                          |
| Zespół bez setlisty    | Następny krok na płaszczyźnie                 | Nowy zespół wie, co robić                      |
| Dostarczenie           | Jeden PR, osobny commit na etap               | Stary i nowy wygląd się nie mieszają           |

## Scope

**In scope:** trzy ekrany na desktop i telefon, nawigacja, ekrany po głosowaniu, tokeny, testy, galeria stanów, zasada koloru w `AGENTS.md`.

**Out of scope:** baza i endpointy, reguły głosowania, logowanie, konto, zaproszenie, skala czerwony–zielony, wdrożenie na produkcję.

## Architecture / Approach

Zmienia się głównie wygląd istniejących komponentów. Dashboard dodatkowo odczytuje postęp trwających rund istniejącą funkcją. Strona zespołu zachowuje zapis w tle i dostaje jeden nowy region odświeżania.

## Phases at a Glance

| Phase             | What it delivers                                        | Key risk                                      |
| ----------------- | ------------------------------------------------------- | --------------------------------------------- |
| 1. Dashboard      | Neutralna lista, wyróżniona runda, rozwijany „New band” | Wyróżnienie niewłaściwego zespołu             |
| 2. Strona zespołu | Płaszczyzna, pula z formularzem, ustawienia             | Utrata wpisanych danych lub fokusu po zapisie |
| 3. Ocenianie      | Utwór na płaszczyźnie, skala w odcieniach fioletu       | Wybrana ocena myli się z fokusem klawiatury   |

**Prerequisites:** lokalny Supabase, konto testowe z `.env` w lokalnej bazie i zatwierdzony plan.
**Estimated effort:** 3 etapy, po każdym zrzuty i zgoda użytkownika. Etap 2 jest największy.

## Open Risks & Assumptions

- Testy HTTP zależą od nagłówków i kolejności sekcji, więc ich zmiany trzeba przejrzeć osobno.
- Zakładamy kilka zespołów na osobę. Przy dziesiątkach trwających rund dashboard potrzebowałby jednego zbiorczego zapytania.

## Success Criteria (Summary)

- Każdy ekran zgadza się z makietą na 1440 i 375 px.
- Pełny cykl od pustego zespołu do setlisty działa jak dotąd.
- Na żadnym z trzech ekranów nie ma dwóch płaszczyzn ani dwóch głównych przycisków.
