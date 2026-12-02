"""Senior national-team spells and capital-city map targets. Standard-library Python only.

  python scripts/ingest-national.py fetch [--direct-only] [--max-minutes N]   # resumable, cached, serial reads
  python scripts/ingest-national.py graph   # add national edges to the graph snapshot

`fetch` reads the infobox nationalyearsN/nationalteamN/nationalcapsN fields of
every player in the graph (direct-source and background) and resolves each
senior national team to its country's capital city(s) through Wikidata P36.
Output: data/raw/national-teams.json and the tracked data/national-teams.json.gz.

`graph` applies the same rule as club clues: both players need positive caps for
the team and a shared January boundary inside both national-team spells. The
capital is the map target. Possible (ambiguity) edges use the full year ranges
and include background players. Existing club targets are never changed.
This is squad-overlap evidence, not same-fixture evidence.
"""
import gzip
import hashlib
import importlib.util
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw'
SNAPSHOT = ROOT / 'data' / 'national-teams.json.gz'
spec = importlib.util.spec_from_file_location('ingest_wikipedia', ROOT / 'scripts' / 'ingest-wikipedia.py')
wiki = importlib.util.module_from_spec(spec); spec.loader.exec_module(wiki)

EVIDENCE = 'documented_senior_national_team_overlap'
# Youth, Olympic, B, amateur, futsal/beach and representative-XI sides are not senior national teams.
NOT_SENIOR = re.compile(r'\bU-?\d{2}\b|under-?\s?\d{2}|olympic|\bB\b|amateur|youth|futsal|beach|minifootball|indoor|deaf|blind|amputee|cerebral|paralympic|women|\bXI\b|universiade|'
                        r'student|military|reserve|semi-pro|non-league|league representative|\bC\b|\bA\'|\bA team\b', re.I)
# Teams without FIFA/national status (regional selections) are excluded.
REGIONAL = {'Catalonia', 'Basque Country', 'Galicia', 'Andalusia', 'Corsica', 'Brittany', 'Padania', 'Occitania',
            'Northern Cyprus', 'Kurdistan Region', 'Iraqi Kurdistan', 'Tibet', 'Sápmi', 'Western Armenia', 'Provence',
            'Canary Islands', 'Asturias', 'Aragon', 'Valencian Community', 'Castile and León', 'Extremadura',
            'Sardinia', 'Sicily', 'Ellan Vannin', 'Isle of Man', 'Jersey', 'Guernsey', 'Monaco', 'Vatican City', 'Greenland', 'Zanzibar',
            'County of Nice', 'Székely Land', 'Felvidék', 'Abkhazia', 'South Ossetia', 'Artsakh', 'Cascadia'}
# De facto seats people will reasonably pin, accepted alongside the official capital.
EXTRA_CAPITALS = {'Q983': ['Q3818']}  # Equatorial Guinea: Malabo (official capital moved to Ciudad de la Paz)
LAST, GAP = 0.0, 2.0

