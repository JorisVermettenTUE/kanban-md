# Kanban MD

Een lokaal, volledig aanpasbaar Kanban-bord als desktop-app (Electron + React).
**Alle data wordt opgeslagen als gewone Markdown-bestanden** in een map die jij kiest. Je kunt die bestanden lezen,
doorzoeken en bewerken in elke editor. Je kunt de map ook in git, OneDrive of Dropbox zetten. Bewerk je een bestand
buiten de app, dan werkt het bord live bij.

![icoon](resources/icon.png)

## Features

**Organisaties / werkruimtes**
- Een aparte werkruimte per organisatie, bijvoorbeeld Werk, TU/e of Persoonlijk. Elke werkruimte is een eigen map met eigen borden.
- Wisselen gaat linksboven in de zijbalk of met **Ctrl+O**. Elke organisatie heeft een eigen naam, kleur en icoon.

**Borden & kolommen**
- Meerdere borden per werkmap, met een eigen icoon, achtergrondkleur of achtergrondafbeelding
- Kolommen toevoegen, hernoemen, kleuren, slepen, inklappen en sorteren
- WIP-limiet per kolom met waarschuwing; een kolom kan als "klaar" gelden (telt mee voor statistieken en sprints)
- Swimlanes per persoon, prioriteit of label

**Kaarten**
- Slepen tussen en binnen kolommen (ook tussen swimlanes)
- Markdown-beschrijving met editor (CodeMirror) en voorbeeldweergave
- Checklists (`- [ ]`) met voortgangsbalk, aan te vinken in de voorbeeldweergave
- Labels, prioriteit, deadline (met markering voor verlopen of bijna verlopen), toegewezen persoon
- **Bijlagen**: sleep bestanden op een kaart, plak een screenshot in de beschrijving of kies een bestand. Afbeeldingen
  krijgen een thumbnail en kunnen als cover dienen. Openen gebeurt met de standaard-app van Windows.
- Cover in een kleur of als afbeelding
- **Eigen velden** per bord: tekst, getal, datum, keuzelijst, vinkje, URL (optioneel zichtbaar op de kaart)
- Subtaken, links tussen kaarten via `[[Kaarttitel]]` (met terugverwijzingen), opmerkingen met tijdstempel
- Tijdregistratie met een start/stop-timer (**T**) en een **pomodoro-timer** (**P**, standaard 25/5 min, na 4 een lange
  pauze). De timer zweeft rechtsonder en geeft aan het eind een melding met geluid. De gewerkte tijd en het aantal pomodoro's komen op de kaart.
- Dupliceren, archiveren, verwijderen (naar `.trash`) en ongedaan maken met **Ctrl+Z**. Ongedaan maken van verwijderen zet ook de bijlagen terug.
- **Archief**: losse kaarten of een hele kolom archiveren. Per bord kun je ook **automatisch archiveren** van kaarten
  die al X dagen in een "klaar"-kolom staan. Het archief is doorzoekbaar en herstelbaar.
- Kaartsjablonen (bv. "Bugmelding") en "opslaan als sjabloon"

**Weergaven**
- Bord · Lijst/tabel (sorteerbaar, bulkbewerkingen) · Kalender (slepen naar een dag zet de deadline) · Statistieken
  (doorlooptijd, tijd per kolom, doorvoer per week, labels)

**Sprints (optioneel per bord, standaard uit)**
- Zet ze aan in Bordinstellingen of via Ctrl+K → "Sprints aanzetten"
- Sprints-tab: sleep kaarten van "Nog niet ingepland" naar een sprint om te plannen
- Sprint starten en afronden; onafgemaakte kaarten gaan naar de volgende sprint of terug naar "Nog niet ingepland"
- Story points (optioneel), sprintdoel, notities/retrospective in Markdown en een burndown-grafiek

**Snel vastleggen (overal in Windows)**
- Druk **Ctrl+Alt+K** in elk programma: er verschijnt een mini-venster om direct een kaart toe te voegen, met keuze van organisatie, bord en kolom
- Snelle notatie in de titel: `!hoog`, `@naam` en `morgen`, bijvoorbeeld *Verslag nakijken !hoog @Sanne morgen*
- Bij sluiten blijft de app in het systeemvak draaien, zodat de sneltoets blijft werken; optioneel start hij mee met Windows (Instellingen → Algemeen)

**☀️ Mijn dag**
- Eén overzicht van alles op jouw naam, over **alle borden en organisaties** heen: verlopen, vandaag, morgen, deze week,
  binnenkort (deadlines/events) en "bezig zonder deadline"
- Afvinken stuurt de kaart naar de klaar-kolom; klikken opent de kaart in de juiste organisatie en het juiste bord

