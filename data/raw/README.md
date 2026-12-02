# Wikipedia ingestion and overlap graph

`scripts/ingest-wikipedia.py` reads the public English Wikipedia Action API,
with a descriptive user agent, serial requests, caching and backoff. Wikipedia
uses `maxlag=5`; historical Wikidata facts tolerate 30 seconds of replica lag.
No API key or paid database is used. Downloaded content is data only.

Commands (Python standard library only):

```
python scripts/ingest-wikipedia.py players
python scripts/ingest-wikipedia.py players --discover
python scripts/ingest-wikipedia.py enrich
python scripts/ingest-wikipedia.py clean-names
python scripts/build-graph.py
python scripts/ingest-tests.py
python scripts/ingest-national.py fetch --max-minutes 90
python scripts/ingest-national.py graph
```

`ingest-national.py` reads senior national-team spells (`nationalyearsN`,
`nationalteamN`, `nationalcapsN`; youth, Olympic and B teams excluded) and each
country's capital (Wikidata P36 with coordinates). It is resumable: progress is
kept in the tracked `data/national-teams.json.gz`, so repeated time-boxed runs
continue where the last one stopped. `build-graph.py` applies it automatically.

The first command fetches the current `data/player-tiers.json` candidates. The
discovery command adds the five major European men's league player categories
for a much wider ambiguity-checking population. Categories describe historical
league membership, not current employment. `--use-discovery` reuses the discovered
title list. Reruns reuse cached replies and preserve resolved identities.

## Provenance and reuse

Player facts retain canonical Wikipedia title, page ID, Wikidata ID where
available, exact revision ID and both article/revision URLs. Senior spells are
extracted from numbered `yearsN`, `clubsN`, `capsN` fields only. Youth, national
team, manager and coach fields are excluded here; senior national-team spells
are read separately by `ingest-national.py`. Loan markers are retained.

Wikipedia contributors, CC BY-SA 4.0 where applicable:
https://creativecommons.org/licenses/by-sa/4.0/
Wikidata structured data is CC0:
https://www.wikidata.org/wiki/Wikidata:Licensing

The raw cache includes source wikitext and is kept outside the published `dist`
directory. Published records should retain source links and attribution. No
club logos, photos, or proprietary football databases are used here.

Primary API documentation:

- https://www.mediawiki.org/wiki/API:Revisions
- https://www.mediawiki.org/wiki/API:Query
- https://www.mediawiki.org/wiki/API:Categorymembers
- https://www.mediawiki.org/wiki/API:Continue
- https://www.mediawiki.org/wiki/API:Etiquette
- https://www.mediawiki.org/wiki/API:Geosearch
- https://www.wikidata.org/wiki/Wikidata:Data_access

## Temporal evidence

This is **documented senior club overlap**, not a claim that both players entered
the same competitive fixture. Year-only career fields do not prove exact transfer
dates. An eligible edge requires positive recorded league appearances for both
players and a common January boundary inside the two documented spells. A
2015–2016 spell, for example, includes the boundary between 2015 and 2016. A
same-year spell does not have such a boundary and is unavailable as a generated
clue without additional evidence.

Parent-club boundaries covered by any possible loan-away interval are removed.
This intentionally loses some valid short connections. Reserve/youth squad
names are excluded from eligible links. Unknown or zero league appearances are
also excluded from eligible links, while remaining relevant to ambiguity checks.

`possibleEdges` uses the wider inclusive year ranges. A player who could have
overlapped all three opening clues prevents a uniqueness claim, even if the dates
are too uncertain for that player's own eligible edges. This is conservative:
some valid puzzles will be rejected because two transfers share a calendar year.
Uniqueness is relative to every ingested player, not a claim to cover every
professional footballer in history.

