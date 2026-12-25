# Dodawanie utworów do puli — Plan Brief

> Full plan: `context/changes/add-song-to-pool/plan.md`

## What & Why

Członek zespołu dodaje utwór do wspólnej puli i widzi propozycje pozostałych. Bez puli owner nie ma z czego wylosować rundy (S-05). Zmiana realizuje S-03 i FR-004.

## Starting Point

Zespoły, członkostwo i zaproszenia działają. Utworów nie ma ani w bazie, ani w interfejsie, a strona zespołu pokazuje tylko nazwę, rolę i datę.

## Desired End State

Bob dodaje „Creep” Radiohead z linkiem i widzi go na górze puli z dopiskiem „Added by you”. Anna widzi ten sam utwór, ale nie może go usunąć ani dodać drugi raz. Osoba spoza zespołu nie widzi puli.

## Key Decisions Made

| Decision  | Choice                                        | Why (1 sentence)                                         |
| --------- | --------------------------------------------- | -------------------------------------------------------- |
| Link      | Wymagany, tylko http(s)                       | Każdy głosujący może odsłuchać utwór                     |
| Duplikaty | Odrzucane bez względu na wielkość liter       | Utwór nie zajmie dwóch miejsc w rundzie                  |
| Usuwanie  | Tylko osoba, która dodała utwór               | Pomyłkę naprawia ten, kto ją zrobił                      |
| Autor     | Zapisany; w UI tylko „Added by you”           | Własne propozycje widać bez ujawniania e-maili           |
| Miejsce   | Karta „Song pool” na stronie zespołu          | Pula jest widoczna od razu po wejściu do zespołu         |
| Błędy     | Osobny parametr `songError`                   | Błąd puli nie trafia do karty zaproszenia                |
| Testy     | Vitest na danych i HTTP, bez nowych testów E2E | Ten sam sygnał taniej niż w przeglądarce                 |

## Scope

**In scope:**

- Tabela `songs`, RLS i dwie funkcje bazy
- Formularz, lista i usuwanie własnego utworu na stronie zespołu
- Testy danych i HTTP oraz aktualizacja planu testów

**Out of scope:**

- Edycja i usuwanie cudzych utworów
- Podgląd, odtwarzacz i integracje z katalogami
- Rundy, losowanie, setlista i powiadomienia

## Architecture / Approach

Regułę rozstrzyga baza: RLS ogranicza odczyt do członków, a zapis idzie tylko przez funkcje `security definer`. Endpointy przyjmują formularze `POST` i przekierowują na stronę zespołu.

## Phases at a Glance

| Phase                                   | What it delivers                       | Key risk                                      |
| --------------------------------------- | -------------------------------------- | --------------------------------------------- |
| 1. Baza, serwis i testy danych          | Udowodnione reguły puli bez interfejsu | Niebezpieczny link lub zapis spoza zespołu    |
| 2. Dodawanie i lista na stronie zespołu | Pula widoczna dla każdego członka      | Długie tytuły psują układ na telefonie        |
| 3. Usuwanie własnego utworu             | Autor naprawia własną pomyłkę          | Usunięcie bez potwierdzenia lub cudzego utworu |

**Prerequisites:** lokalny Supabase i `.env` z lokalnymi kluczami.
**Estimated effort:** Trzy fazy; po fazach 2 i 3 potrzebne jest ręczne sprawdzenie.

## Open Risks & Assumptions

- Plan S-05 musi ustalić, co się dzieje, gdy autor usuwa utwór wylosowany do trwającego głosowania.
- Migracja na hostowanym Supabase musi wejść przed wdrożeniem aplikacji; wymaga osobnej zgody.
- Utwór, którego nie ma w sieci, nie wejdzie do puli.
- Po błędzie z serwera formularz wraca pusty.

## Success Criteria (Summary)

- Każdy członek dodaje utwór i widzi tę samą pulę.
- Osoba spoza zespołu nie czyta puli ani do niej nie pisze.
- Utwór usuwa tylko ten, kto go dodał.
