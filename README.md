# Touchline

A playable daily football and geography game. Built as a static site with browser-local progress, responsive maps, and no API key or build dependency.

## Run locally

```sh
npm run dev
npm test
```

Open `http://localhost:4173`. The server binds only to loopback. The deployment directory is `dist/` and the Sites identity is retained in `.openai/hosting.json`.

## Rules

Each day has one easy (×1), medium (×2), and hard (×3) puzzle. A round starts with 100 base points, three teammate clues and five player guesses. Wrong guesses cost 10 base points. Fourth and fifth teammates cost 20 each. Each revealed teammate has one map hint; a separate birthplace map can be used once. There is no nationality reveal.

Map guesses cost 0–20 base points and reveal the location even when wrong. Multiple legitimate shared clubs are accepted; the nearest one is scored. The distance curve interpolates between 25 km/0, 100 km/3, 300 km/8, 750 km/14, and 1,500 km/20. Any miss beyond 25 km costs at least one point.

A correct solve earns `multiplier × max(10, 100 − deductions)`. An exhausted or voluntarily revealed puzzle earns zero. Daily maximum: 600 points.

## Daily reset

`core.js` computes the challenge key and next midnight using `America/Chicago`. This means midnight Central Time, with CST/CDT daylight-saving transitions. The same date selects the same puzzles for everyone. Open tabs switch when the date changes; closed tabs get the new date on opening. No cron or scheduled automation is necessary.

## Puzzle data and limitations

The starter bank contains 21 curated puzzles, seven per difficulty. Each difficulty cycles through its bank every seven days. This is a finite, repeating starter edition, not an automatically researched supply of new football facts. Expand `dist/puzzles.js` to lengthen the rotation. Preserve existing puzzle IDs and fact-check the first three connections together with the visible context before adding a puzzle.

See `dist/data-README.md` for provenance and evidence limitations. The current records support overlapping senior club careers; they are not an exhaustive verification of shared match appearances. All contexts are visible to disambiguate plausible alternative players. Birthplace and shared-club locations are geographic hints, not nationality evidence.

No account or global leaderboard is implemented. Progress is local to the browser and device. As a static game, puzzle answers exist in the downloaded source; the game is intended for casual play, not secure competition. The clock follows the device's current time, converted to Chicago.

## Files

- `dist/app.js`: interface, saved progress, accessible search, share cards, and daily rollover.
- `dist/core.js`: pure game rules, scoring, dates, and validation.
- `dist/map.js` and `dist/map.css`: responsive map interaction and reveal.
- `dist/puzzles.js`: curated bank, player names, aliases, sources, and coordinates.
- `dist/vendor/`: locally served D3, TopoJSON, Natural Earth geometry, and licenses.
- `tests/`: scoring, DST, actual-bank, and data integration checks.

Fonts use Google Fonts with system-font fallbacks. Maps and game logic load from local assets. Deployment source is synchronized through Sites; do not replace the project ID when publishing edits.
