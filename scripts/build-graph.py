"""Build conservative documented club-overlap and possible-overlap graphs.

Certain edges require both players to have positive league appearances and a
shared calendar-year boundary inside their career spells. Parent-club boundaries
covered by any possible loan-out interval are removed. Same-year transitions are
possible edges only. This is squad-overlap evidence, not same-fixture evidence.
"""
import collections
import datetime as dt
import itertools
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw'

def safe_boundaries(player, spell):
    if not spell.get('apps') or spell['apps'] <= 0: return set()
    reserve = re.search(r'(?:\b(?:II|III|U23|U21|U19|Reserves|Academy)\b|\bB$|\bC$|\s2$|\bJong\b|Castilla|Barcelona Atl[eè]tic|Bilbao Athletic|Sevilla Atl[eé]tico)', spell['clubTitle'], re.I)
    reserve = reserve or re.search(r'(?:\b(?:II|III|U23|U21|U19|Reserves|Academy)\b|\bB$|\bC$|\s2$|\bJong\b)', spell.get('clubName', ''), re.I)
    if reserve and not spell['clubTitle'].startswith('Willem II'): return set()
    if spell.get('canonicalClubTitle', spell['clubTitle']).startswith(('List of ', 'Football in ', 'Norwegian reserve')): return set()
    # The January boundary belongs to a spell beginning in an earlier year and
    # ending in that year or later; no assumption about summer transfer dates.
    boundaries = set(range(spell['startYear'] + 1, spell['endYear'] + 1))
    if not spell['loan']:
        for loan in player['career']:
            if loan['loan'] and loan.get('clubId') != spell.get('clubId'):
                boundaries.difference_update(range(loan['startYear'], loan['endYear'] + 1))
    return boundaries

def main():
    players = json.loads((RAW / 'players.json').read_text(encoding='utf-8'))['players']
    club_file = RAW / 'clubs.json'
    clubs = {c['id']: c for c in json.loads(club_file.read_text(encoding='utf-8'))['clubs']} if club_file.exists() else {}
    by_id = {p['id']: p for p in players}
    background_file = RAW / 'background-players.json'
    background = json.loads(background_file.read_text(encoding='utf-8'))['players'] if background_file.exists() else []
    safe_index, possible_index = collections.defaultdict(set), collections.defaultdict(set)
    for p in players:
        for s in p['career']:
            club = s.get('clubId') or s['clubTitle']
            for year in range(s['startYear'], s['endYear'] + 1): possible_index[(club, year)].add(p['id'])
            for year in safe_boundaries(p, s): safe_index[(club, year)].add(p['id'])
    # Only direct-source players may become clues. The projection below retains
    # every background competitor adjacent to any legal clue, without building
    # irrelevant background-to-background edges (which can number millions).
    relevant_keys = set(possible_index)
    for p in background:
        for s in p['career']:
            for year in range(s['startYear'], s['endYear'] + 1):
                key = (s['clubId'], year)
                if key in relevant_keys: possible_index[key].add(p['id'])
    possible = {p['id']: set() for p in players}
    for members in possible_index.values():
        direct_members = members & by_id.keys()
        for pid in direct_members:
            possible[pid].update(members - {pid})
            for other in members - {pid}: possible.setdefault(other, set()).add(pid)
    safe_pairs = collections.defaultdict(lambda: collections.defaultdict(set))
    for (club, year), members in safe_index.items():
        for a, b in itertools.combinations(sorted(members), 2): safe_pairs[(a, b)][club].add(year)
    edges = collections.defaultdict(list)
    missing_clubs = collections.Counter()
    for (a, b), shared in safe_pairs.items():
        targets = []
        for club_id, years in shared.items():
            club = clubs.get(club_id)
            bad_location = club and (re.search(r'stadium|arena|training|sports complex', club.get('city') or '', re.I)
                                      or (club.get('city') == club.get('country') and club.get('city') not in ['Monaco','Singapore','San Marino','Vatican City']))
            if not club or 'lat' not in club or not club.get('country') or not club.get('city') or bad_location:
                missing_clubs[club_id] += 1; continue
            targets.append({k: v for k, v in club.items() if k in ['id', 'name', 'city', 'country', 'lat', 'lng', 'sources']} | {
                'years': ', '.join(str(y) for y in sorted(years)), 'overlapBoundaries': sorted(years),
                'sources': list(dict.fromkeys(by_id[a]['sources'] + by_id[b]['sources'] + club['sources'] + club.get('citySources', [])))})
        if not targets: continue
        edges[a].append({'id': b, 'clubs': targets, 'evidenceBasis': 'documented_senior_club_overlap'})
        edges[b].append({'id': a, 'clubs': targets, 'evidenceBasis': 'documented_senior_club_overlap'})
    out_players = [{k: v for k, v in p.items() if k in ['id', 'name', 'wikipediaTitle', 'aliases', 'difficulty', 'birthplace', 'sources', 'position']}
                   for p in players]
    for p in background:
        if p['id'] in by_id or p['id'] not in possible: continue
        revision = next((s.get('sourceRevision') for s in p['career'] if s.get('sourceRevision')), None)
        out_players.append({'id': p['id'], 'name': p['name'], 'wikipediaTitle': p['wikipediaTitle'],
                            'aliases': [], 'difficulty': None,
                            'sources': ['https://en.wikipedia.org/w/index.php?oldid=' + str(revision)] if revision else []})
    tier_counts = {}
    for tier in ['easy', 'medium', 'hard']:
        candidates = [p for p in players if p['difficulty'] == tier]
        tier_counts[tier] = {'candidates': len(candidates), 'birthplace': sum('birthplace' in p for p in candidates),
                            'atLeast15Neighbors': sum(len(edges[p['id']]) >= 15 for p in candidates),
                            'birthAnd15Neighbors': sum('birthplace' in p and len(edges[p['id']]) >= 15 for p in candidates)}
    stats = {'players': len(out_players), 'directSourcePlayers': len(players), 'backgroundPlayers': len(background),
             'safeUndirectedEdges': sum(len(v) for v in edges.values())//2,
             'possibleUndirectedEdges': sum(len(v) for v in possible.values())//2,
             'tiers': tier_counts, 'missingClubLocations': missing_clubs.most_common(50)}
    graph = {'schemaVersion': 1, 'generatedAt': dt.datetime.now(dt.timezone.utc).isoformat(),
             'evidenceBasis': 'documented_senior_club_overlap',
             'ambiguityScope': 'All ingested Wikipedia careers, with published archive background; possible graph projects all competitors onto direct-source legal clues and includes uncertain transfers.',
             'players': out_players, 'edges': dict(edges), 'possibleEdges': {k: sorted(v) for k,v in possible.items()}, 'stats': stats}
    # Senior national-team overlaps (scripts/ingest-national.py) are folded in when present.
    national_module = ROOT / 'scripts' / 'ingest-national.py'
    if (RAW / 'national-teams.json').exists() or (ROOT / 'data' / 'national-teams.json.gz').exists():
        import importlib.util
        spec = importlib.util.spec_from_file_location('ingest_national', national_module)
        national = importlib.util.module_from_spec(spec); spec.loader.exec_module(national)
        national.apply_national(graph, national.load_national())
    temp = RAW / 'graph.json.tmp'; temp.write_text(json.dumps(graph, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(RAW / 'graph.json')
    (RAW / 'graph-report.json').write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(stats, ensure_ascii=False, indent=2), flush=True)

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); main()
