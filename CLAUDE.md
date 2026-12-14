# Scout Card Builder - project briefing

You are continuing a build that was started in a different session. Read this whole file first.

## Who this is for / why
A high school or college football defensive staff wants a static website where they build **scout-team play cards**
from an opponent's scouting data. The defensive staff uses the cards to prepare the defense each week; the offensive scout team runs them.
The user is a coach, not a programmer: favor simple, robust, drag-and-drop-free-of-jargon UX, and explain things in football terms.

## Decisions already made with the user
- **Hosting:** GitHub Pages (static files only). No server, no build step. Data lives in `localStorage` with JSON export/import for sharing between coaches.
- **Code style:** plain classic `<script>` files (no ES modules, no bundler) so `index.html` also works by double-click from disk (`file://`).
  Everything hangs off one global `window.SB`. Each file is an IIFE. Keep it that way.
- **Scout data source:** Hudl breakdown export (Excel or CSV). Column names vary by program, so the importer needs auto-detection plus a mapping screen (saved for next time).
- **Outputs they need:** (1) screen mode for iPad/projector, (2) printed cards, one play per page, (3) a practice script with rep counts.
- **Route bank:** standard tree, numbers 0-9: 0 Hitch, 1 Flat, 2 Slant, 3 Comeback, 4 Curl, 5 Out, 6 Dig, 7 Corner, 8 Post, 9 Go. Plus a "more routes" row and a draw-your-own tool. Already coded in `js/core.js` (`SB.ROUTES`, `SB.ROUTES_MORE`).
- **Run first, pass later.** Run concepts are generated from templates (OL/back assignments are nearly the same for every team). Passing uses the route bank.

