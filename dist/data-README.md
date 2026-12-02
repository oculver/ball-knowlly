# Ball Knowlly: sourced daily connections

Created by [@wustl_legends](https://www.instagram.com/wustl_legends/).

The game uses a rolling six-month published calendar backed by a larger editorial player pool. Actual coverage and pool sizes are in [schedule-status.json](./schedule-status.json). An automatic supply check runs every two months; it reports when the calendar needs extending.

## Difficulty

Easy features established players who were good for several years, at roughly the original game's hard level. Medium features cult Premier League names and supporting players at good teams, such as Jan Vertonghen and Toby Alderweireld. Hard features less familiar careers and unexpected connections, such as Eric Maxim Choupo-Moting, Xherdan Shaqiri and Joe Allen. The ×1/×2/×3 multipliers are unchanged.

Candidate names are classified editorially. Eligibility is then checked against sourced career records, complete geography and sufficient distinct clues. No identifying career summary is shown before a solve.

## Repeat rules

Every date points to an explicit puzzle variant. Adding players never changes an existing published date. The 2 December 2026 puzzles preserve their earlier identifiers and content.

A mystery player cannot return within 365 calendar days, across all difficulty levels. When they return, none of the five teammate clues may match their previous appearance. The same unordered five-clue set cannot be published again: rearranging the names is not a new puzzle. These rules are validated against the permanent publication ledger when the calendar is extended.

A finite factual database cannot guarantee infinitely many puzzles. The site displays its actual coverage date. If that schedule is ever exhausted, it shows an unavailable message instead of recycling an old challenge.

## Career evidence

Eligible clues use senior first-team career records fetched directly from public English Wikipedia biographies. Sources retain their canonical titles, Wikidata identities and revision links. Youth, Olympic, manager/player and reserve-team relationships are excluded. Zero or unknown league appearances do not create eligible connections. From 4 December 2026, clues can also be senior national-team teammates: both players need recorded caps for the same national team and a common calendar-year boundary in their national-team spells.

Year-only career dates are handled conservatively. Both spells must include a common calendar-year boundary; parent-club boundaries covered by a possible loan-away period are removed. This intentionally excludes some real short overlaps when the source lacks precise dates. Listed years are selected shared boundaries, not exhaustive contract dates.

The relationship is documented senior club or national-team overlap, not proof that both players entered the same competitive fixture. Wikipedia errors and omissions can still affect the records.

Opening triples are checked against a broader possible-overlap population, including uncertain transfer years. OpenFootballBase data-1.38.0 supplies additional possible competitors with Wikipedia provenance. Its archive and career-table checksums were verified, and comparable records were audited against the direct sample. It does not supply the eligible clue edges. A missing or uncertain competitor can still limit uniqueness; this is a check against the sourced population, not every player in history.

The earlier ambiguous Tevez and Boateng examples motivated this broader check. Distinct people with the same name retain separate identities and disambiguated labels; selecting an explicit player ID determines the answer.

## Geography and scoring

Birthplaces and shared club home cities use sourced settlement coordinates from Wikipedia and Wikidata, including administrative-place fallback where required. They represent towns or cities, not birth hospitals, player homes or exact stadium locations. For international teammates, the target is the capital city of that country (Wikidata); where a country has several official capitals, each is accepted. Multiple documented shared teams are accepted; the nearest valid target is scored.

Pins within 10 km earn 10 base points. Over 10 km through 40 km has no penalty. The remaining curve interpolates through 100 km/3, 300 km/8, 750 km/14 and 1,500 km/20 base-point deductions. Bonuses and deductions use the same global scale for birthplace and club maps, then apply the difficulty multiplier. Each map can be scored once; review is free.

## Sources and attribution

- Player facts: linked English Wikipedia biographies and captured revisions.
- Places and identities: [Wikidata](https://www.wikidata.org/), CC0 structured data.
- Additional ambiguity coverage: OpenFootballBase data-1.38.0, with source titles and revision IDs; its audit is recorded in the source checkout.
- Wikipedia contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) where applicable.
- Map geometry: [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), through world-atlas.

No player photographs, club logos or proprietary Transfermarkt database are used. The published game runs from prepared static data and does not call Wikipedia during play. The local source documentation describes the ingestion, checksums, calendar extension and release checks.
