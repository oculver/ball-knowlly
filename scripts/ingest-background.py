"""Download/verify published data only; compare Wikipedia career extracts.

Optional decoder: official pyarrow installed into data/raw/_vendor only.
No code from the dataset repository is installed or executed.
"""
import argparse
import collections
import datetime as dt
import hashlib
import importlib.util
import json
import sys
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw'
DEST = RAW / 'openfootballbase'
RELEASE = 'data-1.38.0'
REPOSITORY = 'https://github.com/florentfougeres/OpenFootballBase-Data'
URL = REPOSITORY + '/releases/download/' + RELEASE + '/openfootballbase-data.tar.gz'
UA = 'TouchlineDataResearch/2.0 (Wikipedia career archive validation)'

def request(url): return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=180)
def checksum(data): return hashlib.sha256(data).hexdigest()

def download():
    DEST.mkdir(parents=True, exist_ok=True)
    archive = DEST / 'openfootballbase-data.tar.gz'
    metadata = json.load(request('https://api.github.com/repos/florentfougeres/OpenFootballBase-Data/releases/tags/' + RELEASE))
    asset = next(a for a in metadata['assets'] if a['name'] == archive.name)
    if not archive.exists():
        with request(URL) as response, archive.with_suffix('.tmp').open('wb') as out:
            while chunk := response.read(1024*1024): out.write(chunk)
        archive.with_suffix('.tmp').replace(archive)
    archive_hash = checksum(archive.read_bytes())
    expected = asset.get('digest')
    if expected and expected.startswith('sha256:') and archive_hash != expected[7:]: raise ValueError('Archive checksum mismatch')
    verified = {}
    with tarfile.open(archive, 'r:gz') as tar:
        members = [m for m in tar.getmembers() if m.isfile()]
        manifest_member = next(m for m in members if m.name.endswith('manifest.json'))
        manifest = json.load(tar.extractfile(manifest_member))
        (DEST / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
        for name in ['career', 'entity_wiki', 'player_profile', 'club']:
            entry = manifest['tables'].get(name)
            if not entry: continue
            relative = entry['path']
            member = next(m for m in members if m.name == relative or m.name.endswith('/' + relative))
            data = tar.extractfile(member).read()
            digest = checksum(data)
            if digest != entry['sha256']: raise ValueError('Table checksum mismatch: ' + name)
            target = (DEST / relative).resolve()
            if not target.is_relative_to(DEST.resolve()): raise ValueError('Unsafe archive path')
            target.parent.mkdir(parents=True, exist_ok=True); target.write_bytes(data)
            verified[name] = {'path': relative, 'rows': entry['rows'], 'sha256': digest}
    provenance = {'repository': REPOSITORY, 'release': RELEASE, 'url': URL,
                  'archiveSha256': archive_hash, 'githubAssetDigest': expected,
                  'license': 'CC BY-SA 4.0 (Wikipedia-derived data); Wikidata claims CC0',
                  'scope': 'Possible-overlap ambiguity background only; not direct eligible clue evidence.',
                  'tables': verified}
    (DEST / 'provenance.json').write_text(json.dumps(provenance, indent=2), encoding='utf-8')
    print(json.dumps(provenance, indent=2), flush=True)

def convert():
    sys.path.insert(0, str(RAW / '_vendor'))
    import pyarrow.parquet as pq
    manifest = json.loads((DEST / 'manifest.json').read_text(encoding='utf-8'))
    table = pq.read_table(DEST / manifest['tables']['career']['path'])
    rows = table.to_pylist()
    players = {}
    skipped = collections.Counter()
    for row in rows:
        qid = row.get('player_qid')
        club = row.get('club_qid')
        if not qid or not club: skipped['missingStableId'] += 1; continue
        if not row.get('source_title') or not row.get('source_revid'): skipped['missingProvenance'] += 1; continue
        if row.get('start_year') is None: skipped['missingStart'] += 1; continue
        end = row.get('end_year')
        raw = row.get('years_raw') or ''
        if end is None:
            # Unknown end is not assumed current unless the source explicitly
            # shows a trailing dash / present marker.
            if not raw.strip().endswith(('–', '-', '—')) and 'present' not in raw.lower():
                skipped['uncertainEnd'] += 1; continue
            end = dt.date.today().year
        if end < row['start_year'] or end > dt.date.today().year+1: skipped['invalidYears'] += 1; continue
        player = players.setdefault(qid, {'id': qid, 'name': row['player'], 'wikipediaTitle': row['source_title'], 'career': []})
        player['career'].append({'seq': row['seq'], 'startYear': row['start_year'], 'endYear': end,
                                 'yearsRaw': raw, 'clubId': club, 'clubTitle': row.get('club_link'),
                                 'loan': row.get('loan'), 'apps': row.get('apps'), 'sourceRevision': row['source_revid']})
    direct = json.loads((RAW / 'players.json').read_text(encoding='utf-8'))['players']
    compared = exact = 0
    discrepancies = []
    for p in direct:
        if p['id'] not in players: continue
        compared += 1
        def signature(spells):
            return {(s.get('clubId'), s['startYear'], s['endYear'], bool(s.get('loan'))) for s in spells if s.get('clubId')}
        ours = signature(p['career']); other = signature(players[p['id']]['career'])
        if ours == other: exact += 1
        else: discrepancies.append({'id': p['id'], 'name': p['name'], 'directOnly': sorted(ours-other), 'archiveOnly': sorted(other-ours)})
    report = {'rows': len(rows), 'players': len(players), 'skipped': dict(skipped),
              'directPlayersCompared': compared, 'exactCareerMatches': exact,
              'discrepancies': discrepancies,
              'rule': 'Direct career records remain authoritative for eligible edges; possible graph unions both sources conservatively.'}
    (RAW / 'background-players.json').write_text(json.dumps({'players': list(players.values())}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (DEST / 'comparison.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k:v for k,v in report.items() if k != 'discrepancies'}, indent=2), flush=True)

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description=__doc__); parser.add_argument('mode', choices=['download', 'convert'])
    args = parser.parse_args(); (download if args.mode == 'download' else convert)()