**Agenda**
- Bij deadlines, events en kaarten met een deadline: **📅 Google Agenda** (opent Google Agenda met alles ingevuld) of
  **📥 Outlook (.ics)** (opent in Outlook of Windows Agenda, met herinnering)

**Focusmodus**
- Druk op **F** (of 🎯 in het kaartmenu, het kaartscherm of de zwevende timer) voor een rustig scherm met één kaart,
  een grote pomodoro- of vrije timer, de checklist om af te vinken en "Klaar → naar Klaar"
- Meldingen zijn gepauzeerd; de tijd wordt gewoon op de kaart geregistreerd en "Vandaag gefocust" telt mee
- Spatiebalk start of stopt, Esc sluit (de timer loopt door)

**Aanpasbaarheid**
- Licht/donker-schakelaar linksboven (of **Ctrl+Shift+L**); verder licht, donker of systeem, plus **eigen thema's** (alle kleuren instelbaar) en een accentkleur
- Lettergrootte, compacte modus en **eigen CSS** voor volledige vrijheid
- Per bord instellen welke info op een kaart staat
- Zoeken, filteren (labels, prioriteit, persoon, deadline) en **opgeslagen filters**
- **Command palette** (Ctrl+K) en **aanpasbare sneltoetsen**

**Extra's**
- Een bord exporteren naar één Markdown-bestand
- Een Trello-export (JSON) importeren: lijsten, labels, checklists en opmerkingen
- Optioneel: wijzigingen automatisch committen naar git in je werkmap, zodat je je hele bordgeschiedenis hebt

## Bestandsformaat

```
<werkmap>/
  workspace.md                   # app-instellingen (thema, sneltoetsen, ...)
  templates/*.md                 # kaartsjablonen
  boards/<bord>/
    board.md                     # kolommen, labels, velden, instellingen + bordnotities
    cards/<id>-<titel>.md        # één bestand per kaart
    archive/*.md                 # gearchiveerde kaarten
    attachments/<kaart-id>/...   # bijlagen
    sprints/<sprint>.md          # sprints (als ingeschakeld)
  .trash/                        # verwijderde items (handmatig te herstellen)
```

Voorbeeld van een kaart:

```markdown
---
id: mf3k2abc
title: Inlogpagina bouwen
column: doing
order: 2000
labels: [feature]
priority: high
due: 2026-12-15
assignee: Joris
sprint: sprint-1
points: 5
attachments: [ontwerp.png]
fields:
  klant: ACME
created: 2026-12-01T10:00:00.000Z
updated: 2026-12-01T12:30:00.000Z
---

Beschrijving in **Markdown**.

- [x] Ontwerp
- [ ] Implementatie

## Opmerkingen

### 2026-12-01 12:30 · Joris
Ziet er goed uit!
```

Een `.md`-bestand dat je zelf in `cards/` zet (ook zonder frontmatter) verschijnt automatisch op het bord.
Velden die de app niet kent, blijven bij het opslaan bewaard.

## Ontwikkelen

Vereist: Node.js 22 of nieuwer.

```powershell
npm install
npm run dev          # app starten met hot reload
npm test             # unit tests (opslaglaag)
npm run test:e2e     # end-to-end test met de echte Electron-app
npm run typecheck
npm run dist         # Windows-installer bouwen in release/
```

Projectstructuur:

- `src/main/`: Electron-hoofdproces. `storage/` doet alle Markdown-I/O, de watcher, export en import.
- `src/preload/`: de veilige API (`window.api`) naar de renderer
- `src/renderer/`: de React-UI (`views/`, `components/`, `store.ts`)
- `src/shared/`: types en helpers die main en renderer allebei gebruiken
- `tests/`: Vitest-unit tests en een Playwright-e2e-test

## Sneltoetsen (standaard)

| Actie | Toets |
| --- | --- |
| Command palette | Ctrl+K |
| Nieuwe kaart | N |
| Zoeken | / |
| Ongedaan maken | Ctrl+Z |
| Weergaven | 1–5 |
| Instellingen | Ctrl+, |
| Kaart selecteren | ← ↑ → ↓ |
| Kaart verplaatsen | Shift + ← ↑ → ↓ |
| Geselecteerde kaart openen / archiveren / verwijderen | Enter / E / Delete |
| Timer / pomodoro | T / P |
| Organisatie wisselen | Ctrl+O |
| Mijn dag | M |
| Focusmodus | F |
| Licht/donker | Ctrl+Shift+L |
| Snel vastleggen (overal in Windows) | Ctrl+Alt+K |

Alle sneltoetsen zijn aan te passen onder Instellingen → Sneltoetsen.
