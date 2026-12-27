---
project: JamSet
version: 1
status: draft
created: 2026-09-18
context_type: greenfield
product_type: web-app
target_scale:
  users: small
timeline_budget:
  mvp_weeks: 7
  hard_deadline: 2026-11-04
  after_hours_only: true
---

## Vision & Problem Statement

Małe zespoły muzyczne (duet lub kilka osób) przed wspólnym jamem lub próbą zaczynają od pustej kartki — nie wiedzą, od jakich utworów zacząć. Propozycje utworów trafiają do Messengera i giną w historii wiadomości. Brakuje jednego miejsca na koordynację, asynchroniczne propozycje i wspólną decyzję przed spotkaniem.

Wspólna playlista w zewnętrznej usłudze streamingowej lub notatka w Docs nie wystarcza: zespół potrzebuje procesu, w którym członkowie w swoim czasie budują pulę utworów, a głosowanie uruchamiane przez ownera losuje podzbiór do oceny — tak powstaje setlista na następną próbę.

## User & Persona

**Primary persona:** Muzyk w małym zespole hobbystycznym (2+ osób) — nie ograniczone do jednego kręgu znajomych twórcy. Spotyka się z zespołem na jamy/próby. W momencie planowania następnego spotkania chce szybko ustalić, co grać, zamiast przeszukiwać Messenger lub zaczynać od zera.

## Success Criteria

### Primary

- Zespół przechodzi pełny cykl: logowanie → zespół → asynchroniczne dodawanie utworów do puli → owner uruchamia głosowanie (losowe 10 z puli) → członkowie głosują po kolei → po głosach wszystkich głosujących: wynik setlisty na próbę; niewybrane utwory zostają w puli.

### Secondary

- Zaproszenie do zespołu linkiem (gdy starczy czasu po core flow).

### Guardrails

- Prywatność zespołu — tylko członkowie widzą pulę, głosowanie i wyniki.
- Uczciwość głosowania — każdy członek głosuje raz w rundzie; wynik setlisty jest przewidywalny i zgodny z regułą.

## User Stories

### US-01: Zespół ustala setlistę przez pulę i rundę głosowania

- **Given** zalogowany członek zespołu i utwory dodane do puli we własnym czasie
- **When** owner uruchamia głosowanie (system losuje 10 utworów z puli), członkowie dostają powiadomienie i głosują po kolei przez utwory, a po oddaniu głosów przez wszystkich głosujących system stosuje regułę zespołu
- **Then** wszyscy członkowie dostają wiadomość z utworami wchodzącymi na następną próbę; utwory niewybrane zostają w puli

#### Acceptance Criteria

- Tylko owner może uruchomić rundę głosowania
- Gdy pula ≥ 10: losowane jest 10 utworów; gdy pula < 10: głosowanie obejmuje wszystkie dostępne utwory z puli
- Każdy głosujący członek (w tym owner) ocenia każdy wylosowany utwór skalą 1–5, przechodząc po kolei
- Członek może zaznaczyć, że nie głosuje w bieżącej rundzie, a owner może pominąć osobę, która jeszcze nie skończyła; ktoś musi głosować
- Pominięta osoba może wrócić do końca rundy; dopóki jest pominięta, jej oceny nie liczą się do setlisty
- Setlista = top N utworów z rundy według średniej ocen (np. 3 z 10), zgodnie z regułą zespołu; przy równej średniej wyżej stoi utwór z większą liczbą piątek, a potem wcześniej dodany do puli
- Setlista powstaje dopiero po zagłosowaniu przez wszystkich głosujących członków, czyli bez osób pominiętych; ostatnia brakująca ocena lub pominięcie ostatniej brakującej osoby od razu kończy rundę i tworzy setlistę
- Wszystkie utwory z rundy, także wybrane, zostają w puli na następną rundę
- Tylko członkowie zespołu widzą pulę, głosowanie i wyniki

## Functional Requirements

### Authentication

- FR-001: User can register with a name, email and password, and log in with email and password. Band members see the name. Priority: must-have
  > Socrates: No counter-argument; it stands as written.

