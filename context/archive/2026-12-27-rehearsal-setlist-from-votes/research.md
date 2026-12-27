---
date: 2026-12-27T00:32:02+01:00
researcher: Claude Code
git_commit: fd07e5fb4f7c216715495c1ce7297030b315929c
branch: main
repository: 10xdev
topic: "S-07: setlista na próbę po głosach wszystkich głosujących"
tags: [research, codebase, voting-round, setlist, song-ratings, notifications]
status: complete
last_updated: 2026-12-27
last_updated_by: Claude Code
---

# Research: S-07 — setlista na próbę po głosach wszystkich głosujących

**Date**: 2026-12-27T00:32:02+01:00
**Researcher**: Claude Code
**Git Commit**: fd07e5fb4f7c216715495c1ce7297030b315929c
**Branch**: main
**Repository**: 10xdev

## Research Question

Co w obecnym kodzie i we wcześniejszych decyzjach określa, jak runda ma się kończyć setlistą: kiedy się zamyka, jak policzyć i przechować wynik, co dzieje się z pulą i jak członkowie dowiadują się o wyniku (US-01, FR-008, FR-009, FR-010, FR-012)?

## Summary

1. **Rundę kończy dziś tylko anulowanie.** Komplet głosów zmienia jedynie tekst na stronie, a oceny nadal można poprawiać.
2. **Zamknięcie mogą wywołać dwie istniejące funkcje:** `rate_song` (ostatnia brakująca ocena) i `skip_round_member` (pominięcie ostatniej brakującej osoby). Obie najpierw blokują wiersz zespołu, więc mogą zamknąć rundę w tej samej transakcji.
3. **Zapisana runda oznacza dziś trwającą rundę.** Od tego zależy dziewięć miejsc w SQL i trzy odczyty w serwisach (lista niżej).
4. **Rekomendacja:** zapisać setlistę w osobnych tabelach, a zakończoną rundę usunąć w tej samej transakcji. To zachowuje niezmiennik z punktu 3. Plan S-05 zapowiadał inne rozwiązanie, więc wybór trzeba zatwierdzić w planie.
5. **Pula nie wymaga zmian.** Losowanie nie usuwa utworów z puli.
6. **Pięć pytań produktowych czeka na użytkownika**, w tym remisy i poprawianie ocen (Open Questions).

## Detailed Findings

### Kiedy runda się zamyka

- Warunek: nie ma w zespole osoby, która nie jest pominięta i nie oceniła wszystkich utworów. Potrzebny sprawdzian istnieje: `has_rated_whole_round` (`supabase/migrations/20261230120000_skip_round_members.sql:35-54`).
- `rate_song` blokuje wiersz zespołu przed sprawdzeniem rundy (`20261230120000_skip_round_members.sql:215-225`), a `skip_round_member` tak samo (`:87-97`). Dwa jednoczesne ostatnie głosy wykonają się więc po kolei, a drugi zobaczy pierwszy.
- `skip_round_member` odmawia, gdy nie zostałby nikt głosujący (`:113-127`). Przy zamknięciu z tych dwóch funkcji co najmniej jedna osoba ma więc komplet ocen i średnia istnieje.
- `return_to_round` nie domyka rundy: nie można pominąć osoby z kompletem ocen (`:109-111`), a pominięta nie może oceniać (`:227-236`), więc wracającej zawsze czegoś brakuje.
- Osoba, która dołączy w trakcie rundy, też głosuje (`context/foundation/roadmap.md:152`).
- `join_band_by_invite` nie bierze blokady zespołu (`20261224120000_create_band_invites.sql:97-128`). Jeśli dołączenie zatwierdzi się po sprawdzeniu kompletu, wynik jest taki, jakby osoba dołączyła po zamknięciu. **Wniosek:** nie psuje to danych i nie wymaga blokady, ale plan powinien to zapisać, bo S-08 zostawił to do sprawdzenia (`context/archive/2026-12-26-skip-member-in-round/research.md:34`).
- Runda, która w chwili wdrożenia ma już komplet głosów, nie dostanie kolejnego zdarzenia zamykającego. Zamknie ją dopiero ponowna ocena, więc migracja powinna obsłużyć takie rundy. Stanu produkcji nie sprawdzałem.