## Feature spec (what the finished site does)
1. **Builder:** pick a formation from a menu (48 formations from the user's PDF), pick a backfield set (separate picker, the PDF leaves the backfield blank), ball on hash L/M/R, personnel auto-computed.
   - Click a receiver/back -> bottom tray shows routes 0-9 as little thumbnails (+ more routes, flip in/out, custom draw). Click an OL -> block options (base, zone, down, reach, pull-kick, pull-wrap, pass set). Click QB -> handoff, toss, drops, rollouts.
   - Free-draw tool (freehand, simplified with `SB.simplify`, optional smoothing) for routes/blocks/motion/ball paths. Drag players (their lines move with them), drag line points, click midpoints to add points, Delete key, undo/redo, mirror play, flip view (defense/offense).
   - Apply a **run concept** to the formation: choose concept + direction, the template draws everything; user then edits.
2. **Library:** cards per opponent, thumbnails, search/filter (opponent, concept, formation, tag), duplicate, delete, multi-select to print or add to a script, JSON backup/restore, PNG export.
3. **Import scout data:** upload Hudl file -> detect columns -> map their formation names and play names to ours (user teaches an alias once, it is remembered) -> tendency report (snaps, % of runs, YPC, explosive %, success by down/distance, hash) -> **auto-build cards for the top N run plays**, each in the formation(s) the opponent actually runs it from, with the stats printed on the card.
4. **Present mode:** full-screen card, arrow keys/swipe to step through, notes toggle.
5. **Print:** one card per page, landscape, header (opponent, play name, formation, concept, hash, personnel, rep #), big diagram, tendency line, coaching notes. Color or black-and-white (ink saver).
6. **Practice script builder:** periods (e.g. Inside run, Outside run, Gap/Power, 3rd down), cards + rep counts, auto-build weighted by the opponent's real play frequency (use `SB.apportion`), reorder, number every rep, mix/shuffle option, print table, step through rep-by-rep in present mode.
7. **Settings:** team name, sheet orientation, hash standard (HS 8.9 yd / NCAA 10 / NFL 3.08), print color, route-tree names, data backup/restore.
8. Later ideas (do NOT build unprompted): Hudl clip links per play, coach notes/tells, pass-play auto-build, defensive-front ghost overlay (their run sheet is drawn vs Rocky / Over Stack / Under), shared opponent database through a Google Sheet.

## Coordinate conventions (important, easy to get wrong)
- World space = the formation PDF's *page space*: **x + is page-right, y + is downfield (toward the defense), backfield is negative y**, ball at (0,0), 1 unit = 1 yard.
- Default view ("defense view") matches the user's PDFs: offense on top facing down the page. `SB.settings.view = 'offense'` rotates 180 degrees.
- **ASSUMPTION TO CONFIRM WITH THE COACH:** in the user's sheets page-left is the *offense's right* (defense's viewpoint). `SB.rightSign()` returns -1 for that and is the single place that decides it (setting `sheetView`). It matters for importing Hudl "Right/Left" values, OL labels (LT/RT) and X/Z receiver labels.
- Formation data in `js/data/formations.js` is in the PDF's diagram units (`u`, 1 = one OL spacing; `v` = 0 on the line, 1 = off the ball). `SB.uToX` converts to yards (splits outside the box are stretched 1.5x).
- A play object: `{id,name,opponentId,formation,backfield,hash,players[],assignments[],concept,notes,tags,stats,created,updated}`.
  Player `{id,type:'OL'|'QB'|'RB'|'FB'|'TE'|'WR',x,y,label,center?}`. Assignment `{id,pid,kind:'route'|'block'|'run'|'motion'|'ball',pts:[{x,y}] (does not include the start point),end:'arrow'|'block'|'none',dash,smooth,thin,routeNum?}`.

## Status at hand-off
### Done and rendering correctly
- `js/data/formations.js` - all 48 formations, **extracted from the vector shapes in the user's PDF** (`tools/extract_formations.py` -> `tools/gen_formations_js.py`; re-run if the PDF changes). Visually checked against the PDF: they match, including Tank (6 OL), Buffalo (7 OL + optional extra) and the TO/EO sets. Duplicate names on the sheet (Empty x4, Quads x4) became `empty-a..d`, `quads-a..d`.
- `js/util.js` (DOM helpers, geometry, smoothing, apportionment), `js/core.js` (backfields, labels, route bank, mirror, personnel, tight side), `js/field.js` (SVG field + player/assignment renderer, PNG export).
- `js/concepts.js` - 22 run-concept generators (see below). They run without errors in all formations tested.
- `tools/dev/` - contact-sheet harness. `cd tools/dev && npm i playwright` (or use an existing Playwright), then `node shot.js formations out.png 1500` or `node shot.js i out.png 1500` (concepts in an I-formation; also `gun`, `both`).

### Built in session 2 (2026-12-11), tested in the browser
- `index.html`, `css/style.css`, `js/store.js` (localStorage, settings, JSON backup merge/replace), `js/editor.js` (select/drag players + lines, handles, add-bend dots, freehand draw tool, tray: routes 0-9 + more + flip, OL blocks/pulls, QB ball/drops/rollout, back runs/lead/pass pro, receiver stalk/crack/jet motion, line editor; undo/redo; Delete/Esc/D/V keys), `js/app.js` (tabs, builder side panel, concept apply solid/flex, autosave, settings tab), `js/library.js` (grid, filters, open/duplicate/PNG/delete).
- Field fixes: per-play `depth` ('run' 12.5 yd / 'pass' 21 yd, auto-switches when a deep route is added); window width fits the formation; `SB.uToX` now 1.3 yd per OL spacing inside the box; larger circles; sideline ticks fixed for offense view; stalk blocks 2.2 yd and optional (setting `stalk`).
- Local testing: python `http.server` can't read ~/Downloads (macOS privacy), so copy the folder to a scratch dir and serve it there.

### Real Hudl export (from the coach)
the coach's real export (kept on his computer, outside this repo) - one sheet, 134 offensive snaps (55 runs). **Do not copy it into this repo** (it names a real opponent; the repo goes on GitHub). Columns used: PLAY #, ODK, QTR, YARD LN, HASH (L/M/R), OFF STR (L/R/BAL), PLAY DIR (L/R), DN, DIST, GN/LS, PLAY FAMILY (GAP, SWEEP, ZONE, DRAW, OPTION, RPO, DB, SO, QK...), PLAY TYPE (Run/Pass), RESULT, OFF FORM, OFF PLAY, PERSONNEL, MOTION DIR, OPP TEAM. BACKFIELD / BASIC FORMATION columns exist but are empty -> backfield must be picked by the coach (or a per-formation default).
OFF FORM values mostly match sheet names, with typos ("TIGHT BUCH"); also DOUBLES STACK, QUAFFLE, TRIO WING, TIGHT SPLIT that need alias mapping. Run OFF PLAY values: SWEEP, COUNTER, INSIDE ZONE, OUTSIDE ZONE, BD COUNTER, G WRAP, QB POWER, ZONE READ, JET SWEEP, SPEED OPTION, QB DRAW, QB SWEEP, QB COUNTER... (sweep, speed option, QB power/counter/draw have no concept template yet).

### Built in session 3 (2026-12-11): Hudl importer, tested with the real export
- `js/sheetreader.js`: own .xlsx reader (zip + browser `DecompressionStream`, no SheetJS, works offline) and CSV/TSV parser.
- `js/importer.js`: 5-step screen (File > Columns > Formations > Run plays > Report & cards). Column auto-detect (`SB.IMPORT_FIELDS` synonyms, saved to `data.importMap`); opponent from OPP TEAM; add-or-replace snaps per opponent in `data.scout[oppId]`; formation aliases `{f, bf}` and play aliases (concept id, '' = no card) remembered in `data.aliases`; typo names follow a matched look-alike; backfield auto-fixed to make 5 eligibles (`SB.fitBackfield`); tendency report (KPIs, run plays, down & distance, hash, formations); `SB.buildScoutCards` builds top N run plays x up to K formations, oriented to their OFF STR, PLAY DIR and HASH, back away from strength, `play.stats` (+ `stats.line`) shown in builder and library. Rebuilding updates stats only (key = opp|play|form).
- New concepts: Sweep, Speed Option, QB Power, QB Counter, QB Draw (`qbVariant` in concepts.js).
- Off-ball wing tucked just outside the tackle (|u| <= 3.3) is a TE (Tuff, Duff, Puff, Ace Invert -> 11 / 12 personnel).
- `sample-data/FAKE-hudl-sample.csv` (made-up). Real export stays out of the repo.
- Assumption to confirm: Hudl HASH / PLAY DIR / OFF STR L/R are the offense's left/right.
- Browser cache bit me during testing; before GitHub Pages add `?v=` to script tags (or the single-file build).

### Built in session 3b: print + present
- `js/print.js`: `SB.printCards(items, {preview})` - items are plays or `{play, rep, label}` (for practice scripts). One card per page via `#printArea` + `@media print`; `@page` size from `settings.orientation`; theme `bw` unless `printColor === 'color'`. `SB.cardMeta(play)` = shared header text.
- `js/present.js`: `SB.present(items, start)` full-screen overlay (Fullscreen API when allowed), arrows/space/swipe/buttons, N = notes, Esc closes. Same item format (shows "Rep n").
- Library: tick boxes on cards, Print / Present selected (or all shown). Builder: Print, Present buttons. Settings: printed page orientation.
- Tested: present stepping; print layout checked on screen by injecting the print CSS (real print dialog not testable in the pane).

### Built in session 3c: practice script (`js/scripts.js`)
- Script `{id,name,opponentId,date,mix,seed,periods:[{id,name,items:[{id,playId,reps}]}]}` in `data.scripts`.
- `SB.autoBuildScript(s, total)`: periods Inside run / Outside run / Gap-Power (by concept family; Misc goes to Inside) + 3rd down (~20% of reps, weighted by `stats.downs['3rd']`). Reps split with `SB.apportion` by real frequency; a play with several cards shares its weight by formation snaps.
- `SB.scriptReps(s)` numbers every rep (seeded shuffle inside each period when `mix`). Present rep-by-rep, printed table (`SB.printScriptTable`, portrait), print one card per play with its rep numbers. `SB.printNodes(pages, opts)` is the shared print helper.

### NOT built yet (in this order)
1. ~~Builder~~ done. ~~Importer~~ done (was step 3). ~~Print / present~~ done. ~~Practice script~~ done (was step 4).
3. `js/importer.js` (CSV/XLSX; vendor SheetJS into `lib/`; CSV parser can be hand-written), alias maps, tendency stats, auto card builder. Make a **fake** sample file in `sample-data/` for testing (label it fake).
4. `js/scripts.js` (practice script).
5. README with GitHub Pages steps; optional `tools/build-single.js` that inlines everything into one standalone HTML file.
6. Browser tests with Playwright for the main flows, and screenshots.

### Known problems in what exists (found when reviewing the last contact sheets; not fixed yet)
- **Concept templates are unverified against the user's sheet.** They are my interpretation of the standard schemes. Lead, Power, Counter, Zone, Stretch, Toss, Trap, Wham, Crunch are standard concepts and probably close; **Cut, Belly, Bend, Split Handback, Flip, Handback and Search are guesses** read from small thumbnails (`docs/reference/Offensive_Run_Concepts.pdf`, pages 1-4 are the user's sheet drawn vs Rocky / Over Stack / Under; pages 5-9 are a Seattle-style run-terms reference). Compare each against the PDF and fix, or ask the coach.
- Receiver **stalk blocks** are drawn 4.6 yd long and look like heavy poles; shorten to about 2-3 yd or make them optional.
- The field is too tall for run plays: the formation sits in the top third. Add a per-play depth (`run` ~13 yd vs `pass` ~22 yd) and make the view a little narrower (about +/-18 yd). Player circles could be slightly larger.
- Sideline tick code in `field.js` has a leftover unused variable; the ticks may be mirrored wrongly in offense view. Check.
- `SB.relabel` / label logic: X is the offense's left, Z the offense's right, TE = Y/U, extra WRs A/B/C, backs H/B and F. Check on formations like Trips Bunch.

### Session 4 (2026-12-11): live on GitHub Pages
- Repo `dutch2117-sys/scout-card-builder`, site https://dutch2117-sys.github.io/scout-card-builder/ (Pages from `main` root). Bump `?v=N` on every script/css tag in index.html each release.
- Site opens on a **Home** tab (tiles: Build a play / Import / Library / Practice script, recent cards, weekly steps). Click the brand to go home.
- **Builder starts blank: only the 5 OL** (`formation: ''`, `backfield: ''`; `SB.formationById('')` returns null, `buildPlayers` makes 5 OL). Picking a formation adds the rest (backfield via `SB.fitBackfield`, default uc1); run concepts appear once a formation is set. A blank card is not saved until it is edited. The last card is no longer reopened at startup (it is in the Library / Home "recent").

- Route number badges are hidden on drawn plays (`state.routeNums === true` to show); numbers stay in the route tray.
- **Run Book** tab (`js/runbook.js`, `data.runbook`): the coach's own drawing of a run concept per formation, saved per side (`solid` / `flex`, or `any` for balanced formations; the other direction is mirrored). `SB.applyRun(play, conceptId, dir, opts)` uses the drawing if there is one, else `SB.applyConcept`; used by the importer's `makeCard`, the Builder's Run buttons and formation rebuild (`exact: true` = backfield must match). The page lists runs from the scout data that have no drawing yet ("Draw it"), and "Update N cards" redraws cards already built (keeps name, notes, hash, stats). Backups merge Run Book drawings (newer wins).

- **Text boxes** on plays: `play.texts = [{id, x, y, text, size:'s'|'m'|'l', pid?}]` (with `pid` x/y are an offset from that player, drawn with a dotted leader line, moves with him). Builder: toolbar **Text** tool (T), or "+ Text" in a player's tray; drag to move, tray has size / tie-to-player / delete; empty boxes vanish on deselect. Drawn on screen, print and present; hidden in thumbnails. `SB.mirrorPlay` flips them.

- **Opponent breakdown panel** (`js/breakdown.js`, right side of the Practice script page, sticky): filters (runs/passes/all, down, distance 1-3/4-6/7+, hash, field: backed up = own -1..-15 / red zone = opp 1-20, formation) + situation chips (3rd & short ...). Lists their plays with counts, avg gain, success and per-formation "+ Formation n" chips (green = card exists, yellow = builds it via `SB.buildScoutCard(opp, play, form)`, grey = pass without a card or unmatched play). "Add to" a period or "+ New period: <situation>"; "Add their top N" splits a rep count by frequency (`SB.apportion`). Hudl YARD LN: negative = their own side.

- **Practice scripts start blank** (coach's request): no default periods, no "Fill from their tendencies" box. The coach adds a period (name box + quick-name chips), then plays (period's "+ Add a card" list or the breakdown panel, which only adds to existing periods). `SB.autoBuildScript` / `SB.DEFAULT_PERIODS` remain in scripts.js but are unused by the UI.

## Coach's answers (2026-12-11)
- **View: offense's point of view** - offense at the bottom, play going toward the TOP of the page. Default `settings.view = 'offense'` (cards, library, print, present). His formation PDF is drawn the other way (backfield above the line), which confirms page-left = offense's right (`sheetView: 'defense'` stays).
- **EO = End Over, TO = Tackle Over.**
- **Empty** (when Hudl just says Empty) = 3 WR one side, 2 WR the other, no TE -> `empty-a`.
- **Hash: high school** (`HS`, default).
- **Labels:** receivers **X, Z, Y, H**; backs **R** and **F** (`SB.relabel`). X = widest on offense left, Z = widest on offense right, then Y, H (TEs first, then slots), a leftover X/Z, and R for the back split out in empty.
- **Line spacing:** more room - `SB.uToX` is 1.6 yd per OL spacing inside the box.
- **Printed cards: black & white** (`settings.printColor` default `'bw'`). The screen stays in color.

## Open questions for the coach (ask, don't guess)
(1-4 below are answered above.)
1. Which side of the page is the offense's right in his formation sheet (assumption above)?
2. What do **EO** and **TO** stand for on the sheet? TO looks like "tackle over" (3 OL one side of the center). They are encoded exactly as drawn; names are only labels.
3. Empty A-D and Quads A-D: when Hudl just says "Empty", which variant should be the default? (Currently A.)
4. Hash standard: high school (default), college or NFL?
5. A **sample Hudl export** (a few rows, opponent name removed) - this decides the importer's column mapping. Ask for it before building `importer.js`.
6. Does he want the offense's blocking drawn differently against the three fronts on his sheet (Rocky / Over Stack / Under)? Currently ignored.

## Working agreements
- Show him results visually: render the contact sheet or a screenshot after each major piece and look at it before moving on.
- Do not commit or push unless he asks. When he is ready, create a GitHub repo, push, and turn on Pages (Settings > Pages > deploy from branch `main`, root).
- Keep football vocabulary the same as his sheets (solid / flex, Lead, Power O, Counter OF, Crunch, etc.). Concept abbreviations from his sheet are in `concepts.js` (`LDSL`, `LDFX`, `PWRSL`, `PWROP`, `CTROF`, `CTROFO`, `ZNSL`, `ZNFX`, `STR`, `STRFX`...).
- Solid = run toward the tight end / strength side; flex = away (`SB.tightSide`).

- **Team playbook (Firebase)** - `js/cloud.js` + `js/firebase-config.js` (`SB.FIREBASE_CONFIG`, null = off) + `docs/firebase-rules.txt` (Firestore rules; HEAD-COACH-EMAIL placeholder, the coach pastes them in the console).
  Google sign-in; only emails on `team/config {admins, coaches}` can read/write (head coach adds them in Settings > Team playbook). Free Spark plan, no billing.
  Signed in: `SB.store` switches to the team cache (`scoutCardBuilder.team.v1`); the browser's own cards stay under `scoutCardBuilder.v1` ("Copy to the team playbook" merges them up).
  Sync = diff on every `store.save` (`store.onSave`) per item (plays, scripts, runbook, opponents, scout, shared aliases/importMap/importDefaults) against a hash map of what the cloud has (`scoutCardBuilder.team.synced`); docs `{j: JSON, u, by}`; live `onSnapshot` listeners, unsent local edits win; deletes go to `trash` (Settings > Recently deleted > Restore). `SB.app.refresh(c)` redraws the open tab (waits while typing; the open card reloads unless edited in the last 4 s). Plays get `createdBy` / `updatedBy` (Library shows "by ...").
  Tested with an in-memory stand-in backend (`cloud.attach(backend)`); live on Firebase project `scout-card-builder` (2026-12-12), coach signed in as head coach and saw "Team ✓ saved". Rules in the console are docs/firebase-rules.txt with his Gmail.

- **Defensive fronts** (`js/defense.js`): `play.defense = {front:'base'|'tiger', players:[{id,x,y}]}` or null. Base and Tiger encoded from the coach's two diagrams (strength on page-left, u = OL spacings, y = yards; corners snap to the widest receiver). Open circles, no labels (his choice), draggable in the Builder (`data-def`, tray: remove / line up again). Builder side panel: Defense None / Base / Tiger; refits on formation change; mirror flips it. Settings `defense` (default 'base') = front on new cards (Builder's first formation pick, importer cards). Existing cards untouched.
- **Library > "Their plays - do we have a card?"** (`renderCheck` in library.js): per opponent with scout data, every play + formation combo they ran (runs, passes or both) by frequency, with ✓ Card built / Build card (runs, `SB.cardFor`) / "Make card + draw routes" (passes, `SB.buildPassCard`: formation, strength, hash, depth 'pass', `stats.type = 'pass'` + line, no routes) / "Formation not matched" / "Not matched to a run". KPIs: combos with a card, % of snaps covered. "Build the top 10 missing cards". The Practice script breakdown chips can now build pass cards too (`canCard` states: have / build / buildpass / nomatch / nomatchform).
- **Formations tab** (`js/formbuilder.js`, `data.formations`, synced + backed up + trash): coach builds formations from the line or a copy of any formation; drag, add receiver / TE / lineman, change a player's position, remove, mirror, pick the picture's backfield. Saved as `{id:'cf_...', name, str, ol, olx, el:[[u, v, type, y]], bf}`; `SB.syncFormations()` puts them in `SB.FORMATIONS` under group "Our formations" (first), so every menu and the Hudl name matching see them. Players deeper than 2.2 yd (and the QB) are not saved: backs come from the backfield menu. Deleted ones show as "Deleted formation" on cards (cards keep their players).
- **Formations to draw** (2026-12-13): `SB.formationsToDraw(snaps?)` (importer.js) = their Hudl formation names with no match (default: all opponents' scout data). Shown as a yellow box on Import step 3 (with a Start-from menu), on the Formations tab, and as "Draw formation" in the Library check. `SB.drawFormationFor(hudlName, startId, backTab)` opens the formation editor named after their formation; saving calls `SB.matchHudlFormation` (alias + unmatched look-alike typos) and returns to that tab. An alias to a deleted custom formation counts as unmatched.
- **Line colors** (2026-12-13): assignment `color` (hex, optional) from the Builder line tray (Standard + 8 basic colors, `SB.LINE_COLORS`). Without one, `SB.lineColor(a)`: solid `run` lines = `settings.colorRun` (red), `motion` = `settings.colorMotion` (gold), '' = the player's color (Settings > Ball carrier's path / Motion). The `bw` print theme keeps every line black.
- **Library home** (2026-12-13, library.js): opens to folders (`FOLDER` null = home): a "This week" banner (`settings.thisWeek`, else the opponent with the newest activity; "Make this week" on a tile) with KPIs and to-do buttons (plays still needing a card -> check view, pass cards needing routes -> `F.need='routes'`, formations to draw, runs not matched, no script), one tile per opponent (top-3 thumbnails, cards, % covered, updated), "Our cards (no opponent)" (`F.opp='_none'`), "All cards". Inside a folder: Cards / Their plays tabs, group by Run type (shelves Inside / Outside / Gap-Power / QB runs & option / Pass / Other) or Formation, sort by their most-run / recent / name. Badges: Needs routes, In a script (reps), Edited (`play.edited`, set by Builder autosave on scout cards, cleared by Run Book redraw).
- **Want / Skip calls** (2026-12-13): `data.marks` = `[{id: store.markId(opp, key), opp, key: 'type|PLAY|FORM' (raw Hudl names), v: 'want'|'skip', by, at}]`, one synced item per call (cloud LISTS 'marks', not trashed) so two coaches marking at once don't overwrite each other. `store.mark` / `store.setMark` (click again = undecided). Library > Their plays: "Want a card?" column, Show All / Wanted / Not decided / Skipped, KPIs, "Build the N wanted cards"; skipped rows dimmed and never built in bulk. Banner to-dos: wanted plays still needing a card, plays to decide (`SB.libraryCheck(opp, mark)`). Backups merge marks (opponent ids remapped).
- **Staff-scale fixes** (2026-12-13, v18):
  - `js/kv.js`: the playbook lives in IndexedDB (`SB.kv.ready(keys)` before `start()`, then sync `get`, background `set`); values < 1.5 MB are mirrored to localStorage (newer wins on load). Tested with 7,000 cards / 21 MB.
  - Delta sync (cloud.js): backend `set` adds `su` = server time; listeners ask only `su > cursor - 5 min` per kind (`cursor`, `fullAt` in `scoutCardBuilder.team.synced`); full read when no cursor, the kind is empty, or once every 7 days, plus Settings > "Reload everything" (`cloud.reloadAll`). Deletes write a marker `{del: true}` instead of deleting the doc (old hard deletes still handled as 'removed').
  - Hudl name matches: kind `alias`, one doc per name (`aliasId(t, n)`), the old `shared/aliases` doc is merged in (missing names only) and no longer written.
  - Presence: `presence/{uid}` {name, email, play, script, at}, written on open/leave (+ every 15 min while editing), stale after 30 min. `cloud.editors({play|script})`, `cloud.online()`. Builder / script page warn "Coach B has this card open" (+ Make my own copy), Library badge, Settings "On the site now".
  - Library thumbnails cached per card+updated; live refresh keeps the scroll position.
  - `docs/firebase-rules.txt` v2: known collections only, `su == request.time`, item < 900 KB, presence writable only by its owner. The coach must paste it into the console (with his Gmail) - old open tabs then fail to save until reloaded.
- **This week's opponent** (2026-12-13, v19): `data.week = {opp, by, at}` synced as shared single 'week' (staff-wide). No automatic pick any more ('' = building the library). Top bar "This week" select (`app.weekPicker`), Library home banner shows "No opponent this week" + picker, tiles "Make this week" / "Not this week". New cards and new scripts default to it. `SB.thisWeek()`, `SB.setThisWeek(opp)`.
- **Pass input** (`js/passing.js`): Builder side panel "Pass": type routes (`SB.applyRouteText`: "X8 Z9", "Z go", "Y stick", "R swing"; unread text stays in the box), route key 0-9 listed; number keys 0-9 give the selected receiver/back that route (editor.key). Pass concepts `SB.PASS_CONCEPTS` (Smash, Flood, Stick, Curl-Flat, Slant-Flat, Levels, Dagger, Snag, Four Verts, Mesh, All Hitch, All Slants): routes for #1, #2, #3 counted from the outside on the chosen screen side (or both), `SB.applyPassConcept(play, id, sx)`, sets `play.pass`. Templates are standard concepts, not checked against the coach's terminology yet.
- **Coach's answers (2026-12-13):** forget checking the guessed run templates. Hudl OFF STR / HASH / PLAY DIR L/R = the offense's left/right (current reading is right). Slots in Trips / Doubles stay receivers unless he changes them. No Hudl clip links. Staff tools (assignments, comments, activity feed) skipped for now.
- **v24 (2026-12-13):**
  - Hudl pass plays -> routes: `data.aliases.pass[name]` = pass concept id (to strength), `id:w` (away from strength), `r:X8 Z2 ...` (typed), '' = none; synced as alias docs (`q_` prefix). `SB.passAlias` (guesses VERTS, HITCH, SMASH, FLOOD, MESH/MESS, SPACING->Snag, SCREEN->Bubble...), `SB.applyPassAlias`, `SB.passAliasSelect`. Import step 4 has "Match their pass plays to routes"; step 5 "Build pass cards" (`SB.buildScoutPassCards`) + "Draw routes on N pass cards" (`SB.fillPassCards`). `SB.buildPassCard` draws the routes; Library check button says "Build card" when a match exists. New concept Bubble Screen.
  - Swing route: viewBox includes line points below the backfield.
  - Receiver tray: Motion row (Jet, Orbit, Short, Return, Across) and Split row (Tight, Slot, Wide, Numbers, Sideline; numbers = 9 yd from sideline, hash-aware). Toolbar Grid (`settings.grid`, 1-yd lines, Builder only). Window max half-width 30 yd.
  - Copy / paste routes by player letter (`SB.copyRoutes`, `SB.pasteRoutes`, clip in localStorage `scoutCardBuilder.routeClip`; bank routes and custom lines, mirrored when the player is on the other side). Builder "Copy routes" / "Paste routes"; Library batch box when cards are ticked: defense, ball, opponent, add tag, paste routes (one save).
  - Builder side panel = collapsible steps (`sec()` in renderSide): 1. Formation (+ defense), 2. Run, 2. Pass (opens for pass cards), 3. Details (name, opponent, scouting, notes); "This card" stays open. Open state in `app.secOpen`.
  - Touch (`SB.coarse`, `html.touch`): bigger buttons, handles, player hit areas; tray "▲ Bigger" pull-up (`editor.trayTall`).
  - Seasons: `data.season = {cur}` shared single; `opponent.season` (missing = current). `SB.currentSeason()` (December counts as next year), `SB.seasons()`, `SB.startSeason(next)` stamps current opponents then moves on; Library home shows the current season's opponents + "Past seasons" tiles; tile "Season" select moves an opponent. Settings > Season.
- **v26 (2026-12-14) Builder layout:** tray in a right-side bar on screens >= 1000 px (`.stage-body` row; bottom on narrow screens, where the "Bigger" grip shows). Builder and Present draw the **full field** (`state.full` = aspect; `SB.fullBox`: sideline to sideline, stretched top to bottom, max 48 yd tall; `field.k` = 13 px/yd so players stay readable). Big field numbers 9 yd in from each sideline = yards from the LOS (10s large, 5s smaller), bottoms toward the sideline; 5-yd stripes (`stripe` color). Print and thumbnails keep the close-up window. Editor re-renders on window resize.
