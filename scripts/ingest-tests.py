"""Meaningful parser/overlap regressions; no network access required."""
import importlib.util
import json
import math
from pathlib import Path

def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

ingest = load('ingest', 'ingest-wikipedia.py')
graph = load('graph', 'build-graph.py')

assert ingest.parse_years('1999–00')['endYear'] == 2000
assert ingest.parse_years('2016–2017')['endYear'] == 2017
assert ingest.parse_years('2019')['ongoing'] is False
assert ingest.parse_years('2024–')['ongoing'] is True
assert ingest.display_name('<small>{{nobold|[[Sir]]}}</small><br>David Beckham<br><small>{{nobold|{{postnom|country=GBR|OBE}}}}</small>', 'David Beckham') == 'David Beckham'
assert ingest.display_name('Ryan GiggsOBE', 'Ryan Giggs') == 'Ryan Giggs'
assert ingest.display_name('Gianfranco Zola<br><small>[[Order of Merit of the Italian Republic|OMRI]], [[Order of British Empire|OBE]]</small>', 'Gianfranco Zola') == 'Gianfranco Zola'
assert ingest.display_name('Cristiano Ronaldo<br/>{{nobold|{{post-nominals|post-noms=[[Order of Prince Henry|GOIH]] [[Order of Merit (Portugal)|ComM]]}}}}', 'Cristiano Ronaldo') == 'Cristiano Ronaldo'
assert ingest.display_name('Harry KaneMBE, OBE', 'Harry Kane') == 'Harry Kane'
assert ingest.display_name('Dame N\'Doye', 'Dame N\'Doye') == 'Dame N\'Doye'
assert ingest.display_name('Salvatore Sirigu', 'Salvatore Sirigu') == 'Salvatore Sirigu'
assert ingest.display_name('Stern John<br>[[Chaconia Medal|CM]]', 'Stern John') == 'Stern John'
assert ingest.display_name('Hidetoshi NakataOSSI', 'Hidetoshi Nakata') == 'Hidetoshi Nakata'
assert ingest.display_name('Yossi Benayoun<br>יוסי שי בניון', 'Yossi Benayoun') == 'Yossi Benayoun'

source = '''{{Infobox football biography
|name = Example<ref name=shared/>
|birth_place = [[Copenhagen]], Denmark<ref>{{cite web|url=https://example.org}}</ref>
|years1=2005–2014
|clubs1=[[Arsenal F.C.|Arsenal]]
|caps1=108
|years2=2011–2012
|clubs2=→ [[Sunderland A.F.C.|Sunderland]] (loan)
|caps2=28
|years3=2012–2013
|clubs3=→ [[Juventus FC|Juventus]] (loan)
|caps3=9
|national_years1=2006–2018
|national_team1=[[Denmark national football team|Denmark]]
|manager_years1=2020–2025
|manager_clubs1=[[Example F.C.]]
|embed={{Infobox football biography|embed=yes|medal_templates=medals}}
}}'''
page = {'pageid': 123, 'title': 'Example', 'pageprops': {'wikibase_item':'Q123'},
        'revisions':[{'revid':456,'slots':{'main':{'content':source}}}]}
player = ingest.parse_player(page)
assert player['birthPlaceTitle'] == 'Copenhagen'
assert len(player['career']) == 3, 'Youth/national/manager fields must not become senior spells'
assert player['career'][1]['loan'] is True
for s in player['career']: s['clubId'] = s['clubTitle']
assert graph.safe_boundaries(player, player['career'][0]) == {2006,2007,2008,2009,2010,2014}
assert graph.safe_boundaries(player, player['career'][1]) == {2012}
single_year = dict(player['career'][1], startYear=2013, endYear=2013)
assert graph.safe_boundaries(player, single_year) == set(), 'Same-year stints are uncertain without exact dates'
no_apps = dict(player['career'][1], apps=0)
assert graph.safe_boundaries(player, no_apps) == set()
for title in ['Real Madrid Castilla B','Real Madrid Castilla','FC Barcelona Atlètic',
              'Jong Ajax','Jong PSV','Jong AZ','Jong Utrecht','Bilbao Athletic','Sevilla Atlético','Molde FK 2']:
    reserve = dict(player['career'][1], clubTitle=title)
    assert graph.safe_boundaries(player, reserve) == set(), title
assert graph.safe_boundaries(player, dict(player['career'][1], clubTitle='Willem II Tilburg')) == {2012}
assert graph.safe_boundaries(player, dict(player['career'][1], clubTitle='FC Twente', clubName='Twente B')) == set()
assert graph.safe_boundaries(player, dict(player['career'][1], clubTitle='List of football clubs in Cameroon')) == set()
print('Parser and temporal-overlap regressions passed.')

graph_path = Path(__file__).resolve().parents[1] / 'data/raw/graph.json'
if graph_path.exists():
    data = json.loads(graph_path.read_text(encoding='utf-8'))
    people = {p['id']: p for p in data['players']}
    assert len(people) == len(data['players']), 'Stable player IDs must be unique'
    possible = {k:set(v) for k,v in data['possibleEdges'].items()}
    safe = {k:{e['id']:e for e in edges} for k,edges in data['edges'].items()}
    for p in people.values():
        if not p.get('difficulty'): continue
        location = p.get('birthplace', {})
        assert location.get('name') and location.get('country'), p['name']
        assert math.isfinite(location['lat']) and math.isfinite(location['lng']), p['name']
        assert -90 <= location['lat'] <= 90 and -180 <= location['lng'] <= 180
    for answer, edges in safe.items():
        for clue, edge in edges.items():
            assert answer != clue
            assert answer in safe.get(clue, {}), 'Safe graph must be symmetric'
            assert clue in possible[answer] and answer in possible[clue], 'Every valid edge must be possible'
            assert edge['clubs']
            for club in edge['clubs']:
                assert club['city'] and club['country'] and len(club['sources']) >= 3
                assert math.isfinite(club['lat']) and math.isfinite(club['lng'])
                assert club['overlapBoundaries'], 'Evidence must include the supported year boundaries'
    def find(name):
        return next((p['id'] for p in people.values() if p['name'] == name and p.get('difficulty')), None)
    for a,b,required,forbidden in [
        ('Joe Allen','Wilfried Bony','Stoke','Swansea'),
        ('Dani Alves','Sergio Ramos','Sevilla','Paris Saint-Germain'),
        ('Niko Kranjčar','Luka Modrić','Tottenham','Dinamo Zagreb')]:
        aid,bid = find(a),find(b)
        if aid and bid:
            targets = safe.get(aid, {}).get(bid, {}).get('clubs', [])
            assert any(required in c['name'] for c in targets), (a,b,required)
            assert not any(forbidden in c['name'] for c in targets), (a,b,forbidden)
    print('Graph identities, geography, symmetry, evidence and known loan-overlap checks passed.')
