# Join Band by Invite — Plan Brief

> Full plan: `context/changes/join-band-by-invite/plan.md`

## What & Why

Owner dostaje link, którym zaprasza zespół, a osoba z linkiem dołącza po potwierdzeniu. Bez drugiego członka runda głosowania nie sprawdza niczego poza głosem ownera. Ta sama zmiana dowodzi ryzyka #7: zaproszenie wpuszcza tylko do swojego zespołu.

## Starting Point

Użytkownik może utworzyć zespół i zostaje jego ownerem. Do istniejącego zespołu nie da się dołączyć, a logowanie zawsze kończy się na `/`, więc zaproszenie zgubiłoby się po drodze.

## Desired End State

Anna kopiuje link do „Night Shift”. Bob otwiera go bez sesji, loguje się, wraca do zaproszenia i klika „Join band”. Trafia na stronę zespołu jako Member. Po wygenerowaniu nowego linku stary nie działa, a Bob pozostaje członkiem.

## Key Decisions Made

| Decision                | Choice                                        | Why (1 sentence)                                               |
| ----------------------- | --------------------------------------------- | -------------------------------------------------------------- |
| Ważność linku           | Jeden aktywny link, wielorazowy, bez terminu  | Jedna wiadomość na czacie wystarcza dla całego zespołu         |
| Kto zaprasza            | Tylko owner widzi, tworzy i wymienia link     | Jedna osoba kontroluje skład, od którego zależy głosowanie     |
| Unieważnianie           | Nowy link zastępuje stary, członkowie zostają | Wyciek zamyka jedno działanie                                  |
| Moment dołączenia       | Po kliknięciu „Join band”, nie przy otwarciu  | GET nie zmienia danych, a zespołu nie da się jeszcze opuścić   |
| Ponowne dołączenie      | Przenosi do zespołu i nie zmienia roli        | Owner nie traci roli po otwarciu własnego linku                |
| Zły lub wymieniony link | Ta sama strona 404 „Invite not found”         | Odpowiedź nie zdradza, czy link kiedyś istniał                 |
| Powrót po logowaniu     | Token w ciasteczku HttpOnly na 24 h           | Przetrwa rejestrację i nie pozwala przekierować poza aplikację |
| Testy                   | Vitest na danych i HTTP, bez Playwrighta      | Test-plan wskazuje integrację jako najtańszy wiarygodny poziom |

## Scope

**In scope:**

- Tabela `band_invites`, RLS i trzy funkcje bazy
- Tworzenie, kopiowanie i wymiana linku u ownera
- Strona zaproszenia, dołączanie i powrót po logowaniu
- Testy ryzyka #7 i aktualizacja test-planu

**Out of scope:**

- Termin ważności, limit użyć i zaproszenia od członków
- Lista członków, usuwanie i opuszczanie zespołu
- E-maile, Playwright i Vitest w CI
- Reguła dla osób dołączających w trakcie rundy (S-05)

## Architecture / Approach

Link zawiera losowy token zapisany w bazie, jeden na zespół. Uprawnienia i dołączenie rozstrzygają funkcje `security definer`; bezpośrednie zapisy pozostają zablokowane. Middleware zapamiętuje token przed logowaniem, a endpoint logowania odsyła z powrotem do zaproszenia.

## Phases at a Glance

| Phase                               | What it delivers                                   | Key risk                                                     |
| ----------------------------------- | -------------------------------------------------- | ------------------------------------------------------------ |
| 1. Baza, serwis i testy danych      | Udowodniona reguła zaproszeń bez interfejsu        | Zbyt szeroka polityka odczytu ujawni token                   |
| 2. Link u ownera                    | Tworzenie, kopiowanie i wymiana na stronie zespołu | Wydzielenie helpera HTTP nie może osłabić istniejącego testu |
| 3. Dołączanie i powrót po logowaniu | Pełna droga od linku do zespołu                    | Zgubienie zaproszenia lub zmiana zwykłego logowania          |

**Prerequisites:** lokalny Supabase, `.env` z kluczami lokalnymi i zgoda na `npx supabase db reset`, który usuwa lokalne dane.
**Estimated effort:** Trzy fazy; po fazach 2 i 3 potrzebne jest ręczne sprawdzenie.

## Open Risks & Assumptions

- Migrację na hostowanym Supabase trzeba zastosować przed wdrożeniem aplikacji; wymaga osobnej zgody.
- Kto dostanie przekazany dalej link, może dołączyć, dopóki owner go nie wymieni. Osoby, która już dołączyła, nie da się w S-02 usunąć.
- Powrót po rejestracji działa w tej samej przeglądarce przez 24 h; w innej trzeba otworzyć link ponownie.

## Success Criteria (Summary)

- Bob dołącza z linku, także zaczynając bez sesji, i widzi tylko zespół, do którego go zaproszono.
- Osoba bez aktualnego linku nie zostaje członkiem.
- Owner zachowuje rolę, a po wymianie linku dotychczasowi członkowie zostają.
