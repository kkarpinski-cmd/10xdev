---
date: 2026-12-26T23:28:20+0100
researcher: Claude Code
git_commit: 8177423c1689565f2a7b5227ddc2f1dfb5058f3e
branch: skip-member-in-round
repository: 10xdev
topic: "S-08: pominięcie osoby w bieżącej rundzie głosowania"
tags: [research, codebase, voting-rounds, song-ratings, band-members]
status: complete
last_updated: 2026-12-26
last_updated_by: Claude Code
---

# Research: S-08 — pominięcie osoby w bieżącej rundzie

## Research Question

Co w obecnym kodzie trzeba zmienić, żeby członek mógł oznaczyć, że nie głosuje w bieżącej rundzie, a owner mógł pominąć osobę, która nie głosuje? Zasady 1–6 są w `context/foundation/roadmap.md` (S-08).

## Summary

- Baza nie zapisuje pominięcia. Potrzebna jest nowa tabela powiązana z rundą i funkcje do pominięcia oraz powrotu.
- Aplikacja nie ma imion ani listy członków. Członek czyta z `band_members` tylko własny wiersz, a rejestracja zapisuje tylko e-mail i hasło. To największa część zmiany.
- „Ile osób zagłosowało” liczy `count_round_voters`, a „z ilu” liczy `count_band_members`. Druga funkcja decyduje też o starcie rundy, więc pominięć nie można odjąć w niej. Postęp rundy potrzebuje osobnej liczby osób głosujących.
- `rate_song` przyjmuje ocenę od każdego członka. Trzeba ustalić, co robi, gdy ocenia osoba pominięta.
- Runda nie ma stanu „zakończona”: zapisana runda trwa, a anulowanie ją usuwa. Zasada 6 (koniec rundy i setlista) należy więc do S-07. W S-08 po pominięciu ostatniej brakującej osoby runda trwa, a postęp pokazuje komplet głosów.

## Detailed Findings

### Runda i oceny w bazie

- Zespół ma najwyżej jedną rundę; anulowanie usuwa jej wiersz (`supabase/migrations/20261227120000_create_voting_rounds.sql:1-11`, `:173-175`). Tabela pominięć z `on delete cascade` do `voting_rounds` spełnia zasadę 1 bez dodatkowego czyszczenia.
- `start_voting_round`, `cancel_voting_round`, `set_setlist_size`, `remove_song_from_pool` i `rate_song` blokują najpierw wiersz zespołu przez `for no key update` (`20261227120000_create_voting_rounds.sql:107,171,229,270`; `20261228120000_create_song_ratings.sql:120`). Funkcje pominięcia i powrotu muszą brać tę samą blokadę. Inaczej dwie osoby mogą pominąć się naraz i złamać zasadę 5, a ostatnia ocena może minąć się z pominięciem i złamać zasadę 3.
- `join_band_by_invite` nie bierze tej blokady (`20261224120000_create_band_invites.sql:113-127`). Dla zasady 5 to bezpieczne, bo nowa osoba tylko zwiększa liczbę głosujących. S-07 musi to sprawdzić osobno przy zamykaniu rundy.
- Warunek „osoba skończyła” jest wpisany wewnątrz `count_round_voters` (`20261228120000_create_song_ratings.sql:161-176`). Zasada 3 potrzebuje tego samego warunku, a S-07 też z niego skorzysta. Warto wydzielić go do wspólnej funkcji.
- Oceny usuwa kaskada po anulowaniu rundy lub usunięciu konta (`20261228120000_create_song_ratings.sql:8-12`). Samo pominięcie może ich nie ruszać.

### Liczby pokazywane zespołowi

- `countVotes` łączy `count_round_voters` z `count_band_members` (`src/lib/services/song-ratings.ts:73-84`).
- Wynik trafia do paska rundy „X of Y people have voted” (`src/components/bands/VotingRoundStrip.astro:35-44`), podsumowania „Waiting for N more people” (`src/components/bands/RateSongs.tsx:326-331`) i odpowiedzi endpointu ocen (`src/pages/api/bands/[id]/voting-round/rate.ts:64`).
- `count_band_members` służy też do sprawdzenia, czy można zacząć rundę (`src/pages/bands/[id].astro:48-58`). Tam muszą się liczyć wszyscy członkowie.

### Tożsamość i lista członków

- Polityka `band_members_select_own` pokazuje tylko własny wiersz (`supabase/migrations/20261007220000_create_bands.sql:29-32`).
- `getMyBand` i `listMyBands` na tym polegają: czytają `band_members` bez filtra po użytkowniku (`src/lib/services/bands.ts:289-293`, `:317-319`). Poszerzenie polityki dałoby `maybeSingle()` kilka wierszy, czyli błąd, a na dashboardzie powtórzone zespoły. Bezpieczniejsza jest osobna funkcja `security definer`, tak jak `count_band_members`.
- Rejestracja przekazuje do Supabase tylko e-mail i hasło (`src/pages/api/auth/signup.ts:6-13`). W `src/` nie ma użycia `user_metadata` (sprawdzone przez `git grep`), a w migracjach nie ma tabeli profili.
- Jedyne miejsce, które pokazuje tożsamość, to nawigacja z własnym e-mailem (`src/components/AppNavPanel.astro:12,50-54`).
- Istniejące konta nie mają imienia, więc każde rozwiązanie z imieniem potrzebuje sposobu na jego uzupełnienie.