### Jak policzyć wynik

- N to `bands.setlist_size`, domyślnie 3, zakres 1–10 (`20261226120000_add_setlist_size.sql:3-5`). Podczas rundy nie można go zmienić (`20261227120000_create_voting_rounds.sql:229-233`), a po niej można. Skład setlisty trzeba więc zapisać przy zamknięciu, a nie wyliczać przy odczycie.
- Długość: min(N, liczba utworów w rundzie) (`context/foundation/roadmap.md:204`).
- Oceny pominiętych osób zostają w `song_ratings`, ale nie liczą się do średniej (`roadmap.md:189`). Zapytanie musi je odfiltrować po `voting_round_skips`.
- Remis nie ma reguły. `context/foundation/test-plan.md:65` zabrania wymyślania jej bez decyzji.

### Gdzie „runda istnieje” znaczy „runda trwa”

SQL w `supabase/migrations/`:

| Miejsce                                             | Zależność                             |
| --------------------------------------------------- | ------------------------------------- |
| `20261227120000_create_voting_rounds.sql:9`         | `unique (band_id)`                    |
| `20261227120000_create_voting_rounds.sql:109`       | start odmawia, gdy runda istnieje     |
| `20261227120000_create_voting_rounds.sql:173`       | anulowanie usuwa rundę                |
| `20261227120000_create_voting_rounds.sql:231`       | blokada rozmiaru setlisty             |
| `20261227120000_create_voting_rounds.sql:272`       | blokada usunięcia wylosowanego utworu |
| `20261230120000_skip_round_members.sql:89` i `:163` | pominięcie i powrót                   |
| `20261230120000_skip_round_members.sql:217`         | ocena                                 |
| `20261230120000_skip_round_members.sql:283`         | lista osób                            |

Odczyty w `src/lib/services/`: `getVotingRound` z `.maybeSingle()` po samym zespole (`voting-rounds.ts:16-27`), `listBandIdsInVoting` bez filtra (`voting-rounds.ts:30-36`) i `inRound` z powiązanych `voting_round_songs` (`songs.ts:18`, `:34`).

### Jak przechować wynik

**A. Runda zostaje z `ended_at`.** Tak zapowiadał plan S-05 (`context/archive/2026-12-25-owner-starts-voting-round/plan.md:247`). Wymaga częściowego indeksu unikalnego i przejrzenia wszystkich miejsc z listy powyżej. Pominięty filtr da trwały znacznik „Voting”, błąd wielu wierszy albo utwór, którego nie da się usunąć. Zaletą jest historia rund i ocen.

**B. Osobna setlista, runda usuwana przy zamknięciu (rekomendacja).** Istniejące sprawdzenia działają bez zmian, a stara karta przeglądarki dostaje istniejącą odmowę „This voting round has already ended”. Kosztem jest trwała utrata ocen. PRD nie wymaga historii: FR-012 mówi o bieżącej setliście (`context/foundation/prd.md:99`). Jeśli średnie mają być widoczne, trzeba je zapisać przy zamknięciu.

Wymagania dla obu wariantów:

- **Usunięcie utworu.** `remove_song_from_pool` blokuje tylko utwory z rundy. Po jej końcu autor może usunąć utwór z setlisty. Kopia tytułu, wykonawcy i linku w setliście zachowa wynik bez blokowania puli. Klucz obcy z `on delete cascade` skracałby setlistę.
- **Dostęp.** Odczyt tylko dla członków przez RLS, odmowa bezpośrednich zapisów i jawny `grant select` dla `authenticated` (wzór: `20261228130000_grant_table_access.sql:1-12`).
- **Kaskada.** Tabele muszą znikać razem z zespołem, bo sprzątanie testów usuwa członków, zespoły i konta (`test/helpers/remove-created-rows.ts:91-123`).
- **Nazwa migracji.** Ostatnia ma znacznik `20261231120000`, późniejszy niż dzisiejsza data. Nowa musi mieć późniejszy, inaczej trafi przed migracje, od których zależy.