def query(params, endpoint=wiki.API):
    """Same cache layout as ingest-wikipedia.py, with patient adaptive pacing for shared IPs."""
    global LAST, GAP
    params = {'format': 'json', 'formatversion': 2, 'maxlag': 30 if endpoint == wiki.WDAPI else 5, **params}
    url = endpoint + '?' + urllib.parse.urlencode(params)
    path = RAW / 'api-cache' / (hashlib.sha256(url.encode()).hexdigest() + '.json.gz')
    if path.exists():
        with gzip.open(path, 'rt', encoding='utf-8') as f: return json.load(f)
    for attempt in range(40):
        time.sleep(max(0, GAP - (time.monotonic() - LAST))); LAST = time.monotonic()
        try:
            request = urllib.request.Request(url, headers={'User-Agent': wiki.UA, 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(request, timeout=90) as response:
                body = response.read()
                if response.headers.get('Content-Encoding') == 'gzip': body = gzip.decompress(body)
            data = json.loads(body)
            if 'error' in data:
                if data['error'].get('code') == 'maxlag': raise RuntimeError('maxlag')
                raise ValueError(json.dumps(data['error']))
            path.parent.mkdir(parents=True, exist_ok=True)
            with gzip.open(path, 'wt', encoding='utf-8') as f: json.dump(data, f, ensure_ascii=False)
            GAP = max(2.0, GAP * 0.95)
            return data
        except ValueError: raise
        except Exception as error:
            retry = error.headers.get('Retry-After', '') if isinstance(error, urllib.error.HTTPError) else ''
            GAP = min(20.0, GAP * 1.5)
            delay = min(120, max(10 * (attempt + 1), int(retry) if retry.isdigit() else 0))
            print('Retry', attempt + 1, type(error).__name__, str(error)[:80], 'wait', delay, flush=True)
            time.sleep(delay)
    raise RuntimeError('Too many failed requests: ' + url)

def label(entity):
    # Many place names now live only under Wikidata's language-neutral 'mul' label.
    labels = entity.get('labels', {})
    return (labels.get('en') or labels.get('mul') or {}).get('value')

def load_graph():
    raw = RAW / 'graph.json'
    if raw.exists(): return json.loads(raw.read_text(encoding='utf-8')), raw
    with gzip.open(ROOT / 'data' / 'graph.json.gz', 'rt', encoding='utf-8') as f: return json.load(f), ROOT / 'data' / 'graph.json.gz'

def pages(titles, with_content=True, quiet=False):
    """Resolve titles (following redirects) to pages; returns {requested title: page}."""
    out = {}
    unique = list(dict.fromkeys(t.replace('_', ' ') for t in titles))
    for index, batch in enumerate(wiki.batches(unique)):
        params = {'action': 'query', 'prop': 'pageprops' + ('|revisions' if with_content else ''),
                  'titles': '|'.join(batch), 'redirects': 1}
        if with_content: params.update(rvprop='content|ids', rvslots='main', rvsection=0)
        data = query(params).get('query', {})
        mapping = {v['from']: v['to'] for key in ['normalized', 'redirects'] for v in data.get(key, [])}
        by_title = {p['title']: p for p in data.get('pages', [])}
        for title in batch:
            canonical = title
            for _ in range(8):
                if canonical not in mapping: break
                canonical = mapping[canonical]
            if canonical in by_title: out[title] = by_title[canonical]
        if index % 20 == 0 and not quiet: print('pages', min((index + 1) * 50, len(unique)), '/', len(unique), flush=True)
    return out

def national_spells(page):
    revisions = page.get('revisions', [])
    if not revisions or 'missing' in page: return []
    info = wiki.fields(revisions[0].get('slots', {}).get('main', {}).get('content', ''))
    # Infoboxes use both nationalyears1 and national_years1 spellings.
    info = {re.sub(r'^national_', 'national', k): v for k, v in info.items()}
    spells = []
    for number in sorted(int(k[13:]) for k in info if re.fullmatch(r'nationalyears\d+', k)):
        raw_team = info.get('nationalteam' + str(number), '')
        team_links = wiki.links(raw_team)
        years = wiki.parse_years(info['nationalyears' + str(number)])
        if not years or not team_links: continue
        title, name = team_links[0]
        if 'national' not in title.lower() or NOT_SENIOR.search(title) or NOT_SENIOR.search(name): continue
        caps_raw = wiki.plain(info.get('nationalcaps' + str(number), '')).replace(',', '')
        caps = int(caps_raw) if re.fullmatch(r'\d+', caps_raw) else None
        spells.append({'seq': number, 'teamTitle': title, 'teamName': name, **years, 'caps': caps,
                       'revision': revisions[0]['revid']})
    return spells

def country_name(team_title):
    return re.sub(r"\s+(?:men's\s+)?national\s+(?:association\s+)?(?:football|soccer)\s+team$", '', team_title, flags=re.I).strip()

def fetch(args):
    graph, source = load_graph()
    print('graph:', source.relative_to(ROOT), len(graph['players']), 'players', flush=True)
    # Game-eligible (direct-source) players first; background players only feed the
    # alternative-answer check and are skipped with --direct-only.
    # Resumable: players already read (recorded in the tracked snapshot) are skipped,
    # and --max-minutes stops reading player pages in time to save what was read.
    prior = load_national() if (RAW / 'national-teams.json').exists() or SNAPSHOT.exists() else {}
    fetched = set(prior.get('fetchedPlayers', []))
    # Re-apply the senior-team filter so saved spells follow the current rules.
    senior = lambda sp: not NOT_SENIOR.search(sp['teamTitle']) and not NOT_SENIOR.search(sp.get('teamName', ''))
    players = {pid: kept for pid, spells in prior.get('players', {}).items() if (kept := [sp for sp in spells if senior(sp)])}
    direct = lambda p: p.get('difficulty') is not None or p['id'] in graph['edges']
    eligible = [p for p in graph['players'] if p.get('wikipediaTitle')]
    todo = sorted((p for p in eligible if p['id'] not in fetched and (direct(p) or not args.direct_only)), key=lambda p: not direct(p))
    deadline = time.monotonic() + args.max_minutes * 60 if args.max_minutes else None
    print('players to read:', len(todo), 'already read:', len(fetched), flush=True)
    for index, batch in enumerate(wiki.batches(todo)):
        if deadline and time.monotonic() > deadline: print('Time limit reached; saving progress.', flush=True); break
        got = pages([p['wikipediaTitle'] for p in batch], quiet=True)
        for p in batch:
            spells = national_spells(got[p['wikipediaTitle']]) if p['wikipediaTitle'] in got else []
            if spells: players[p['id']] = spells
            else: players.pop(p['id'], None)
            fetched.add(p['id'])
        if index % 10 == 0: print('player pages', min((index + 1) * 50, len(todo)), '/', len(todo), flush=True)
    coverage = {'complete': all(p['id'] in fetched for p in eligible), 'read': len(fetched & {p['id'] for p in eligible}),
                'total': len(eligible), 'directComplete': all(p['id'] in fetched for p in eligible if direct(p))}
    team_titles = sorted({s['teamTitle'] for spells in players.values() for s in spells})
    team_pages = pages(team_titles, with_content=False)
    canonical_team = {t: team_pages[t]['title'] for t in team_titles if t in team_pages}
    countries = {t: country_name(t) for t in set(canonical_team.values())}
    country_pages = pages(sorted(set(countries.values())), with_content=False)
    qid = lambda page: (page or {}).get('pageprops', {}).get('wikibase_item')
    def entities(ids):
        ids = sorted({i for i in ids if i}); out = {}
        for batch in wiki.batches(ids):
            out.update(query({'action': 'wbgetentities', 'ids': '|'.join(batch), 'props': 'labels|claims',
                              'languages': 'en|mul'}, wiki.WDAPI).get('entities', {}))
        return out
    team_entities = entities(qid(team_pages[t]) for t in team_titles if t in team_pages)
    country_ids = {}
    for team in set(canonical_team.values()):
        cq = qid(country_pages.get(countries[team]))
        tq = qid(team_pages.get(team)) or qid(next((p for t, p in team_pages.items() if p['title'] == team), None))
        fallback = (wiki.qids(team_entities.get(tq, {}), 'P1532') or wiki.qids(team_entities.get(tq, {}), 'P17') or [None])[0]
        country_ids[team] = [c for c in [cq, fallback] if c]
    country_entities = entities(c for ids in country_ids.values() for c in ids)
    def capitals(entity):
        claims = [c for c in entity.get('claims', {}).get('P36', [])
                  if c.get('rank') != 'deprecated' and c.get('mainsnak', {}).get('snaktype') == 'value']
        current = [c for c in claims if 'P582' not in c.get('qualifiers', {})]
        preferred = [c for c in current if c.get('rank') == 'preferred']
        return [c['mainsnak']['datavalue']['value']['id'] for c in (preferred or current or claims)]
    team_capitals = {}
    for team, ids in country_ids.items():
        chosen = next(((c, capitals(country_entities.get(c, {}))) for c in ids if capitals(country_entities.get(c, {}))), (None, []))
        if chosen[0]: chosen = (chosen[0], list(dict.fromkeys(chosen[1] + EXTRA_CAPITALS.get(chosen[0], []))))
        team_capitals[team] = chosen
    capital_entities = entities(c for _, caps in team_capitals.values() for c in caps)
    teams, unresolved = {}, []
    for team, (cq, caps) in sorted(team_capitals.items()):
        country = label(country_entities.get(cq, {})) or countries[team]
        if countries[team] in REGIONAL or country in REGIONAL: unresolved.append({'team': team, 'reason': 'regional'}); continue
        targets = []
        for cap in caps:
            entity = capital_entities.get(cap, {})
            coords = [v for v in wiki.values(entity, 'P625') if v.get('globe', '').endswith('/Q2')]
            if coords and label(entity):
                targets.append({'id': cap, 'name': label(entity), 'lat': coords[0]['latitude'], 'lng': coords[0]['longitude'],
                                'sources': ['https://www.wikidata.org/wiki/' + cq, 'https://www.wikidata.org/wiki/' + cap]})
        if not targets: unresolved.append({'team': team, 'country': country, 'reason': 'no capital with coordinates'}); continue
        team_page = next((p for p in team_pages.values() if p['title'] == team), {})
        teams[team] = {'id': qid(team_page) or 'enwiki:' + str(team_page.get('pageid', team)), 'title': team,
                       'country': country, 'countryId': cq, 'capitals': targets, 'sources': [wiki.wiki_url(team)]}
    for spells in players.values():
        for s in spells: s['teamTitle'] = canonical_team.get(s['teamTitle'], s['teamTitle'])
    result = {'schemaVersion': 1, 'fetchedAt': wiki.NOW, 'coverage': coverage, 'fetchedPlayers': sorted(fetched), 'license': 'CC BY-SA 4.0 (Wikipedia); CC0 (Wikidata)',
              'evidenceBasis': EVIDENCE, 'players': players, 'teams': teams, 'unresolvedTeams': unresolved}
    wiki.dump(RAW / 'national-teams.json', result)
    with gzip.open(SNAPSHOT, 'wt', encoding='utf-8') as f: json.dump(result, f, ensure_ascii=False, separators=(',', ':'))
    print(json.dumps({'coverage': coverage, 'playersWithNationalSpells': len(players), 'teams': len(teams), 'unresolved': unresolved}, ensure_ascii=False, indent=1))

def load_national():
    raw = RAW / 'national-teams.json'
    if raw.exists(): return json.loads(raw.read_text(encoding='utf-8'))
    with gzip.open(SNAPSHOT, 'rt', encoding='utf-8') as f: return json.load(f)

def apply_national(graph, national):
    """Add national-team targets/edges in place. Idempotent: earlier national data is removed first."""
    players = {p['id']: p for p in graph['players']}
    direct = {p['id'] for p in graph['players'] if p.get('difficulty') is not None} | set(graph['edges'])
    for pid, edges in list(graph['edges'].items()):
        kept = []
        for e in edges:
            clubs = [c for c in e['clubs'] if c.get('kind') != 'national']
            if clubs: kept.append({**e, 'clubs': clubs, 'evidenceBasis': 'documented_senior_club_overlap'})
        graph['edges'][pid] = kept
    teams = national['teams']
    safe, possible = {}, {}
    for pid, spells in national['players'].items():
        if pid not in players: continue
        for s in spells:
            if s['teamTitle'] not in teams: continue
            for year in range(s['startYear'], s['endYear'] + 1): possible.setdefault((s['teamTitle'], year), set()).add(pid)
            if pid in direct and s.get('caps') and s['caps'] > 0:
                for year in range(s['startYear'] + 1, s['endYear'] + 1): safe.setdefault((s['teamTitle'], year), set()).add(pid)
    pairs = {}
    for (team, year), members in safe.items():
        ordered = sorted(members)
        for i, a in enumerate(ordered):
            for b in ordered[i + 1:]: pairs.setdefault((a, b), {}).setdefault(team, set()).add(year)
    added_pairs = 0
    for (a, b), shared in pairs.items():
        targets = []
        for team_title, years in sorted(shared.items()):
            team = teams[team_title]
            for cap in team['capitals']:
                targets.append({'id': team['id'] + ':' + cap['id'], 'name': team['country'] + ' national team', 'city': cap['name'],
                                'country': team['country'], 'lat': cap['lat'], 'lng': cap['lng'], 'kind': 'national',
                                'years': ', '.join(str(y) for y in sorted(years)), 'overlapBoundaries': sorted(years),
                                'sources': list(dict.fromkeys(players[a].get('sources', []) + players[b].get('sources', []) + team['sources'] + cap['sources']))})
        for x, y in [(a, b), (b, a)]:
            edges = graph['edges'].setdefault(x, [])
            existing = next((e for e in edges if e['id'] == y), None)
            if existing:
                existing['clubs'] = existing['clubs'] + targets
                existing['evidenceBasis'] = 'documented_senior_club_and_national_team_overlap'
            else: edges.append({'id': y, 'clubs': targets, 'evidenceBasis': EVIDENCE})
        added_pairs += 1
    possible_edges = {k: set(v) for k, v in graph['possibleEdges'].items()}
    for members in possible.values():
        for pid in members & direct:
            possible_edges.setdefault(pid, set()).update(members - {pid})
            for other in members - {pid}: possible_edges.setdefault(other, set()).add(pid)
    graph['possibleEdges'] = {k: sorted(v) for k, v in possible_edges.items()}
    graph['evidenceBasis'] = 'documented_senior_club_or_national_team_overlap'
    # Until every graph player has been read, national-only links stay out of the
    # opening three clues (scripts/build-schedule.mjs), so the alternative-answer
    # check remains as complete as the club data.
    graph['nationalCoverage'] = national.get('coverage', {'complete': False})
    graph['stats']['nationalTeamPairs'] = added_pairs
    graph['stats']['nationalOnlyPairs'] = sum(1 for es in graph['edges'].values() for e in es if e['evidenceBasis'] == EVIDENCE) // 2
    return graph

def build(args):
    graph, source = load_graph()
    apply_national(graph, load_national())
    text = json.dumps(graph, ensure_ascii=False, separators=(',', ':'))
    if (RAW / 'graph.json').exists(): (RAW / 'graph.json').write_text(text, encoding='utf-8')
    with gzip.open(ROOT / 'data' / 'graph.json.gz', 'wt', encoding='utf-8', compresslevel=9) as f: f.write(text)
    print(json.dumps({k: graph['stats'][k] for k in ['nationalTeamPairs', 'nationalOnlyPairs', 'safeUndirectedEdges']}))

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    import argparse
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('mode', choices=['fetch', 'graph'])
    parser.add_argument('--direct-only', action='store_true', help='fetch only game-eligible players (no background ambiguity data)')
    parser.add_argument('--max-minutes', type=float, help='stop reading player pages after this long and save progress')
    args = parser.parse_args()
    {'fetch': fetch, 'graph': build}[args.mode](args)