Możliwe źródła nazwy osoby:

| Opcja          | Zakres pracy                                                                     | Skutek                                                                               |
| -------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| E-mail         | Najmniejszy: funkcja czytająca `auth.users`                                      | Zespół poznaje adresy wszystkich członków                                            |
| Imię konta     | Tabela profili, pole przy rejestracji, uzupełnienie dla istniejących kont        | Jedno imię we wszystkich zespołach                                                   |
| Imię w zespole | Kolumna w `band_members`, pole przy tworzeniu zespołu i dołączaniu, uzupełnienie | Imię może się różnić między zespołami; zmienia `create_band` i `join_band_by_invite` |

### Interfejs

- Strona zespołu nie ma listy osób (`src/pages/bands/[id].astro:111-153`).
- Po zapisie w tle `refreshBandPage` podmienia tylko `voting-round`, `song-pool` i warunkowo `setlist-size` (`src/lib/refresh-band-page.ts:2-3`). Lista osób w `voting-round` odświeży się sama; lista poza nim wymaga dopisania regionu.
- `CancelRoundButton` i `changeVotingRound` dają gotowy wzorzec akcji: potwierdzenie, zapis w tle, odświeżenie paska i powiadomienie (`src/components/bands/CancelRoundButton.tsx:20-30`, `src/lib/change-voting-round.ts:11-29`).
- Endpointy odmawiają przez `?roundError=` i pokazują tylko znane komunikaty (`src/pages/api/bands/[id]/voting-round/cancel.ts:9-10,31-41`).
- Pasek ma dziś dla osoby stany: bez ocen, w trakcie i po ocenach (`src/components/bands/VotingRoundStrip.astro:25-29`). Dojdzie stan „nie głosujesz w tej rundzie” z powrotem do głosowania. Ekran oceniania też musi go obsłużyć.
- Nowy układ wymaga najpierw referencji z Mobbina i akceptacji użytkownika (`AGENTS.md`, sekcja UI).

### Prywatność

- Członkowie widzą dziś tylko liczbę osób, które skończyły. To decyzja użytkownika z S-06.
- Zasada 4 dodaje jawność tego, kto nie głosuje. Owner musi też wiedzieć, na kogo runda czeka, żeby wybrać osobę do pominięcia. Oceny i średnie nadal pozostają ukryte.

### Testy

- Wzorce: `test/song-ratings.test.ts` i `test/song-ratings-http.test.ts` (test-plan §6.2 i §6.4). Nowy plik HTTP trzeba dopisać do `test:http` w `package.json` i do `exclude` w `vitest.config.ts`.
- Obecne asercje „X of Y people have voted” (`test/song-ratings-http.test.ts:168-192`) opisują rundę bez pominięć i powinny przejść bez zmian.
- Sprzątanie testów usuwa członków, zespoły i użytkowników (`test/helpers/remove-created-rows.ts:99-111`). Nowe tabele muszą usuwać się kaskadowo razem z zespołem i kontem.
- Do sprawdzenia: zasady 1–5, obcy i zwykły członek w roli ownera, dwa równoczesne pominięcia, nieaktualne `roundId`, bezpośrednie zapisy do tabeli.

## Architecture Insights

- Zapisy idą tylko przez funkcje `security definer`, a bezpośrednie są zamknięte politykami.
- Nowa tabela wymaga jawnego `grant select` (`supabase/migrations/20261228130000_grant_table_access.sql:1-12`).
- Id rundy w argumencie chroni przed działaniem ze starej strony na nowszej rundzie (`20261227120000_create_voting_rounds.sql:144`).
- Komunikaty odmowy są takie same dla obcego i dla nieistniejącego zespołu, żeby nie dało się sprawdzać identyfikatorów.

## Historical Context (from prior changes)

- `context/archive/2026-12-25-owner-starts-voting-round/plan-brief.md:24` — S-08 wydzielono, bo wymaga głosów, imion i listy członków. Nadal aktualne: głosy już są, imion i listy brak.
- `context/archive/2026-12-26-member-rates-round-songs/change.md` — „Zespół widzi, ile osób skończyło, bez cudzych ocen i średnich”. Nadal aktualne.
- `context/foundation/roadmap.md`, S-05 — osoba, która dołączy po starcie, też głosuje. Można ją pominąć na tych samych zasadach.

## Related Research

Brak wcześniejszego researchu o członkach lub pominięciach.

## Open Questions

Rozstrzygnięte przez użytkownika 2026-12-26 (szczegóły w `change.md`):

1. Nazwa osoby to imię konta, podawane przy rejestracji i uzupełniane raz przez istniejące konta.
2. Oceny osoby pominiętej zostają zapisane, ale nie liczą się do setlisty, dopóki jest pominięta.
3. Cały zespół widzi, kto zagłosował, kto jeszcze nie i kto nie głosuje, bez ocen.

Do planu:

- Czy osoba pominięta wraca przyciskiem, czy samą oceną utworu. Od tego zależy zmiana w `rate_song`.
- Aktualizacja PRD (US-01, FR-008) i roadmapy zgodnie z S-08.