### Pula (FR-010)

- `start_voting_round` tylko zapisuje wylosowane utwory w `voting_round_songs` i nie usuwa ich z `songs` (`20261227120000_create_voting_rounds.sql:113-138`). Niewybrane utwory zostają więc w puli bez dodatkowego kodu.
- PRD nie mówi, czy **wybrane** utwory też zostają i mogą być wylosowane ponownie.

### Powiadomienie i widok (FR-009, FR-012)

- „Powiadomieniem” o starcie jest stan rundy widoczny po wejściu na stronę (`context/archive/2026-12-25-owner-starts-voting-round/plan.md:38`): pasek na stronie zespołu i znacznik „Voting” na dashboardzie. W `src` nie znaleziono stanu przeczytania ani odświeżania na żywo (wyszukiwanie: realtime, polling, localStorage, sessionStorage, visibilitychange, unread, seen_at).
- Istnieje tylko ustawienie rozmiaru setlisty. Nie ma widoku, typu ani stanu podglądu dla wyniku.
- `refreshBandPage` podmienia `voting-round`, `song-pool` i warunkowo `setlist-size` (`src/lib/refresh-band-page.ts:2-3`). Setlista musi trafić do jednego z tych regionów albo dostać własny, renderowany także wtedy, gdy jest pusty. Brak regionu powoduje pełne przeładowanie (`:26-30`).
- Nowy układ strony zespołu wymaga referencji z Mobbin i zgody użytkownika przed kodowaniem (`AGENTS.md`, sekcja UI).

### Co zmieni się na ekranie oceniania

- Endpoint oceny zwraca `countVotes` (`src/pages/api/bands/[id]/voting-round/rate.ts:66`). Gdy runda zniknie, lista osób jest pusta i obie liczby to `null` (`src/lib/services/song-ratings.ts:70-72`). Ostatni głosujący zobaczyłby „You can change your ratings until the round ends.” (`src/components/bands/RateSongs.tsx:352`), co byłoby nieprawdą. Odpowiedź potrzebuje sygnału, że runda się skończyła.
- Gdy odpowiedź na ostatnią ocenę zginie, ponowienie dostanie 409 i ogólny ekran zakończonej rundy. Ten ekran też powinien prowadzić do setlisty.
- „Everyone has voted.” (`RateSongs.tsx:336`) i przykład w `src/pages/dev/dashboard-states.astro:322-331` staną się nieosiągalne przy natychmiastowym zamknięciu.
- Komunikaty po pominięciu (`src/components/bands/RoundMemberButton.tsx:24-28`) nie wspominają, że runda się skończyła. Pytanie „They can come back until it ends.” (`:33`) myli, gdy pominięcie właśnie ją kończy.
- Po powrocie przyciskiem Wstecz strona zespołu odświeża się tylko, gdy zapamiętana wersja miała trwającą rundę (`src/pages/bands/[id].astro:181-185`). To obejmuje powrót po oddaniu ostatniego głosu.

### Testy

Przy natychmiastowym zamknięciu, według lektury kodu (testów nie uruchamiałem), do zmiany są cztery:

- `test/song-ratings.test.ts:296` — obie osoby oceniają wszystko, a potem owner anuluje rundę.
- `test/round-members.test.ts:130` — owner pomija siebie, gdy druga osoba skończyła.
- `test/song-ratings-http.test.ts:126` — oczekuje `{2,2}` i „Everyone has voted.”
- `test/song-ratings-http.test.ts:161` — oczekuje „2 of 2 people have voted”.

Dodatkowo:

- `test/song-ratings-http.test.ts:99-116` i `test/round-members-http.test.ts:95-98` porównują cały tekst między `#voting-round` a `#song-pool`, więc wstawienie tam setlisty je zmieni.
- Ryzyko #4 i setlistowe części #1 i #6 z `context/foundation/test-plan.md` stają się testowalne. Oczekiwane średnie trzeba wpisać ręcznie w teście (`test-plan.md:63`).
- Nowy plik HTTP trzeba dodać do `test:http` w `package.json` i do `exclude` w `vitest.config.ts`.

## Code References

