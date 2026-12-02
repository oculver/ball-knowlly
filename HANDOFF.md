# Ball Knowlly — developer handoff

Prepared 2 December 2026 from the conversation, the checked-out source, and local verification. This document describes the implementation that exists, including its limits; it is not a proposed redesign.

- **Project root:** this directory, `touchline/`, which contains `package.json` and `.openai/hosting.json`. On the original machine it is `C:\Users\ojculver\Documents\ChatGPT\Daily Game\touchline`. The parent `Daily Game` directory is a workspace, not the application root.
- **Public site:** https://oculver.github.io/ball-knowlly/ (moved from the retired Sites address https://touchline-daily-ojc.inventiveatoll1.chatgpt.site/; see the migration note below).
- **Product name:** **Ball Knowlly**. Creator: **[@wustl_legends](https://www.instagram.com/wustl_legends/)**, including the underscore. The prominent header credit has an inline Instagram icon; the footer also links the profile.
- **Baseline application revision reviewed:** `cf5b5661f65d15fe244f4042101ddef68302a0ba`, published as Sites version 4. This document also includes the subsequent 2 December 2026 sharing update described below; use Git history and Sites versions for the exact later release identifier.
- **Current supply:** 183 dates, 2 December 2026–2 June 2027 inclusive; 549 puzzles with 549 different mystery players. Qualified reserve: easy 435, medium 437, hard 441, total 1,313. These counts are a snapshot, not permanent constants.
- **First operational priority:** maintain the dated puzzle supply. The automatic check reports a shortage; it does not generate or publish replacements.

## Migration note — December 2026 (supersedes the Sites/Codex instructions below)

Development moved from Codex to Claude in December 2026. Where this note conflicts with later sections, this note wins; the Sites and Codex details below are kept as history.

- **Source:** GitHub repository `oculver/ball-knowlly` (personal account), with the full prior Git history.
- **Hosting:** GitHub Pages at https://oculver.github.io/ball-knowlly/. `.github/workflows/deploy.yml` runs the Node tests, release guard and syntax checks on every push and pull request, and deploys `dist/` only from `main` after they pass. `GAME_URL` in `dist/share.js` and the canonical link in `dist/index.html` point to this address.
- **Old address:** retired with one final Sites deploy of `sites-redirect/index.html`, which forwards visitors to the new address. Browser saves are per origin, so only an in-progress day's rounds were left behind; each day's saves are separate anyway.
- **Graph snapshot:** `data/graph.json.gz` is a gzip copy of the frozen `data/raw/graph.json` (sha256 of the uncompressed file is recorded in the commit that added it). `scripts/build-schedule.mjs` uses `data/raw/graph.json` when present and otherwise this snapshot, so calendar extensions no longer need the ignored raw caches. A dry run extended the calendar to 2029-06-02 with pools unchanged (435/437/441).
- **Raw data backup:** the full `data/raw/` folder (~694 MB) is copied to `F:\ojculver\Ball Knowlly\raw-data` on the owner's PC. It is only needed for a source refresh (new players or corrected facts), which requires network access to Wikipedia/Wikidata.
- **Supply check:** the Codex heartbeat is replaced by a scheduled Claude task that runs every two months (2nd of Feb/Apr/Jun/Aug/Oct/Dec). It extends the calendar to keep about eight months of puzzles, runs every check, and pushes to `main` (which deploys). It stops and notifies the owner instead of publishing if any check fails or the pools run short.
- **Not changed:** the `touchline:v2:` storage keys, package name and generation seed stay as they are (see section 5).
- **International teammates (December 2026):** clues may now also be senior national-team teammates: both players capped for the same national team with a shared January boundary in their national-team spells (same rule as clubs). Their map target is the capital city of that country (Wikidata P36; several official capitals are all accepted, nearest scored). Clues are not labelled club or international. `scripts/ingest-national.py fetch` reads the infobox `nationalteamN` fields (youth, Olympic and B sides excluded) into the tracked `data/national-teams.json.gz`; `scripts/ingest-national.py graph` adds the edges to `data/graph.json.gz` without changing club targets, and `scripts/build-graph.py` folds them in on a full rebuild. At the owner's request the unplayed dates were replanned from 2026-12-04 (ledger `nationalFrom`), so international clues start that day; 2026-12-02 and 2026-12-03 keep exactly their original club-only puzzles. International-only teammates are capped at two per puzzle (`MAX_NATIONAL_CLUES`) and chosen at random, so many puzzles have none. The game's clue heading reads "They were teammates (club or international) with…".
- **National-team coverage:** the alternative-answer check needs the national careers of all ~53,000 graph players, but Wikipedia rate-limits cloud IPs to a few requests a minute. The fetch is resumable and time-boxed (`--max-minutes`); progress is recorded in `data/national-teams.json.gz` (`coverage`). Until `coverage.complete` is true, national-only teammates appear only as the bought 4th/5th clue, never in the opening three; the refill task continues the fetch on each run.
- **Owner-approved exception to the permanent ledger (December 2026):** `TOUCHLINE_REPLAN_FROM=YYYY-MM-DD` regenerates ledger rows from that date onward, only for dates at least two days after today (Chicago), so nothing already played or in progress changes. It also moves the ledger's `nationalFrom` to that date. It was used once, from 2026-12-04, to start international clues (owner request, 2 December 2026). The February 2027 refill continues the background national-team fetch; once `coverage.complete` is true it may replan unplayed dates again so international-only teammates can also appear in the opening three. Use it only on the owner's instruction; the ledger stays permanent for every date before the replan date.

## 1. What the project does and how it is used

Ball Knowlly is a public, mobile-friendly daily football/soccer knowledge game with geography hints. It is plain HTML, CSS and browser JavaScript, served as static files. There is no application backend, database server, account system, payment system, analytics integration, or global leaderboard.

Each Chicago calendar day has three mystery players: **easy ×1, medium ×2, hard ×3**. Everyone receives the same dated puzzles. Players can attempt the rounds in any order.

1. A round initially shows three footballers who overlapped the mystery player at senior clubs.
2. Search the finite player catalogue, select a result, and submit it. Each round permits five guesses. An invalid input or repeated guess does not consume a guess.
3. Each visible teammate has its own **Map hint** button. The player chooses which connection to investigate, then pins a shared club's **home city**. Opening or cancelling is free; confirming reveals the location and applies the score change.
4. A separate **Birthplace** map asks for the mystery player's birth town/city. There is deliberately no cheap nationality reveal.
5. The fourth and then fifth teammate can be revealed for 20 base points each. Each extra teammate also unlocks its own map attempt.
6. Solve the mystery player to bank the round's points. Five wrong guesses or voluntary reveal earns zero. Solving ends the round: new hints and bonuses cannot be collected afterward. Previously used maps remain reviewable for free.
7. The game has **one Share your score button**, in Your Matchday. It opens a scorecard preview with **Text a friend**, **Email a friend**, **Copy score**, and **More apps** when native sharing is available. There is no duplicate share button in a completed round's answer panel. The player chooses a friend and sends from their own messaging/email app; the website never sends a message itself.

### Sharing update — 2 December 2026

All sharing paths use the same spoiler-free payload from `dist/share.js`: challenge date, each difficulty and multiplier, earned score and maximum for each round, total, and one invitation link to the public game. Example after three first-guess solves without map bonuses:

```text
Ball Knowlly · 2026-12-02
Easy ×1: 100/140
Medium ×2: 200/280
Hard ×3: 300/420
Total: 600/840

Your turn: https://touchline-daily-ojc.inventiveatoll1.chatgpt.site/
```

Unfinished rounds are explicitly `(not started)` or `(in progress)` and contribute zero earned points; failures/reveals say `(not solved)`. Incomplete days use `Total so far`. Player names, guessed names, clues, cities and answer IDs are excluded from the payload.

- **Text:** uses a recipient-free `sms:?body=` composer link where supported. On iPhone/iPad (including desktop-style iPad user agents), Text invokes native sharing when available because Apple SMS links do not reliably prefill message text. The player chooses Messages or another desired app in that menu.
- **Email:** opens `mailto:` with a separately encoded subject and complete body, using CRLF newlines. It does not preselect a recipient or require an email API key.
- **Copy score:** writes the full payload to the clipboard. If clipboard access fails, the visible read-only scorecard is focused/selected for manual copying.
- **More apps:** calls `navigator.share({title, text})` directly from the click gesture, with the URL already present once in the text. It is hidden when the API is absent. Overlapping native calls are blocked; cancellation is quiet; other failures leave Text/Email/Copy available. Resolving the promise does not prove message delivery.
- A date rollover or same-origin saved-progress update closes the preview. Action handlers regenerate the payload before handing it off, so an old open dialog does not send a stale round total after a detected update.

The dedicated `share-dialog` in `index.html` is separate from rules/source dialogs. At 320-pixel width the destination choices stack vertically; solved difficulty tabs were also adjusted to prevent horizontal overflow when all three checkmarks appear.

### Scoring contract

A round starts at 100 base points. Each incorrect player guess costs 10; each extra teammate costs 20. Each of the five teammate maps and the birthplace map can be scored only once.

| Map distance | Base-point result |
| --- | --- |
| At most 10 km | +10 bonus, no deduction |
| Over 10 km through 40 km | No deduction or bonus |
| 100 km | −3 |
| 300 km | −8 |
| 750 km | −14 |
| 1,500 km or farther | −20 |

Between penalty anchors the deduction is interpolated and rounded; any distance beyond 40 km costs at least one base point. Multiple legitimate shared clubs are accepted, and the nearest target determines the result. The same distance scale applies worldwide and to both map types. Europe is the default map view, not a separate scoring region.

For a correct solve:

```text
round score = difficulty multiplier × (max(10, 100 − all deductions) + map bonuses)
```

The positive floor applies to **correct solves**, not failed/revealed rounds. Bonuses are added after the floor so accuracy remains rewarding even after many deductions. An exact pin therefore earns +10/+20/+30 on easy/medium/hard. Maximum daily score is **840 = 140 + 280 + 420**. Buying an extra teammate costs more than its possible map bonus, so it cannot increase that maximum.

### Difficulty and editorial decisions

- Easy: established players who were good for several years; the user raised the original easy difficulty substantially.
- Medium: cult Premier League names or supporting players at strong clubs, e.g. Jan Vertonghen and Toby Alderweireld.
- Hard: less familiar careers and unusual connections, e.g. Eric Maxim Choupo-Moting, Xherdan Shaqiri and Joe Allen.
- Do not restore identifying career-summary text such as “a striker whose career included…”. The user explicitly removed it because it gave away answers.
- These are editorial classifications, not an objective ranking model. The source pool is mainly men's professional football with substantial European-league coverage.
- Generated clues mean documented overlapping senior club or senior national-team careers, **not verified appearances in the same match**. Coach/player, youth, Olympic and reserve-team relationships are excluded. National-team clues use the country's capital as the map target (added December 2026; see the migration note).

### Daily reset and persistence

The reset is midnight **`America/Chicago`**, following CST and CDT, rather than a fixed UTC−6 offset all year. The browser computes the day from its device clock. A timer, focus handler and visibility handler check rollover; open dialogs close when the new day loads.

Progress lives in `localStorage` under `touchline:v2:YYYY-MM-DD`, independently for each origin, browser and device. `localhost`, `127.0.0.1`, and the public site have separate saves. Other tabs on the same origin receive storage events. There is no cross-device sync or server-authoritative score.

## 2. Exact commands to install, run, test and maintain it

All commands below run from the project root. PowerShell examples match the original machine. Standard `node` commands also work in other shells. Stop when a command exits nonzero; do not publish partial generation output.

### Application setup and local development

Use a modern Node.js runtime; **Node v24.22.1** was verified for this handoff. There are **no npm dependencies and no application installation or build step**. Do not run `npm ci`: there is no lockfile. You do not need Python to run or test the shipped game.

```powershell
Set-Location 'C:\Users\ojculver\Documents\ChatGPT\Daily Game\touchline'
node --version
node server.mjs
```

Expected output:

```text
Local: http://localhost:4173
```

Open `http://localhost:4173/` or `http://127.0.0.1:4173/`. The server binds to loopback only and serves `dist/` with `Cache-Control: no-cache`. Stop it with Ctrl+C. Do not open `index.html` as a `file://` URL: ES modules and the map geometry fetch need HTTP.

To choose another port in PowerShell:

```powershell
$env:PORT = '4174'
node server.mjs
# After stopping the server:
Remove-Item Env:\PORT
```

`npm run dev` is equivalent if npm is installed. The original environment had `node` on PATH but not `npm`, which is why direct Node commands are the normal workflow.

### Tests and release checks

```powershell
node --test tests/*.test.mjs
node scripts/verify-release.mjs
node --check dist/app.js
node --check dist/core.js
node --check dist/map.js
node --check dist/puzzle-loader.js
node --check dist/share.js
node --check scripts/build-schedule.mjs
git diff --check
```

If a shell/runtime does not handle the test glob, use:

```powershell
node --test tests/core.test.mjs tests/data.test.mjs tests/schedule.test.mjs tests/share.test.mjs
```

`npm test` runs the same Node suite. `npm run check` checks only `app.js`, `core.js` and `map.js`; it does not run tests, validate the calendar, or check every script.

Verified after the sharing update: **51 tests passed, 0 failed** (32 core, 6 published-data, 6 schedule-generator, 7 sharing tests). Syntax checks are silent on success. The unchanged release guard/calendar report is:

```json
{"firstDate":"2026-12-02","lastDate":"2027-06-02","dayCount":183,"scheduledPuzzles":549,"distinctAnswers":549,"perDifficulty":{"easy":{"scheduledDays":183,"distinctAnswers":183},"medium":{"scheduledDays":183,"distinctAnswers":183},"hard":{"scheduledDays":183,"distinctAnswers":183}}}
```

These are Node tests, not automated browser end-to-end tests. Manual map, mobile, saved-progress and sharing checks are still needed after relevant UI changes.

### Data-tool setup — only for rebuilding or extending the pool

Use Python 3.12; **3.12.14** was verified during development. The pinned Arrow package requires Python 3.11 or newer. The direct Wikipedia importer, graph builder and Python tests use the standard library. The archive converter additionally needs the pinned Apache Arrow decoder:

```powershell
python --version
python -m pip install --disable-pip-version-check --only-binary=:all: --no-deps --target data/raw/_vendor pyarrow==26.0.1
```

On the original machine, `python` on PATH is a Windows Store placeholder and `py` is absent. The working interpreter is:

```powershell
$gamePython = 'C:\Users\ojculver\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
& $gamePython --version
& $gamePython -B scripts/ingest-tests.py
```

Use `& $gamePython` instead of `python` in the following commands on that machine. A new developer should use their own Python installation, not depend on that machine-specific path. `_vendor/` is ignored and is not shipped to browsers.

### Rebuild the source data and schedule

**Important:** `dist/puzzle-bank.js` is committed and immediately usable in a fresh clone. Most raw caches, `graph.json`, and the downloaded archive are ignored. A fresh clone cannot run the calendar compiler until those inputs have been transferred or regenerated. Preserve the existing `data/schedule-ledger.json` throughout.

For a full regeneration from public sources:

```powershell
python scripts/ingest-wikipedia.py players --titles 'Bongani Khumalo|Shikabala|Christian Bassogog|Achraf Dari|Edison Flores'
python scripts/ingest-wikipedia.py enrich
python scripts/ingest-wikipedia.py clean-names
python scripts/ingest-background.py download
python scripts/ingest-background.py convert
python scripts/build-graph.py
python -B scripts/ingest-tests.py
node scripts/build-schedule.mjs
node --test tests/*.test.mjs
node scripts/verify-release.mjs
```

The five explicit titles preserve support players used in the frozen graph but absent from the final answer roster. A roster-only cold rebuild omits them and can fail to hydrate retained clues. A cold rebuild reads live sources and is not guaranteed to reproduce the frozen snapshot exactly.

`download` obtains data only, verifies archive/table checksums and extracts named tables. It still requests GitHub release metadata when the archive already exists. `convert` needs the decoder installed above and compares archive careers with the direct records. No code from the football-data repository is executed. Network ingestion can take a long time; requests are serialized, cached and retried. Do not parallelize it aggressively or treat a throttled request as permission to drop source checks.

The basic `players` command fetches the editorial roster. Optional discovery adds a broader direct-source population:

```powershell
python scripts/ingest-wikipedia.py players --discover
python scripts/ingest-wikipedia.py players --use-discovery
```

The first discovers five major European league categories; the second reuses a saved discovery list. These can be much larger than the roster and are not required to serve the game. Broad discovery was abandoned as the primary ambiguity source; prefer the verified archive for routine rebuilds. `--titles` accepts additional Wikipedia titles separated by `|`; `--limit` is for limited research runs, not a production rebuild. Check `--help` for the complete parser options. Re-running `players` is a data rebuild, not merely an append of any previously supplied extra titles; preserve the support-title list above when needed and review the resulting population.

`clean-names` is a local cached repair for name markup; normal ingestion also uses the cleaned display-name parser. It does not change player IDs, career spells or geography.

If the frozen raw graph is already present and no source data changes are needed:

```powershell
node scripts/build-schedule.mjs
```

The compiler accepts an optional positional graph filename, e.g. `node scripts/build-schedule.mjs data/raw/graph.json`. It writes the bundle, ledger, eligibility report, schedule report and public status metadata. It does not deploy anything.

### Extend the rolling calendar

1. Review difficulty assignments and rejected candidates in `data/player-tiers.json` and `data/schedule-eligibility.json`. Expand and regenerate data if necessary.
2. Preserve a copy of the current ledger and bundle outside the source tree for comparison. Never delete the ledger to force generation to succeed.
3. Choose a new end date that maintains roughly six months of future supply. For example, to extend the current release through 2 October 2027:

```powershell
$env:TOUCHLINE_THROUGH = '2027-10-02'
node scripts/build-schedule.mjs
Remove-Item Env:\TOUCHLINE_THROUGH
node --test tests/*.test.mjs
node scripts/verify-release.mjs
```

4. Review the complete diff, old dated slots, map geography, source links, ambiguity and representative puzzles from each difficulty. New graph facts can change hydrated content even when the ledger's IDs remain fixed; see section 8.
5. Publish the generated static site through the existing Sites project.

The compiler's default end date is still **2027-06-02**. After extending beyond it, subsequent compiler runs must set `TOUCHLINE_THROUGH` to at least the current ledger horizon; otherwise they correctly refuse to shorten the calendar. There is no `--as-of`, automatic rolling-window CLI or runtime date-preview URL.

### Publish and recover the existing site

The site is already public. Preserve the project identity and audience in `.openai/hosting.json`; do not create a new Site for an edit. The public hostname intentionally retains the old Touchline name.

The established deployment path uses the **Sites** Codex plugin. Its current local root is `C:\Users\ojculver\.codex\plugins\cache\openai-curated-remote\sites\1.2.2-relay`. The plugin is deployment tooling, not a runtime dependency. Read its current `skills/sites/SKILL.md` before publishing; paths/tool contracts can change after plugin updates.

The exact workflow used for the last release:

1. `sites_get_site` reads the project and confirms its public audience. `sites_create_source_repository_write_credential` obtains short-lived repository access.
2. Open/synchronize source **before editing** with the plugin helper. In PowerShell, the command can be formed without hardcoding the project ID:

```powershell
$sitesPluginRoot = 'C:\Users\ojculver\.codex\plugins\cache\openai-curated-remote\sites\1.2.2-relay'
$siteProjectId = (Get-Content .openai/hosting.json -Raw | ConvertFrom-Json).project_id
node "$sitesPluginRoot/scripts/site-workflow.mjs" --project-id $siteProjectId
```

3. When run through Codex, launch it using `exec_command` with `tty: true`, wait for `Ready for Site workflow JSON on stdin (input is hidden).`, and send one newline-terminated JSON object using `write_stdin`. For opening, supply `credential` only. Retain the complete returned opening result.
4. After implementation and checks, run the helper again. Supply `credential`, the earlier result as `source`, `commands: []` when checks are already complete, and an absolute `archivePath` outside the checkout. The previous archive location was `C:\Users\ojculver\Documents\ChatGPT\Daily Game\touchline-deploy.tar.gz`. Do not commit that parent-workspace artifact.
5. The helper commits/pushes the exact source and packages `dist/` plus hosting metadata. Use its returned `project_id`, `commit_sha` and `archive` with `sites_save_site_version`.
6. Pass the **exact returned saved-version ID** to `sites_deploy_site_version`. The baseline before the sharing update was version 4, status `succeeded`; read the current Sites result for subsequent releases. Preserve the literal returned public URL.

Credentials stay in session memory and go only through the helper's hidden stdin; never put tokens in shell arguments, source, this document, or Git configuration. Refresh expired credentials rather than changing the repository. Deployment requires the owner's/editor's Sites access; the source checkout alone is not that authorization. There is no separate `npm run deploy` command.

For another static host, `dist/` is the web root and requires no build/server process. Moving hosting would also require updating the canonical URL in `index.html` and `GAME_URL` in `share.js`. Copying static files does not migrate Sites ownership or the Codex automation. The initial handoff was documentation-only; the subsequent sharing feature is an application update and uses this publication workflow.

## 3. Important files and ownership of generated output

| File/directory | Purpose and editing guidance |
| --- | --- |
| `package.json` | ES-module mode and `dev`, `test`, `check` scripts; intentionally no dependencies. Package name remains `touchline-daily`. |
| `server.mjs` | Small loopback-only local static server. Not the production backend. |
| `.openai/hosting.json` | Existing Sites `project_id` and `static.directory: dist`. Preserve identity. |
| `dist/index.html` | Entire page structure, dialogs, metadata, creator links and inline Instagram SVG. Script order loads vendored D3/TopoJSON before `app.js`. |
| `dist/styles.css` | Main layout, responsive breakpoints, fonts and creator-credit styling. Much of the existing CSS is compressed into long lines. |
| `dist/app.js` | DOM rendering, search/autocomplete, action handlers, persistence replay/migration, sharing, map dialogs and daily rollover. |
| `dist/share.js` | Pure `buildScoreShare`, `buildEmailHref`, `buildSmsHref` helpers and `GAME_URL`; one payload for preview, copy, text, email and native sharing. |
| `dist/core.js` | Pure scoring, identity checks, map math, round transitions, Chicago dates, calendar selection and validation. Most business rules belong here. |
| `dist/map.js`, `dist/map.css` | SVG map, Europe/world views, zoom/pan/pinch/keyboard pin placement, distance preview, confirmed review state and cleanup. |
| `dist/favicon.svg` | Compass-style game mark used both as favicon and header icon. |
| `dist/puzzles.js` | Small catalogue wiring module. Exports `calendar`, `getPuzzlesForDay`, `playerOptions`, `dataNotes`; the old `puzzles` array export is gone. |
| `dist/puzzle-loader.js` | Hydrates only the requested date's three puzzles from indices; constructs search choices and merges legacy identities cautiously. |
| `dist/puzzle-bank.js` | Generated compact browser dataset, about 1 MB of JSON. Contains answers as well as clues. Do not edit by hand. |
| `dist/schedule-status.json` | Generated, publicly readable supply/rules metadata consumed by the periodic check. |
| `dist/data-README.md` | Published source attribution, evidence limitations, difficulty and repeat policy. |
| `dist/vendor/` | Local D3 Array, D3 Geo, TopoJSON Client and Natural Earth/world-atlas country geometry; licenses and `SOURCES.md` identify versions. |
| `data/player-tiers.json` | Editable editorial roster of Wikipedia titles and difficulty assignments. Candidate count is larger than qualified pool count. |
| `data/launch-day.json` | Frozen 2 December 2026 puzzles and legacy search choices. Compatibility exception, not the main growing dataset. |
| `data/schedule-ledger.json` | Permanent dated answer/clue IDs and pool metadata. Preserve historical slots; never regenerate from scratch just to bypass an error. |
| `data/schedule-eligibility.json` | Generated qualified counts and rejected candidates with neighbor counts. Helps find insufficient-data players. |
| `data/schedule-report.json` | Generated coverage, distinct counts, pool sizes and compact JSON byte count. |
| `scripts/ingest-wikipedia.py` | Cached direct Wikipedia/Wikidata extraction, identity resolution, birthplace/club geography, name cleanup. |
| `scripts/ingest-background.py` | Downloads/checks the pinned archive and converts it into wider possible-overlap records; compares direct/archive careers. |
| `scripts/build-graph.py` | Builds eligible teammate links and a larger conservative possible-overlap graph. |
| `scripts/build-schedule.mjs` | Qualifies players, chooses unique initial triples/fresh five-clue variants, preserves/appends dates, emits runtime data. |
| `scripts/ingest-tests.py` | Python parser, names, dates, loans, reserves and graph regressions. Full graph checks run only if `graph.json` exists. |
| `scripts/verify-release.mjs` | Release guard for hydrated calendar coverage, reserve sizes and metadata consistency. |
| `tests/core.test.mjs` | 32 scoring, identity, persistence-compatible state, DST and calendar-policy tests. |
| `tests/data.test.mjs` | 6 checks against the actual shipped bank, autocomplete, maps and coverage. |
| `tests/schedule.test.mjs` | 6 generator tests for determinism, ambiguity, fresh sets, exhaustion and hydration. |
| `tests/share.test.mjs` | 7 tests for earned scores, progress/failure states, score floor/bonuses/maxima, spoiler exclusion, input integrity and URI encoding. |
| `data/raw/README.md` | Detailed source/evidence rules, provenance and frozen ingestion audit. |
| `data/raw/graph-report.json`, `roster-resolution.json` | Tracked diagnostics from the source build. |
| `data/raw/openfootballbase/provenance.json` | Tracked release/table identifiers, licenses and checksums. |
| `.gitignore` | Excludes local state, archives, caches, Python bytecode and decoder; explicitly allows selected provenance/reports. |

Important **ignored** inputs include `data/raw/api-cache/`, `player-pages.json`, `players.json`, `clubs.json`, `wikidata.json`, `background-players.json`, `graph.json`, discovery/place/club page caches, the name-cleanup audit, archive manifest/comparison/Parquet files, and `_vendor/`. They exist on the original machine but are not promised by a clone. They are development inputs, not files that should be copied into `dist/`.

For transfer, preserve the frozen raw-data snapshot separately from Git: approximately 694 MB including downloads/caches, with a roughly 65.9 MB graph. `players.json`, `clubs.json` and `background-players.json` are the minimum intended inputs to reconstruct that graph; keep page/entity/API caches and archive provenance as well for source auditability. Career records have pinned revision URLs; exported geography does not consistently have revision-specific URLs, making the cached snapshot valuable.

## 4. Environment, configuration, credentials and outside services

### Environment variables and credential names

No `.env` file is loaded and no runtime API key is required. A source scan found only these application/data-tool environment reads:

| Name | Consumer | Meaning |
| --- | --- | --- |
| `PORT` | `server.mjs` | Optional local HTTP port, default 4173. |
| `TOUCHLINE_THROUGH` | `scripts/build-schedule.mjs` | Optional ISO calendar end date; default 2027-06-02. |

The game does **not** require `OPENAI_API_KEY`, a Transfermarkt key, a map-provider token, a Wikipedia key, or a GitHub token. Do not invent or request them for normal operation.

Outside the repository, the Sites helper uses a credential object with fields such as `auth_mode`, `token`, `token_expires_at`, `remote_url`, `branch`, `repository`, `app_repository_id` and publication-window metadata. The observed mode was `http_extra_header`; another environment may return `work_proxy` with no token. These are tool-returned fields, **not app environment variables**. No secret values belong in the handoff.

The Sites plugin also recognizes its own host flag `SITES_MANAGED_LINUX_CONTAINER`; this project used its portable/local workflow. It is not read by game code. No Worker bindings, database bindings, connectors, or runtime secrets are configured in the hosting manifest.

### Configuration inventory

- `package.json`: scripts/module mode; no lockfile, framework config, bundler config, CI workflow, or Python requirements file.
- `.openai/hosting.json`: hosting identity and static web root.
- `.gitignore`: local/generated-data exclusions.
- `data/player-tiers.json`: editorial content configuration.
- `data/launch-day.json` and `data/schedule-ledger.json`: published-content history.
- `dist/core.js`: scoring/timezone constants; `scripts/build-schedule.mjs`: start/default end date and generation policies. These settings are code, not environment-driven.
- `dist/index.html` and `dist/share.js`: canonical/share URLs; Instagram links live in `index.html` and `dist/data-README.md`.
- `dist/vendor/SOURCES.md`, license files and raw provenance: pinned local assets/data attribution.
- Original-machine Codex automation: `C:\Users\ojculver\.codex\automations\check-ball-knowlly-puzzle-supply\automation.toml`. This is outside Git and outside the deployed site.

### External services and libraries

| Service/library | When used | Dependency details |
| --- | --- | --- |
| Sites / Codex Sites plugin | Hosting and publishing | Public static hosting, source-repository access and versioned deployments. Requires appropriate account access, not a game API key. |
| Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) | Page typography | DM Sans and Manrope. CSS supplies system-font fallbacks if unavailable. |
| English Wikipedia Action API | Developer ingestion only | Biography revisions, club articles, linked places and optional category discovery. Public unauthenticated requests. |
| Wikidata Action API | Developer ingestion only | Stable identities, labels, birthplace/location/country relationships and coordinates. Public unauthenticated requests. |
| GitHub Releases / API | Developer ingestion only | `florentfougeres/OpenFootballBase-Data`, pinned `data-1.38.0` archive. Additional ambiguity coverage, not eligible clue evidence. |
| PyPI / Apache Arrow `pyarrow` 26.0.1 | Optional data-tool install | Parquet decoding under `_vendor/`; never loaded by browsers. |
| D3 Array 3.2.4, D3 Geo 3.1.1, TopoJSON Client 3.1.0 | Browser maps | Vendored locally with ISC licenses; no runtime CDN dependency. |
| world-atlas 2 / Natural Earth | Browser map geometry | Local `world-countries.json`, originally the 110m countries geometry. Natural Earth source is public domain. |
| jsDelivr | Historical asset acquisition only | Vendored map-library download URLs are in `SOURCES.md`; it is not called during gameplay. |
| Instagram | Creator profile link only | `@wustl_legends`; no Instagram API, OAuth or embedded widget. Icon is inline SVG. |
| Device messaging/email apps and native share targets | Player-initiated score sharing | `sms:` / `mailto:` links and Web Share API. No server-side sender, address book access, stored recipients, SMS gateway or mail-provider integration. Apps/handlers must be configured on the player's device. |
| Codex Automations | Owner's periodic maintenance check | Separate account/local automation; does not run inside the site and does not migrate with Git. |