### Bands

- FR-002: User can create a band and becomes its owner. Priority: must-have
  > Socrates: No counter-argument; it stands as written.
- FR-003: User can join a band via invite link. Priority: must-have
  > Socrates: No counter-argument; it stands as written.
- FR-011: Owner can configure the band's selection rule (e.g. how many songs from the voting round make the setlist). Priority: must-have
  > Socrates: No counter-argument; it stands as written.

### Song pool

- FR-004: Member can add a song (title, artist, external link) to the band pool at any time. Priority: must-have
  > Socrates: No counter-argument; it stands as written.
- FR-010: Songs not selected in a voting round remain in the pool for the next round. Priority: must-have
  > Socrates: No counter-argument; it stands as written.

### Voting rounds

- FR-005: Owner can start a voting round; system randomly selects 10 songs from the pool. Priority: must-have
  > Socrates: No counter-argument; it stands as written.
- FR-006: Member receives notification when a voting round starts. Priority: must-have
  > Socrates: No counter-argument; it stands as written.
- FR-007: Member (including owner) can rate each song in the active round 1–5, proceeding through songs one by one, or opt out of the round; the owner can skip a member who has not finished. Priority: must-have
  > Socrates: No counter-argument; it stands as written.
- FR-008: System builds rehearsal setlist when all members who vote in the round have voted, selecting top N songs from the round by average rating per the band's rule (e.g. top 3 of 10). With equal averages, the song with more fives comes first, then the one added to the pool earlier. The last missing rating, or skipping the last missing member, ends the round at once. The selected songs stay in the pool too. Priority: must-have
  > Socrates: No counter-argument; it stands as written.
- FR-009: All members receive notification with the setlist result after voting completes. Priority: must-have
  > Socrates: No counter-argument; it stands as written.

### Setlists

- FR-012: User can view the current rehearsal setlist. Priority: must-have
  > Socrates: No counter-argument; it stands as written.

## Non-Functional Requirements

- Powiadomienia o starcie głosowania i wyniku setlisty są widoczne in-app dla członków zespołu (MVP bez powiadomień poza aplikacją).
- Tylko członkowie zespołu mają dostęp do puli, rund głosowania i wyników (prywatność zespołu).

## Business Logic

Aplikacja wybiera utwory na następną próbę, losując do 10 pozycji z puli zespołu, zbierając oceny 1–5 od wszystkich głosujących członków i promując top N według średniej do setlisty, a niewybrane utwory zostawiając w puli.

Wejścia: pula utworów zespołu, reguła wyboru (N), losowy podzbiór (do 10), oceny członków 1–5. Wynik: setlista na następną próbę + utwory pozostałe w puli. Użytkownik napotyka regułę, gdy owner uruchamia głosowanie, a po głosach wszystkich głosujących widzi wynik setlisty.

## Access Control

- **MVP auth:** email + hasło (proste logowanie)
- **Później (poza MVP):** logowanie przez zewnętrznego dostawcę tożsamości (OAuth) — opcjonalne rozszerzenie, nie w pierwszej wersji
- **Role owner:** tworzy zespół; jedyny może uruchomić głosowanie
- **Role member:** dodaje utwory do puli we własnym czasie; głosuje, gdy owner uruchomi rundę głosowania
- **Zakres zespołu:** 2+ użytkowników w ramach jednego zespołu/bandu

## Non-Goals

- Integracja z zewnętrzną usługą odsłuchu / katalogiem muzycznym in-app — link zewnętrzny w MVP wystarcza; odsłuch poza aplikacją.
- Powiadomienia poza aplikacją (np. email, push) — MVP ogranicza się do powiadomień in-app.
- Natywna aplikacja mobilna — MVP to aplikacja webowa.
- Publiczne wyszukiwanie zespołów — dołączenie tylko przez zaproszenie.

## Open Questions

Brak otwartych pytań w wersji roboczej — wszystkie checkpointy z `/10x-shape` zaakceptowane 2026-09-18.