- `supabase/migrations/20261230120000_skip_round_members.sql:35-54` — sprawdzian kompletu ocen
- `supabase/migrations/20261230120000_skip_round_members.sql:56-133` — pominięcie, miejsce zamknięcia
- `supabase/migrations/20261230120000_skip_round_members.sql:179-256` — ocena, miejsce zamknięcia
- `supabase/migrations/20261227120000_create_voting_rounds.sql:241-283` — usuwanie utworu
- `src/lib/services/song-ratings.ts:70-96` — liczba głosów i postęp
- `src/lib/refresh-band-page.ts:20-53` — podmiana regionów strony
- `src/lib/rate-songs-state.ts:70-79` — przejście do podsumowania

## Architecture Insights

- Reguły działają w funkcjach SQL `security definer`, bezpośrednie zapisy są zabronione, a serwisy powtarzają te same zdania błędów. Zamknięcie i wybór top N pasują do SQL, jako wewnętrzna funkcja bez `grant execute`, podobnie jak `has_rated_whole_round`.
- Funkcje zależne od rundy zaczynają od blokady `for no key update` na wierszu zespołu.
- Akcje na rundzie niosą jej id, więc stara karta nie zmieni nowej rundy.

## Historical Context (from prior changes)

- `context/archive/2026-12-25-owner-sets-setlist-size/plan.md:29-30` — krótsza setlista z małej rundy i remisy odłożone do S-07
- `context/archive/2026-12-26-member-rates-round-songs/change.md:17-21` — poprawianie ocen w trakcie rundy, bez cudzych ocen i średnich
- `context/archive/2026-12-26-skip-member-in-round/plan.md:29` — pominięcie ocen osoby pominiętej odłożone do S-07
- `context/archive/2026-12-26-skip-member-in-round/research.md:36` mówi, że usunięcie konta usuwa oceny. To prawda tylko po usunięciu członkostwa: `band_members.user_id` nie ma kaskady (`20261007220000_create_bands.sql:15`).
- `context/archive/2026-12-26-member-rates-round-songs/reviews/impl-review.md:54-66` — pominięte znalezisko: szybkie wyjście na iPhonie może zgubić oceny z kolejki. Taka osoba wstrzyma setlistę, ale owner może ją pominąć.

Rozbieżność: `context/foundation/test-plan.md:49` i `:63` mówią o głosach wszystkich członków, a nowsza PRD o głosach wszystkich głosujących. Obowiązuje PRD, test-plan trzeba poprawić przy okazji.

## Related Research

- `context/archive/2026-12-26-skip-member-in-round/research.md`

## Open Questions

Decyzje użytkownika, do rozstrzygnięcia w `/10x-plan`:

1. **Remisy.** Co decyduje przy równej średniej na granicy setlisty? Propozycja: więcej ocen 5, potem utwór wcześniej dodany do puli, potem id. Wynik jest wtedy powtarzalny i da się go wyjaśnić.
2. **Zamknięcie po ostatnim głosie.** Od razu, czy po potwierdzeniu? Natychmiastowe zamknięcie jest zgodne z PRD i zasadą 6 z S-08, ale ostatnia osoba nie poprawi już ocen (S-06 na to pozwala). Propozycja: od razu.
3. **Wybrane utwory.** Czy zostają w puli i mogą być wylosowane ponownie? Propozycja: zostają, bo PRD nie mówi o ich usuwaniu.
4. **Średnie na setliście.** Czy zespół je widzi? W zespole dwuosobowym średnia zdradza ocenę drugiej osoby. Propozycja: pokazać tylko kolejność.
5. **Powiadomienie i czas życia setlisty.** Czy wystarczy stan widoczny po wejściu na stronę, jak przy starcie rundy, czy potrzebne jest „nowe, nieprzeczytane”? Propozycja: stan na stronie i znacznik na dashboardzie, a setlista zostaje do końca następnej rundy.

Wybór techniczny do zatwierdzenia w planie: wariant A albo B przechowywania (rekomendacja: B).

Nie sprawdzano: stanu bazy produkcyjnej i wdrożonych tam migracji, treści Linear 10X-12, testów w uruchomieniu.