Player/club source links and license links are outbound references, not live data dependencies during play. Wikipedia-derived material retains CC BY-SA 4.0 attribution where applicable; Wikidata is CC0. Preserve source links and vendor licenses. An earlier request to email the first site link was handled separately; score sharing now opens the player's own email composer, but there is still no server email service or automatic email job.

Sharing compatibility references: native sharing requires browser support, a secure context and user activation ([W3C Web Share](https://www.w3.org/TR/web-share/)); email encoding follows [RFC 6068](https://www.rfc-editor.org/rfc/rfc6068). SMS body syntax is described by [RFC 5724](https://www.rfc-editor.org/rfc/rfc5724), but recipient-free links/body handling vary; [Apple's SMS URL documentation](https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/SMSLinks/SMSLinks.html) does not support message text in the URL. The implementation therefore prefers native sharing for Apple mobile devices and retains a visible Copy option. Clipboard access also depends on browser permissions/user gestures ([WebKit clipboard guidance](https://webkit.org/blog/10855/async-clipboard-api/)).

### Two-month supply check

Automation name: **Check Ball Knowlly puzzle supply**; ID: `check-ball-knowlly-puzzle-supply`; status observed: `ACTIVE`; type: Codex heartbeat.

```text
FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=2;BYHOUR=9;BYMINUTE=0;BYSECOND=0
```

The intended schedule is the second day of every two months at 09:00 Central, with the next intended run after this handoff on 2 February 2027. Confirm timezone/next-run behavior in the owner's Codex installation when transferring it; the local TOML does not contain an explicit timezone field.

It reads public `schedule-status.json` and the local ledger when available, reports remaining days, flags fewer than 120 days or missing/invalid metadata, and recommends a refill. **It does not ingest, generate, deploy or email.** It points to the original machine's checkout and original Codex chat. Transfer/recreate that automation and its reporting destination for the new maintainer, or replace it with an equivalent scheduled check. Editing the website alone will not transfer it.

## 5. Code that looks odd but is intentional

- **Old Touchline identifiers remain:** package name, public hostname, storage namespace, data user-agent and generation seed. Cosmetic renaming of storage would erase users' apparent progress; changing the hostname changes the save origin and existing share links.
- **`dist/` contains editable source as well as generated data.** There is no `src/` build pipeline. Edit `app.js`, `core.js`, styles and HTML there; regenerate only `puzzle-bank.js` and status metadata via the compiler.
- **Launch-day compatibility exception:** `data/launch-day.json` preserves 2 December's Ronaldinho/Demba Ba/Nicklas Bendtner puzzles and legacy puzzle IDs. Their contents are kept rather than regenerated with the stricter graph rules. Canonical player IDs are resolved during compilation.
- **Saved state is replayed, not blindly trusted.** `restoreRound` reconstructs reveals, maps and guesses through core functions. This recomputes scores under current rules and rejects malformed state. Old slug IDs migrate by name only when there is one canonical match. A saved score can change after a deliberate scoring/data correction.
- **Explicit player IDs beat name equality.** Distinct footballers can share names/aliases. Selecting the wrong ID is wrong even if its display name equals the answer's; free-text exact matches are accepted only when unambiguous.
- **The calendar is explicit.** Runtime date selection has no modulo fallback. The initial compiler bootstrap contains modulo/deck indexing, but an existing ledger is extended from actual history and never rotated at runtime.
- **Fresh hints mean fresh relative to the immediately previous appearance.** All five must change; an old individual clue can return in a later, different set. Reusing the complete unordered five-clue set for that answer is prohibited across the ledger. This is not a promise never to reuse any teammate forever.
- **Global cooldown:** a mystery player cannot reappear within 365 days even after changing difficulty.
- **Two graphs serve different purposes.** Eligible edges require direct, conservative source evidence and usable geography. Possible edges include uncertain overlaps and archive competitors so the generator can reject ambiguous triples. Background records can veto puzzles but cannot create eligible clues.
- **A common January year boundary is required.** Year-only dates cannot prove two short same-year spells overlapped. Positive appearances, senior squads and loan-away exclusions deliberately reject some real connections. A displayed overlap year describes a boundary, not an exact transfer or match date.
- **Undirected possible edges and projected competitors:** the graph retains background-to-direct-clue relationships but avoids unnecessary background-to-background pairs. Symmetrization is required for the opening-triple intersection test.
- **Generation uses deterministic retries.** Minimum 15 usable teammates and at least two disjoint-on-return variants qualify a player. Six restarts avoid one greedy selection blocking later variants. Different clubs and well-known hard-round clue players are preferences that relax after bounded attempts, not hard guarantees.
- **Map scores are recomputed in core.** UI-provided penalties/bonuses are not trusted. Both map and core contain distance helpers; maintain their agreement. The nearest of all valid shared-club cities counts.
- **Map bonuses must be earned before solving.** This prevents farming rewards after the answer is known. Correct-solve floor is applied before bonuses; failed rounds always score zero.
- **Compact data uses indices; history uses IDs.** Club locations are interned to reduce payload, and only today's three puzzles are hydrated. Do not use browser-array indices as durable publication identities.

## 6. Workarounds and the problems they solve

| Workaround | Problem solved / maintenance note |
| --- | --- |
| Direct `node` commands | npm was absent from PATH; no dependency installation is needed for this buildless site. |
| Explicit bundled Python path | Windows `python` was a Store placeholder. Use a real Python interpreter for data work. |
| Serial requests, gzip caches, eight retries, `Retry-After` handling | Wikipedia/Wikidata throttling and transient failures. Requests are at least 1.5 seconds apart; retries are capped at 55 seconds. |
| Descriptive `TouchlineDataResearch` user agent | Early unauthenticated probes without a descriptive user agent returned HTTP 403. |
| Wikipedia `maxlag=5`, Wikidata `maxlag=30` | Historical Wikidata facts tolerated replica lag that otherwise stalled enrichment. This is not permission to bypass API limits. |
| Nested/self-closing reference parsing and top-level template splitting | Naive wikitext extraction could misread infobox values or career fields. Keep parser regressions. |
| Honorific/native-script display cleanup | Names such as `SirDavid BeckhamOBE` were being concatenated. Cleanup fixed 84 displays while preserving real names such as Dame N'Doye and Salvatore Sirigu. Native-script text is retained as aliases, with the search limitation below. |
| Displayed reserve-name checks as well as link-title checks | A reserve side could link to its parent club. Conversely, a blanket “II” exclusion would incorrectly discard Willem II. |
| Loan-away boundary subtraction | Parent-club registration alone gave false teammate links during loans. Known regression pairs include Allen/Bony, Alves/Ramos and Kranjčar/Modrić. |
| Explicit club “based in” settlement before generic structured fallback | Early geography could resolve a stadium, district, headquarters or whole country. Invalid/unresolved targets are omitted rather than guessed. |
| Wider archive background for ambiguity | The editorial roster alone missed alternative answers. Archive/direct discrepancies are unioned conservatively for possible overlaps; direct records still govern eligible clues. |
| Birthplace country via administrative ancestors | Many settlement records lack a direct country property. Labels describe current sourced geography, not nationality or historical sovereignty. |
| Browser-local save replay and `storage` listener | Preserves legacy progress and updates other same-origin tabs; avoids trusting stale stored totals. |
| Visible scorecard and manual-copy fallback | Clipboard permission or insecure-context restrictions can block copying. The preview is always available and becomes selected if Copy fails. |
| Apple-mobile Text action uses native sharing | SMS URL body-prefill is not reliable on Apple devices; native sharing carries the complete scorecard to the chosen app. Other SMS handlers get a best-effort encoded body link. |
| Cached geometry promise reset after failure | A temporary map-file failure should not poison every later map opening. Map teardown aborts listeners/disconnects resize observers. |
| Positive solve floor plus bonuses afterward | All deductions must not make a successful solve worthless; exact pins should still earn something at the floor. |

## 7. What was tried or considered and did not survive

The following combines explicit product decisions from the conversation with bugs encountered and corrected. “Considered” does not mean a full implementation was shipped.

- **Player-names-as-countries route game:** initial Travle-inspired idea; obscure countries made football knowledge too niche. Replaced by mystery-player connections plus optional map hints.
- **Two named players plus only a shared-location answer:** considered too binary/flat—obvious if known, opaque otherwise. Geography became an optional scored hint inside the larger deduction game.
- **Showing a map location alongside all initial clues:** the user worried it made the answer too easy and crowded a phone. Maps now open on demand, one selected teammate or birthplace at a time.
- **Five daily mysteries:** reduced to three with easy/medium/hard multipliers.
- **Nationality for a small fixed deduction:** explicitly rejected. Birthplace must be guessed on a map.
- **An identifying prose hint:** removed after the user found it too revealing.
- **Small weekly player rotation:** replaced with a dated six-month calendar and much larger qualified pool. Silent recycling on exhaustion is intentionally unavailable.
- **Scheduling years ahead / “never repeats” as an unlimited promise:** superseded by rolling six-month coverage and two-month checks. A finite source database cannot guarantee infinite fresh sets. Long synthetic generator tests are not a multi-decade published schedule.
- **Earlier exact/free radii:** 5 km/25 km was replaced by the final requested 10 km/40 km.
- **Transfermarkt as the database:** initially requested, then replaced by public Wikipedia/Wikidata-based data. No Transfermarkt integration, key or proprietary dataset is present. Do not claim a licensed Transfermarkt feed exists.
- **Narrow uniqueness checks:** earlier Tevez/Boateng examples were ambiguous against other footballers. The broader possible-overlap population and canonical identities address this, within the limits of the ingested population.
- **Naive infobox/loan/reserve/geography parsing:** produced the false or malformed cases listed in section 6 and motivated the corresponding regressions. Final city corrections included Blackpool, Santos, Guingamp, Montbéliard, Córdoba and Kyzylorda.
- **Broad live Wikipedia discovery:** bulk requests repeatedly hit HTTP 429, and the run was stopped in favor of the verified archive plus direct editorial roster. The ignored discovery cache is partial, not proof that all listed categories were fully ingested.
- **Default Wikidata lag tolerance:** a five-second threshold repeatedly failed while replica lag was around 18 seconds. The historical-data importer now tolerates 30 seconds for Wikidata.
- **Network/decoder setup on the original machine:** restricted shell networking initially failed; the approved network execution path worked. No bundled Parquet decoder was available, so the official pinned decoder was installed locally under `_vendor/` rather than installing code from the football-data repository.
- **Name-only grading and eager legacy-name merging:** could conflate homonyms. Canonical IDs now control explicit guesses; legacy merging requires a unique match.
- **Temporary names:** Touchline, Ball Knolly, and intermediate misspellings are superseded by **Ball Knowlly**. The original Instagram handle without the underscore was corrected to **@wustl_legends**.
- **Clipboard-first sharing with a second completed-round button:** replaced at the user's request by one game-level share button and an explicit Text/Email/Copy/native-app chooser. The older payload's unexplained zeroes for unfinished rounds were replaced with progress labels.

No complete record of every discarded exploratory command is retained in Git. Do not infer that unimplemented features such as a leaderboard, login or paid data integration were attempted and failed.

## 8. Known limitations, fragile spots and open TODOs

There is no known failing automated test after the sharing update. Passing tests do not establish factual correctness of every football connection or remove the following maintenance gaps. The sharing update leaves the underlying data/calendar limitations unchanged.

### Operational priorities

1. **Extend before 3 June 2027.** That is the first unsupported date in the current release. Missing dates show an unavailable screen; the site does not fetch/generate puzzles on demand.
2. **Transfer the automation and raw build inputs.** The Codex heartbeat, local caches and archive decoder are outside the repository. A clone is sufficient to play, but not to reproduce the frozen source graph byte-for-byte or inherit maintenance alerts.
3. **Retain the ledger permanently.** Its history enforces cooldowns and fresh sets. Deleting it loses that history. Check old-slot diffs before each publication.

### Concrete code/data risks to address deliberately

- **Existing-row ambiguity is not rechecked against a changed graph.** On extension/rebuild, persisted rows bypass `buildVariants`/`uniqueTriple`; they are hydrated and calendar-validated. If a newly ingested competitor makes an old triple ambiguous, these checks alone do not detect that exact row's ambiguity. Add a separate retained-row ambiguity audit before relying on expanded data.
- **The ledger freezes answer/clue identities, not full content.** Rehydration uses the current graph's names, coordinates, clubs and source facts. A data rebuild can change existing dates' hint targets or reconstructed scores without changing their row IDs. The special launch-day content is separately frozen. Consider immutable full puzzle snapshots/content fingerprints for historical dates, and audit any corrections explicitly.
- **Background data is optional in the graph builder.** If ignored `background-players.json` is missing, the build can proceed with weaker ambiguity coverage. Node tests do not prove that the production-sized background was loaded. Verify `graph-report.json` counts before publishing rebuilt data.
- **Generation output is not one atomic transaction.** The bank, ledger and reports are written separately. An interrupted/failed run can leave inconsistent generated files. Keep pre-run snapshots, inspect the diff and rerun/restore before publishing.
- **No cache refresh CLI.** API/page/entity caches are intentionally sticky. Re-running ingestion does not necessarily fetch newer revisions. Plan selective cache refresh with backups; do not assume that another run means current facts. Current-year interpretation of open-ended careers also limits exact reproducibility across years.
- **Open-ended cached careers can extend without fresh evidence.** Parsing uses the machine's current year, not a pinned “as of” year. Add a deliberate refresh/as-of workflow before future source updates. `fetchedAt` is rewritten at parse time even when pages came from cache; use revision IDs, not that timestamp, to assess source freshness.
- **Year-only overlaps lose real brief connections.** Several user examples involve short stints. They cannot safely become generated clues without more precise evidence and an audited exception mechanism. There is no general manual exact-date exception system yet.
- **Geography is town/city-level and occasionally administrative.** It is not a stadium or birth-address lookup. Eight potential pair targets were omitted in the frozen graph for unresolved club geography. Review city moves, renamed clubs, ambiguous place names and country labels when adding data.
- **Known recoverable geography omissions:** Bradford City has coordinates/country but no city label because cached Wikidata entity Q22905 lacks an English label; its English Wikipedia sitelink is “Bradford”. A sitelink-label fallback could recover seven omitted pair targets. Maldon & Tiptree accounts for the remaining target. Club locations are not modeled historically for relocations. Country selection uses preferred nondeprecated claims or a first fallback without fully evaluating historical/current qualifiers.
- **Unresolved roster titles:** 31 of the 1,703 candidate titles did not resolve into classified candidates. They are excluded; inspect `roster-resolution.json` rather than inventing records for them.
- **Uniqueness is relative to sourced competitors.** Wikipedia/archives can be incomplete or wrong. Tests cannot prove uniqueness against every footballer ever, or that both players actually appeared in a match together.
- **Difficulty is subjective.** The compiler relaxes known-clue/multiple-club preferences after retries. Sample generated rounds editorially, especially hard ones; a clean graph and passing tests do not guarantee enjoyable difficulty.
- **Finite search catalogue and Latin-focused normalization.** Guessing only works for catalogue entries. Autocomplete starts after two normalized characters and shows at most eight matches. Native-only script aliases are retained in data but normalize to an empty string in the current browser search; storing them does not make native-script typing work. The compiler's separate normalizer also differs from `core.normalizeName` for characters such as ø/ł. Review identity collisions before changing either.
- **Long-horizon qualification can become stricter.** Required variant count grows with total days from the fixed start date, not just the incremental refill. Future generations may reject players/pools that passed earlier. Diagnose the eligibility report rather than weakening repeat checks or removing history.
- **Static answers and client clock are inspectable/changeable.** All scheduled answers ship in the bundle, and local time controls day selection. No anti-cheat, trusted time service or server-backed competition is implemented. The current purpose is casual daily play.
- **Progress is local and replayed under current rules.** Clearing storage, changing origin or switching devices loses apparent progress. Simultaneous edits in multiple tabs are effectively last-write-wins; there is no transactional merge. Storage failure preserves only the current in-memory session and shows a warning.
- **Long-lived tabs retain their downloaded bank.** The date timer switches within the already loaded calendar; it does not hot-fetch a new deployment. A player with an old tab open beyond the old horizon may need a reload after a refill.
- **Modern browser APIs are assumed.** ES modules, `dialog`, Pointer Events, ResizeObserver, AbortController, `Intl` timezone support and SVG are used. There are no legacy-browser polyfills. The world outline is relatively coarse and has no city labels; test practical pin placement on real touch devices.
- **Sharing depends on device/browser handlers.** No default mail/SMS app means its composer link may do nothing or prompt for an app. SMS body-prefill is best-effort; Copy remains available. Native sharing can be restricted in embedded browsers even if `navigator.share` exists. A native call in the hidden Codex preview remained pending without a visible OS sheet; it was stopped by reloading the owned preview. Real iPhone/Android composer contents and delivery were not validated in this environment. Test those devices before claiming universal composer support; no message was sent during QA.
- **Runtime errors can look like schedule unavailability.** `loadDay` catches selection/loading errors and hides the game. Inspect the browser console and bundled asset responses rather than assuming every unavailable screen is simply an exhausted date.
- **Network/cache robustness is incomplete.** Numeric `Retry-After` is capped at 55 seconds and HTTP-date headers are not parsed, so a future response could request a longer pause than the code honors. No such incident was confirmed. Gzip response-cache writes are not atomic and corrupt-cache reads do not automatically recover; no corruption was observed.
- **The old discovery artifact is incomplete.** It contains 15,885 titles from an interrupted attempt while its category list names seven originally requested categories. It is not a completed seven-league population and was not the final ambiguity background. Current discovery code requests five categories.
- **Documentation wording to keep straight:** the release guard requires at least 181 dates, at least 180 distinct scheduled answers per tier, and at least 365 qualified reserve players per tier. It does not require a full year already scheduled. Some older README wording is looser; the current release has 183 scheduled answers per tier.

Possible future features—accounts, global leaderboard, historical play UI, native-script search, secure score submission and automatic refills—are not implemented or authorized requirements for this handoff. Do not silently add them while doing maintenance.

## 9. How to tell it is working correctly

### Automated and data evidence

- Run the commands in section 2: 51 Node tests pass, release guard reports the current calendar and syntax checks succeed.
- With raw inputs present, `python -B scripts/ingest-tests.py` also runs full graph assertions. Without `graph.json`, its parser/temporal checks can pass while full graph validation is skipped; do not confuse those outcomes. A full successful run prints both `Parser and temporal-overlap regressions passed.` and `Graph identities, geography, symmetry, evidence and known loan-overlap checks passed.` These Python checks were also verified during the handoff audit.
- The frozen data audit had 1,677 direct-source player records (1,672 classified candidates plus five support players), 65,289 archive identities, 53,442 relevant graph identities, 32,737 eligible undirected links and 699,302 possible links. 1,593 of 1,624 comparable careers matched exactly; 31 discrepancies were treated conservatively. “Exact” compares sets of club ID, start/end year and loan flag, not every appearance count or independent factual truth. These are rebuild comparison points, not hardcoded acceptance guarantees for future pools.
- Current cached compiler output qualifies **435 easy / 437 medium / 441 hard**, produces **183 dates / 549 distinct answers**, and ends **2027-06-02**. The compact JSON was about 1,002,147 bytes before the module wrapper. A source refresh may legitimately change counts; investigate large changes.
- `dist/schedule-status.json`, `data/schedule-report.json`, the hydrated calendar and the in-game rules must agree about coverage/counts and 10 km/40 km rules.
- A missing/expired date throws `ScheduleUnavailableError` with `SCHEDULE_MISSING`, `SCHEDULE_UNAVAILABLE` or `SCHEDULE_EXHAUSTED` as appropriate; it must never silently choose an old puzzle.
- To inspect a known date without changing the system clock or source, run:

```powershell
node --input-type=module -e "import {calendar,getPuzzlesForDay} from './dist/puzzles.js'; import {selectDailyPuzzles} from './dist/core.js'; console.log(selectDailyPuzzles(getPuzzlesForDay('2026-12-03'),'2026-12-03',calendar).map(p=>({difficulty:p.difficulty,id:p.id,clues:p.clues.length})));"
```

Expected: easy/medium/hard entries for that date, each with five total stored clues. Only the first three should initially appear in the UI.

### Manual smoke test

1. Load a supported day. Confirm **Ball Knowlly**, prominent **Created by [Instagram icon] @wustl_legends**, easy/medium/hard tabs, initial three clues and five guesses. Both creator links must target `https://www.instagram.com/wustl_legends/`.
2. At narrow phone width (320 CSS pixels was checked), the header/credit and game fit without horizontal scrolling. The map opens as an on-demand dialog, not an always-visible information panel.
3. Search using accents or a known alias. Choose an explicit autocomplete result. An unknown string or duplicate must show feedback without using a guess. A wrong selected player costs 10 base points; a fifth correct guess still solves.
4. Open any chosen teammate's map, place/move a pin, then cancel. Score stays unchanged. Reopen and confirm: location is revealed, scoring applies once, and the player-guess count does not change.
5. A pin at a stored target earns +10 base. Through 40 km there is no deduction; just beyond 40 km there is at least a one-point deduction. At 1,500 km or farther, deduction is capped at 20 base. Medium/hard multiply the displayed effects.
6. Reveal fourth then fifth teammates: each costs 20 base and gains a map button. A hidden teammate's map cannot be scored. The birthplace uses the same distance scale.
7. Solve: score becomes final, new map rewards are locked, and used-map review earns nothing extra. Failing/revealing ends at zero, including previously earned provisional map bonuses.
8. Reload on the same origin: selected round, guesses, revealed hints and score are restored. The previous migration smoke test preserved a solved hard round worth 300 points.
9. Share: exactly one game-level **Share your score** button remains before and after all three rounds finish. It opens **Send your score** with Text/Email/Copy and optional More apps. Preview and encoded destinations contain the date, all three earned scores/maxima, total and the public URL once, with no player names. Partial rounds have explicit status labels. Test Copy success/denial, quiet native cancellation and repeat native clicks; close/reopen and reload must not change the score. On real phones, inspect the resulting message/email draft before sending. The local browser check verified a completed 100/200/300 scorecard totaling 600/840, partial-day labels, Copy success feedback, encoded email/SMS contents and no horizontal overflow at 320 pixels. It did not send a message or validate real mobile composers.
10. Check midnight behavior via core tests or a controlled browser test clock: Chicago winter midnight is 06:00 UTC, summer midnight 05:00 UTC; DST transition days are 23/25 hours. Do not change production date constants to test this.
11. Inspect console/network after relevant UI work: no unexpected script errors; map geometry loads from local assets. Google Fonts failure may change typography but should not prevent play.

For a reproducible **launch-day-only** manual check, the frozen answers are Ronaldinho (easy), Demba Ba (medium) and Nicklas Bendtner (hard). These are development fixtures, not text to expose in the live puzzle UI before a reveal.

