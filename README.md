# Kanban MD

Een lokaal, volledig aanpasbaar Kanban-bord als desktop-app (Electron + React).
**Alle data wordt opgeslagen als gewone Markdown-bestanden** in een map die jij kiest. Je kunt die bestanden lezen,
doorzoeken en bewerken in elke editor. Je kunt de map ook in git, OneDrive of Dropbox zetten. Bewerk je een bestand
buiten de app, dan werkt het bord live bij.

![icoon](resources/icon.png)

**⬇ [Download de nieuwste versie](https://github.com/JorisVermettenTUE/kanban-md/releases/latest)**: gratis, voor Windows 10 en 11 (64-bit).

**📖 [Korte handleiding met plaatjes](HANDLEIDING.md)**: installeren en de eerste stappen.

> **Belangrijk: al je borden komen in een map die je zelf kiest.** De app heeft geen account en geen server. Maak daarom
> eerst een **nieuwe, lege map**, bijvoorbeeld `Documenten\Kanban\Werk`, en kies die in de app. Alles wat je maakt
> (borden, kaarten, bijlagen) staat daarna als gewone bestanden in die map. Wil je een back-up? Kopieer die map, of zet hem
> in OneDrive. Gooi je de map weg, dan zijn je borden ook weg.

## Installeren

1. Ga naar **[Releases](https://github.com/JorisVermettenTUE/kanban-md/releases/latest)** en klik onder *Assets* op
   **`Kanban-MD-Setup-<versie>.exe`** om hem te downloaden.
   - Waarschuwt je browser dat het bestand "niet vaak wordt gedownload"? Kies dan **⋯ → Behouden** (Edge) of
     **Toch downloaden** (Chrome).
2. Open het gedownloade bestand.
   - Windows toont waarschijnlijk **"Windows heeft uw pc beschermd"**. Dat komt doordat de installer niet ondertekend is
     (dat kost geld). Klik op **Meer informatie** en dan op **Toch uitvoeren**.
3. Kies **Alleen voor mij**. Dan heb je geen beheerdersrechten nodig. Klik daarna door de stappen en kies **Installeren**.
4. Start **Kanban MD** via de snelkoppeling op je bureaublad of in het Startmenu.

**Bijwerken naar een nieuwe versie:** staat er een nieuwe versie op GitHub, dan meldt de app dat vanzelf bij het opstarten, met
een knop **Downloaden**. Installeer de nieuwe installer over de oude heen. Je borden en je profiel blijven gewoon staan.

**Opnieuw installeren of een nieuwe pc?** Je organisaties zijn gewoon mappen en blijven bestaan. Klik op
**＋ Organisatie toevoegen** en kies de map waar ze in staan (bijvoorbeeld `Documenten\Kanban`): ze komen allemaal in één keer terug.

**Verwijderen:** Windows-instellingen → **Apps** → **Kanban MD** → **Verwijderen**. Je mappen met borden blijven bestaan; die
gooi je zelf weg als je ze niet meer nodig hebt.

## Aan de slag

1. **Maak een lege map** voor je borden, bijvoorbeeld `Documenten\Kanban\Werk`. Doe dit in Verkenner, of straks in het
   venster van de app met **Nieuwe map**. Kies géén map waar al andere bestanden in staan, zoals je hele `Documenten`-map:
   de app zet er dan zijn eigen bestanden tussen.
2. **Maak je profiel.** Rechtsboven op het startscherm vul je je naam in. Een foto, rol en kleur kunnen ook, maar dat hoeft niet.
3. Klik op **＋ Organisatie toevoegen** en kies de lege map uit stap 1. Geef de organisatie een naam, kleur en icoon.
   Bij je allereerste organisatie krijg je meteen een voorbeeldbord met uitleg; latere organisaties beginnen leeg.
4. **Werken met kaarten:**
   - Klik op **＋ Kaart toevoegen** onder een kolom (of druk op **N**) en typ een titel.
   - Klik op een kaart om hem te openen: beschrijving, checklist, deadline, prioriteit, labels, toewijzen en bijlagen.
   - **Sleep** kaarten naar een andere kolom, bijvoorbeeld van *Te doen* naar *Bezig* en *Klaar*.
   - **Rechtsklik** op een kaart voor snelle acties: openen, op Mijn dag zetten, verplaatsen, prioriteit, deadline, archiveren en verwijderen. Met **Ctrl + klik** zet je een kaart direct op Mijn dag (of haal je hem eraf).
5. **Meer borden of organisaties:**
   - Een nieuw bord maak je links met **＋ Nieuw bord**.
   - Wil je Werk, Studie en Privé gescheiden houden? Maak dan per onderdeel een eigen lege map en voeg die toe als organisatie.
     Wisselen doe je linksboven of met **Ctrl+O**.
6. **Handig:**
   - **☀️ Mijn dag**: zet kaarten van al je borden op je planning voor vandaag.
   - **Ctrl+Alt+K**: snel een kaart vastleggen, ook als de app op de achtergrond draait.
   - **Ctrl+K**: zoek een actie of kaart.
   - **Ctrl+Z**: maak je laatste actie ongedaan.
   - **Ctrl+Shift+L**: wissel tussen licht en donker.

**Waar staat wat?**
- Je borden en kaarten staan in de map(pen) die je zelf hebt gekozen, als Markdown-bestanden (zie [Bestandsformaat](#bestandsformaat)).
- Je profiel, foto en de lijst met je organisaties staan op je eigen pc, in `%APPDATA%\Kanban MD`.

**Samen werken?** Zet de map in OneDrive, Google Drive of Dropbox en deel hem. Zie [Samen werken](#samen-werken).

## Features

**Organisaties / werkruimtes**
- Een aparte werkruimte per organisatie, bijvoorbeeld Werk, TU/e of Persoonlijk. Elke werkruimte is een eigen map met eigen borden.
- Wisselen gaat linksboven in de zijbalk of met **Ctrl+O**. Elke organisatie heeft een eigen naam, kleur en icoon.
- Eén knop **＋ Organisatie toevoegen**: kies een lege map voor een nieuwe organisatie, of een map met een bestaande organisatie
  (bijvoorbeeld een gedeelde OneDrive-map) om hem te openen. Kies je een map **waar al je organisaties in staan** (bijvoorbeeld
  na opnieuw installeren of op een nieuwe pc), dan voegt de app ze allemaal in één keer toe. Een map met andere bestanden maar
  zonder organisatie wordt niet stilletjes een organisatie.
- Op het startscherm **sleep** je je organisaties in de volgorde die jij wilt; die volgorde zie je ook in de wisselaar linksboven. Een nieuwe organisatie komt onderaan.
- Borden **sleep** je omhoog of omlaag in de zijbalk. De volgorde staat in `boards/.order.json` in de organisatiemap, dus in een gedeelde organisatie ziet iedereen dezelfde volgorde.
- Op het startscherm bewerk (✎) of verwijder (🗑) je een organisatie zonder hem te openen. Verwijderen kan op twee manieren:
  alleen uit je lijst halen (de map blijft staan) of de hele map naar de Prullenbak. Dat laatste kan alleen als er niets anders
  in de map staat dan de organisatie zelf.

**👤 Je profiel**
- Eén profiel voor al je organisaties: naam, foto, rol, e-mail, telefoon, notitie en kleur. Bewerken kan rechtsboven op het
  startscherm, bij Instellingen → **Profiel** en bij jezelf in de Team-tab. Je maakt het één keer aan; bestaat er al een naam en
  teamkaart van je, dan neemt de app die over.
- Je **profielfoto** wordt vierkant bijgesneden en verkleind. Hij staat bij je naam op kaarten, in het team en bij opmerkingen.
  In elke organisatie komt een kopie in de map `photos/`, zodat anderen hem in een gedeelde organisatie ook zien.
- Je staat met je profiel in het team van elk bord, bovenaan met "ik", en je kunt jezelf er niet uit halen.
- Pas je je profiel aan, dan wordt het overal bijgewerkt. Verander je je naam, dan gaan je kaarten, afspraken en Mijn dag mee.
- Je profiel staat op je eigen pc (`config.json` en de map `photos` in de app-gegevens).

**Borden & kolommen**
- Meerdere borden per werkmap, met een eigen icoon, achtergrondkleur of achtergrondafbeelding
- Kolommen toevoegen, hernoemen, kleuren, slepen, inklappen en sorteren. Via **⋯ → Kolom links/rechts invoegen** zet je een nieuwe kolom vooraan of tussen andere kolommen
- Een kolom kan als "klaar" gelden (afvinken in Mijn dag zet een kaart daarheen)
- Rijen per persoon, prioriteit of label (Filter → Indeling)

**Kaarten**
- Slepen tussen en binnen kolommen (ook tussen swimlanes)
- Markdown-beschrijving met editor (CodeMirror) en voorbeeldweergave
- Checklists (`- [ ]`) met voortgangsbalk, aan te vinken in de voorbeeldweergave
- Labels, prioriteit, deadline (met markering voor verlopen of bijna verlopen), toegewezen persoon
- **Bijlagen**: sleep bestanden op een kaart, plak een screenshot in de beschrijving of kies een bestand. Afbeeldingen
  krijgen een thumbnail en kunnen als cover dienen. Openen gebeurt met de standaard-app van Windows.
- Cover in een kleur of als afbeelding
- Subtaken, ook achteraf: hang een bestaande kaart onder een andere (⑂ Bestaande kaart, of ⑂ subtaak maken van… bovenin de kaart). In de lijstweergave staan subtaken ingesprongen onder hun hoofdtaak
- Links tussen kaarten via `[[Kaarttitel]]` (met terugverwijzingen), opmerkingen met tijdstempel
- In een geopende kaart sluit **Enter** het venster, zolang je niet in een tekstveld typt
- Dupliceren, archiveren, verwijderen (naar `.trash`) en ongedaan maken met **Ctrl+Z**. Ongedaan maken van verwijderen zet ook de bijlagen terug. Wat langer dan **30 dagen** in `.trash` staat, ruimt de app vanzelf op (net als de Prullenbak van Windows), zodat de map en je OneDrive niet vollopen.
- **Archief**: losse kaarten of een hele kolom archiveren. Kaarten die **7 dagen** in een "klaar"-kolom staan, gaan
  standaard vanzelf naar het archief. Zo blijft Klaar kort. De termijn (nooit, 1, 7 of 30 dagen) kies je in het ⋯-menu
  van de Klaar-kolom of bij Bordinstellingen → Bord. Het archief is doorzoekbaar en herstelbaar. Wat langer dan
  **1 jaar** in het archief staat, gaat naar de prullenbak (`.trash`, nog 30 dagen terug te halen). Ook dat stel je per
  bord in: nooit, 6 maanden, 1 jaar of 2 jaar.

**Weergaven**
- Bord · Lijst/tabel (sorteerbaar, bulkbewerkingen) · Kalender (slepen naar een dag zet de deadline) · Deadlines · Team

**Sprints (optioneel per bord, standaard uit)**
- Zet ze aan in Bordinstellingen of via Ctrl+K → "Sprints aanzetten"
- Sprints-tab: sleep kaarten van "Nog niet ingepland" naar een sprint om te plannen
- Sprint starten en afronden; onafgemaakte kaarten gaan naar de volgende sprint of terug naar "Nog niet ingepland"
- Sprintdoel en notities/retrospective in Markdown

**Snel vastleggen (overal in Windows)**
- Druk **Ctrl+Alt+K** in elk programma: er verschijnt een mini-venster om direct een kaart toe te voegen, met keuze van organisatie, bord en kolom
- Snelle notatie in de titel: `!hoog`, `@naam` en `morgen`, bijvoorbeeld *Verslag nakijken !hoog @Sanne morgen*
- Bij sluiten blijft de app in het systeemvak draaien, zodat de sneltoets blijft werken; optioneel start hij mee met Windows (Instellingen → Deze pc → Snel vastleggen & opstarten)

**☀️ Mijn dag: plan je dag**
- **Mijn plan voor vandaag**: zet kaarten van alle borden en organisaties op je plan, sleep de volgorde, vink af (gaat naar Klaar) en zie je voortgang
- Kaarten zet je erop vanuit een bord: **Ctrl + klik**, **rechtsklik → Op mijn dag zetten** of **☀️ Op mijn dag zetten** in de kaart. Opgeslagen als `planned:` in de kaart, per persoon (`planned: { Joris: 2026-12-02 }`)
- Bovenaan typ je een **nieuwe taak voor vandaag**. Rechts in het veld staat op welk bord hij komt; klik erop om een ander bord te kiezen (al je borden, per organisatie). Je laatste keuze wordt onthouden
- Taken van een eerdere dag die nog niet af zijn, haal je met één knop naar vandaag

**📅 Agenda**
- Links in het menu: een maandkalender, net als de Kalender-tab van een bord, met de deadlines, gebeurtenissen en afspraken van al je borden en organisaties. Klik erop om de kaart of afspraak op zijn eigen bord te openen. Met **Deadlines & afspraken** zet je die aan of uit. **Scroll of veeg** omlaag voor de volgende maand en omhoog voor de vorige (ook in de Kalender-tab van een bord)
- Via **🃏 Kaartdeadlines** zet je per bord aan of je ook de kaarten met een deadline van dat bord wilt zien (standaard uit; per pc onthouden)
- Bij deadlines, afspraken en kaarten met een deadline: **＋ Google Agenda** (opent Google Agenda met alles ingevuld) of
  **＋ Outlook (.ics)** (opent in Outlook of Windows Agenda, met herinnering)

**Focusmodus**
- Druk op **F** of klik op 🎯 Focus in de zijbalk: een schermvullende, rustige timer zonder afleiding (15, 25, 45 of 60 minuten, of een timer die optelt), met pauzeren en hervatten
- Aan het eind van een ronde of pauze drie korte piepjes en een melding (uit te zetten bij Instellingen → Algemeen → Focus); na een ronde volgt een pauze. Sluit je het scherm, dan loopt de timer klein rechtsonder door
- **⤡ Klein venster** zet de timer in een eigen, zwevend widget dat altijd bovenop blijft; de app zelf blijft gewoon te gebruiken. **Spatie** = start/pauze, **⤢** = terug naar het grote scherm

**Aanpasbaarheid**
- Licht/donker-schakelaar linksboven (of **Ctrl+Shift+L**); verder licht, donker of systeem en een accentkleur
- Lettergrootte
- Per bord instellen welke info op een kaart staat
- Zoeken en filteren via dropdowns (labels, prioriteit, persoon, deadline, indeling), met één knop om alles te wissen
- **Opdrachten** (Ctrl+K: zoek naar elke kaart, elk bord en elke actie) en **aanpasbare sneltoetsen**
- Vragen als "Verwijderen?" verschijnen in de stijl van de app (ook in donker thema); **Enter** = ja, **Esc** = annuleren. Bij kaart verwijderen kun je **Niet meer vragen** aanvinken (weer aan te zetten bij Instellingen → Algemeen)
- Gaat er iets mis (bijvoorbeeld een map die niet bereikbaar is), dan zegt de app dat in gewone taal
- Instellingen in twee delen: **Deze organisatie** (uiterlijk, sneltoetsen, algemeen) en **Deze pc** (snel vastleggen, systeemvak, opstarten en het versienummer)

**👥 Samen werken**
- Deel een organisatie gratis met anderen via een gedeelde OneDrive-, Google Drive- of Dropbox-map (zie [Samen werken](#samen-werken))
- Zet hem aan bij Instellingen → Algemeen → **Gedeelde organisatie**; gedeelde organisaties hebben een 👥 op hun tegel
- Iedereen houdt een eigen naam, thema, sneltoetsen en Mijn dag

**Extra's**
- Een bord exporteren naar één Markdown-bestand

## Samen werken

Een organisatie is gewoon een map. Zet je die map in OneDrive (of Google Drive of Dropbox) en deel je hem, dan werkt
iedereen in dezelfde borden. Er is geen server of account nodig en het kost niets: de gratis versie van die diensten is
genoeg. Elke kaart is een eigen bestand en de app ziet wijzigingen van anderen vanzelf.

**Delen (jij)**
1. Zet de map van de organisatie in OneDrive, bijvoorbeeld `OneDrive\Kanban-Team`. Je kunt ook daar een nieuwe organisatie maken.
2. Zet in de app **Instellingen → Algemeen → Gedeelde organisatie** aan. De app waarschuwt als de map niet in een cloudmap
   lijkt te staan, of als er een andere organisatie van jou in dezelfde map staat.
3. Klik in Verkenner met rechts op de map → **Delen** en nodig de anderen uit met bewerkrechten.

**Meedoen (de anderen)**
1. Open de uitnodiging en kies in OneDrive bij de map **Snelkoppeling toevoegen aan Mijn bestanden**. De map komt dan op je pc.
   Zet hem daarna in Verkenner op **Altijd behouden op dit apparaat**.
2. Installeer Kanban MD zoals beschreven bij [Installeren](#installeren).
3. Maak je profiel aan (de app vraagt erom bij de eerste start) en kies linksboven bij de organisaties **Organisatie toevoegen…**
   met de gedeelde map. Je komt dan vanzelf in het team van elk bord.

Google Drive (15 GB gratis, zet de map op *offline beschikbaar*) en Dropbox (2 GB gratis) werken op dezelfde manier.
Gebruik wel allemaal hetzelfde soort account: delen tussen een persoonlijk Microsoft-account en een werk- of TU/e-account
synchroniseert vaak niet naar de pc. Werk- en schoolaccounts kunnen delen met mensen buiten de organisatie ook blokkeren.

**Je eigen dingen gescheiden houden**
- Alleen de map die je deelt is zichtbaar voor anderen. Je andere organisaties blijven gewoon van jou.
- Zet een persoonlijke organisatie nooit binnen de gedeelde map, en ook niet andersom.
- Je lijst met organisaties, Mijn dag over alle organisaties en Snel vastleggen bestaan alleen op je eigen pc.
- Je profiel staat op je eigen pc. Bij een gedeelde organisatie staan ook je thema, sneltoetsen en geluid op je eigen pc
  (`config.json` in de app-gegevens), niet in `workspace.md`. Zet je delen weer uit, dan gaan ze terug in `workspace.md`.
- Wat je op je dag zet, staat als `planned: { Joris: … }` in het kaartbestand. Anderen zien dat niet in de app, wel als ze het
  bestand zelf openen.

**Goed om te weten**
- Wijzigingen komen binnen een paar seconden tot een minuut door; het is geen live meetypen zoals in Google Docs.
- Passen twee mensen precies dezelfde kaart tegelijk aan, dan maakt de sync-dienst een conflictkopie. De app houdt de nieuwste
  versie, neemt de opmerkingen uit beide versies over en zet de andere versie in `.trash`, zodat je niets kwijtraakt. Je krijgt
  dan een melding, zodat je weet dat je even naar die kaart moet kijken.
- De app is alleen voor Windows; er is geen telefoonversie.

## Bestandsformaat

```
<werkmap>/
  workspace.md                   # naam, kleur, icoon van de organisatie, gedeeld ja/nee (+ je instellingen als hij niet gedeeld is)
  boards/<bord>/
    board.md                     # kolommen, labels, team, contacten, instellingen + bordnotities
    cards/<id>-<titel>.md        # één bestand per kaart
    archive/*.md                 # gearchiveerde kaarten
    attachments/<kaart-id>/...   # bijlagen
    sprints/<sprint>.md          # sprints (als ingeschakeld)
    events/*.md                  # deadlines en afspraken
  photos/                        # profielfoto's van teamleden
  .trash/                        # verwijderde items; na 30 dagen automatisch opgeruimd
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
attachments: [ontwerp.png]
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
npm run docs:screenshots  # screenshots voor HANDLEIDING.md opnieuw maken
npm run dist         # Windows-installer bouwen in release/
```

Projectstructuur:

- `src/main/`: Electron-hoofdproces. `storage/` doet alle Markdown-I/O, de watcher en de export.
- `src/preload/`: de veilige API (`window.api`) naar de renderer
- `src/renderer/`: de React-UI (`views/`, `components/`, `store.ts`)
- `src/shared/`: types en helpers die main en renderer allebei gebruiken
- `tests/`: Vitest-unit tests en een Playwright-e2e-test

## Sneltoetsen (standaard)

| Actie | Toets |
| --- | --- |
| Opdrachten (zoeken naar alles) | Ctrl+K |
| Nieuwe kaart | N |
| Zoeken | / |
| Ongedaan maken | Ctrl+Z |
| Weergaven (Bord, Lijst, Kalender, Sprints, Deadlines, Team) | 1–6 |
| Instellingen | Ctrl+, |
| Kaart selecteren | ← ↑ → ↓ |
| Kaart verplaatsen | Shift + ← ↑ → ↓ |
| Geselecteerde kaart openen / archiveren / verwijderen | Enter / E / Delete |
| Organisatie wisselen | Ctrl+O |
| Mijn dag | M |
| Kaart op Mijn dag zetten (of eraf halen) | Ctrl + klik op kaart |
| Focusmodus | F |
| Licht/donker | Ctrl+Shift+L |
| Snel vastleggen (overal in Windows) | Ctrl+Alt+K |

Alle sneltoetsen zijn aan te passen onder Instellingen → Sneltoetsen.

**Zoeken en filters per tab:** Bord, Lijst, Kalender en Sprints hebben zoeken en filters (Indeling alleen op het bord). Deadlines en Team hebben alleen zoeken: daar zoek je in deadlines/afspraken en in personen. Wissel je tussen kaarten, deadlines en personen, dan wordt de zoektekst leeggemaakt.
