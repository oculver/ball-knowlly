# Ball Knowlly

A playable daily football and geography game. Built as a static site with browser-local progress, responsive maps, and no API key or build dependency.

## Run locally

```sh
node server.mjs
node --test tests/*.test.mjs
```

Open `http://localhost:4173`. The server binds only to loopback. The deployment directory is `dist/`. Live site: https://oculver.github.io/ball-knowlly/ — every push to `main` that passes the tests deploys automatically via GitHub Actions (`.github/workflows/deploy.yml`).

## Rules

Each day has one easy (×1), medium (×2), and hard (×3) puzzle. Teammates can be club or international (senior national-team) teammates; clues aren't labelled. For an international teammate, the map target is the capital city of the country they played for together. A round starts with 100 base points, three teammate clues and five player guesses. Wrong guesses cost 10 base points. Fourth and fifth teammates cost 20 each. Each revealed teammate has one map hint; a separate birthplace map can be used once. There is no nationality reveal.

Map guesses within 10 km earn 10 base points, once per hint. Pins over 10 km and within 40 km have no cost or bonus. Other pins cost 1–20 base points. Every confirmed map reveals the location. Multiple documented shared clubs are accepted; the nearest one is scored. The distance curve interpolates between 40 km/0, 100 km/3, 300 km/8, 750 km/14, and 1,500 km/20. Any miss beyond 40 km costs at least one point.

A correct solve earns `multiplier × (max(10, 100 − deductions) + exact-pin bonuses)`. Thus bonuses remain meaningful even at the score floor and earn +10/+20/+30 on easy/medium/hard. An exhausted or voluntarily revealed puzzle earns zero. Daily maximum: 840 points (140/280/420), achieved using the initial three teammates’ map hints and the birthplace. Buying extra teammates costs more than their possible map bonus.

## Daily reset

`core.js` computes the challenge key and next midnight using `America/Chicago`. This means midnight Central Time, with CST/CDT daylight-saving transitions. The same date selects the same puzzles for everyone. Open tabs switch when the date changes; closed tabs get the new date on opening. No cron or scheduled automation is necessary.

## Puzzle data and limitations

Challenges use an explicit dated calendar, never a modulo rotation. The release check requires at least 365 distinct mystery players per difficulty. A mystery player cannot return within 365 days across any difficulty. On return, all five clue players must differ from their previous appearance; reordering a previously used five-clue set does not make a new puzzle. The published 2 December 2026 puzzles retain their IDs and content so saved progress continues to work.

The calendar compiler prepares a rolling six-month supply; actual released coverage, reserve-pool counts and payload size are recorded in `data/schedule-report.json` and shown in the game rules. An active Codex check reviews the supply every two months and flags less than 120 days remaining. It reports when replenishment is needed. A finite factual database cannot promise an infinite supply: missing or exhausted dates show an unavailable state, never recycled puzzles. Extend the published ledger before its horizon. New data must preserve every existing dated slot.

See `dist/data-README.md` and `data/raw/README.md` for provenance and evidence limits. The records support overlapping senior club or national-team careers, not audited shared match appearances. National-team data comes from `scripts/ingest-national.py` (see `HANDOFF.md`); international clues start on 2027-06-03 so already-scheduled puzzles are unchanged. Easy features established players; medium targets cult heroes and supporting players; hard relies on less familiar careers and unexpected links. Birthplace and shared-club locations are geographic hints, not nationality evidence. Progress stays in the existing v2 browser storage namespace; map scores are reconstructed using the updated rules.

## Extend the calendar

1. Update the editorial candidate tiers in `data/player-tiers.json`.
2. Run the Python ingestion and enrichment commands documented in `data/raw/README.md`. They cache public Wikipedia/Wikidata responses and back off when throttled.
3. Run `node scripts/build-schedule.mjs`. It rejects insufficient pools, ambiguous opening triples and reused hints. Set `TOUCHLINE_THROUGH` to a later ISO date to extend coverage; existing dates remain fixed.
4. Run `node --test tests/*.test.mjs` and `node scripts/verify-release.mjs`, review the generated eligibility report, then merge to `main`; GitHub Actions tests and deploys `dist/`.

The publication ledger uses canonical player identities. The browser bundle interns club locations and hydrates only the selected day's three puzzles. Raw article caches are excluded from the deployment. No daily Wikipedia request or hosted cron is needed to serve the prepared schedule.

No account or global leaderboard is implemented. Progress is local to the browser and device. As a static game, puzzle answers exist in the downloaded source; the game is intended for casual play, not secure competition. The clock follows the device's current time, converted to Chicago.

## Sharing

One **Share your score** button in Your Matchday opens a scorecard with each round's earned score, the total and a link for a friend to play. Choose **Text a friend**, **Email a friend**, **Copy score**, or **More apps** when native sharing is available. Unfinished/failed rounds are labeled, and no answers are included. The user's own messaging/email app handles recipient selection and sending. SMS prefill and native targets depend on the device; Copy remains available. See `HANDOFF.md` for compatibility details and validation limits.

## Files

- `dist/app.js`: interface, saved progress, accessible search, share cards, and daily rollover.
- `dist/share.js`: shared scorecard formatting and encoded email/SMS links.
- `dist/core.js`: pure game rules, scoring, dates, and validation.
- `dist/map.js` and `dist/map.css`: responsive map interaction and reveal.
- `dist/puzzles.js`, `dist/puzzle-loader.js`, `dist/puzzle-bank.js`: compact published data, search catalogue and daily hydration.
- `scripts/`: source ingestion, overlap graph, calendar compiler and release guard.
- `data/schedule-ledger.json`: immutable published dates and canonical answer/clue identities.
- `dist/vendor/`: locally served D3, TopoJSON, Natural Earth geometry, and licenses.
- `tests/`: scoring, DST, actual-bank, and data integration checks.

Fonts use Google Fonts with system-font fallbacks. Maps and game logic load from local assets. Deployment is GitHub Pages from `main`. `data/graph.json.gz` is a tracked compressed copy of the frozen raw graph so the calendar can be extended without the ignored raw caches; the full raw snapshot is backed up outside Git (see HANDOFF.md).