The wider ambiguity background also uses the data-only **OpenFootballBase
data-1.38.0** release. Its 511,332 career rows retain Wikipedia title/revision
provenance. The archive SHA-256 is
`7a465f1b8623fbfd5f817c5efecd783d5c5116db0da703e2bae40718c15b22c5`, verified
against GitHub's asset digest; individual extracted tables match their manifest
SHA-256 hashes. Exact provenance and a direct-source comparison are stored in
`openfootballbase/provenance.json` and `openfootballbase/comparison.json`.

Release: https://github.com/florentfougeres/OpenFootballBase-Data/releases/tag/data-1.38.0
Data dictionary: https://github.com/florentfougeres/OpenFootballBase-Data/blob/main/docs/en/data-model.md

The official Apache Arrow `pyarrow` 26.0.1 decoder (Apache-2.0) is isolated under `_vendor`;
no code from the data repository is installed or executed. These archive records
can reject an ambiguous triple but cannot create an eligible clue. The possible
graph is projected onto directly sourced legal clue players: it keeps every
background competitor adjacent to each legal clue, without storing irrelevant
background-to-background pairs. This preserves the opening-triple intersection.

## Geography

Birthplace coordinates come from the linked Wikipedia place or Wikidata P19,
with P625 coordinates and P17 country, following P131 administrative parents
when necessary. Club cities prefer the article's explicit "based in" place, then
Wikidata headquarters or administrative location claims. Stadiums and generic
country/list pages are excluded. Missing geography is not invented; unavailable
targets are omitted and appear in `graph-report.json`. Pins represent named
places rather than birth addresses. Country labels are present-day geographic
labels where the source provides them.

## Output contract

`graph.json` contains `players`, `edges`, `possibleEdges`, `stats`, source notes
and a schema version. Each player has stable `id`, `name`, `wikipediaTitle`,
`aliases`, `difficulty` (null for background players), `sources`, and sourced
`birthplace` when resolved. `edges[id]` contains `{id, clubs, evidenceBasis}`;
each club includes city coordinates, sources, and the overlap boundary years.
`possibleEdges[id]` is a list of player IDs for initial-triple ambiguity checks.

The calendar compiler must independently verify five distinct clues, eligible
links, a unique opening triple across `possibleEdges`, at least 365 distinct
answers per tier, the answer-repeat interval, and five entirely different clues
when an answer returns. Ingestion alone does not guarantee those constraints.

## Frozen build audit — 2026-12-02

- 1,677 directly fetched player records; 1,672 currently classified answer
  candidates (499 easy, 530 medium, 643 hard), all with complete birth geography.
- 65,289 archive player identities with usable stable-ID career records; 53,442
  relevant identities in the projected ambiguity graph.
- 32,737 eligible undirected teammate edges and 699,302 possible edges.
- Candidates with at least 15 eligible neighbors: 475 easy, 468 medium, 477 hard.
  The separate calendar compiler applies the additional opening-triple and
  disjoint-version tests before selecting answers.
- 1,593 of 1,624 directly comparable archive careers matched the direct extract
  exactly. The 31 differences include updated spells, missing obscure club IDs,
  different source revisions, and reserve-club links. Direct records define
  eligible edges; the union makes ambiguity screening more conservative.
- Only eight potential pair targets were omitted because their club geography
  remained unresolved. No remaining club target is labeled as a stadium or a
  generic whole-country coordinate.
- `ingest-tests.py` passes the parser, temporal, reserve, identity, geography,
  graph-symmetry, evidence and known-loan regressions on this frozen graph.
- A final cached display audit cleaned 84 names: honorific/post-nominal markup
  is removed, while native-script second lines are kept as search aliases.
  Regression checks preserve real names such as Dame N'Doye and Salvatore
  Sirigu. A before/after checksum confirmed IDs, edges and statistics unchanged;
  the changes are recorded in `name-cleanup-audit.json`.

These counts describe the source graph, not a claim of same-fixture verification
or complete worldwide professional-football coverage. The published game uses a
rolling six-month calendar with the broader qualified pool held in reserve.
