"""Cached, serial Wikipedia career ingestion. Standard-library Python only.

Sources are revision-pinned; this extracts facts, not same-fixture evidence.
Run --help for modes. Never executes downloaded code.
"""
import argparse
import datetime as dt
import gzip
import hashlib
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw'
API = 'https://en.wikipedia.org/w/api.php'
WDAPI = 'https://www.wikidata.org/w/api.php'
UA = 'TouchlineDataResearch/2.0 (Wikipedia-backed football game; cached public facts)'
NOW = dt.datetime.now(dt.timezone.utc).isoformat()
LAST_REQUEST = 0

def dump(path, value):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    tmp.replace(path)

def cached_query(params, endpoint=API, refresh=False):
    global LAST_REQUEST
    # Historical football facts tolerate a 30-second Wikidata replica delay;
    # Wikipedia revisions retain the conventional five-second limit.
    params = {'format': 'json', 'formatversion': 2, 'maxlag': 30 if endpoint == WDAPI else 5, **params}
    url = endpoint + '?' + urllib.parse.urlencode(params)
    key = hashlib.sha256(url.encode()).hexdigest()
    path = RAW / 'api-cache' / (key + '.json.gz')
    if path.exists() and not refresh:
        with gzip.open(path, 'rt', encoding='utf-8') as f: return json.load(f)
    for attempt in range(8):
        try:
            time.sleep(max(0, 1.5 - (time.monotonic() - LAST_REQUEST)))
            LAST_REQUEST = time.monotonic()
            request = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(request, timeout=90) as response:
                body = response.read()
                if response.headers.get('Content-Encoding') == 'gzip': body = gzip.decompress(body)
            data = json.loads(body)
            if 'error' in data: raise RuntimeError(json.dumps(data['error']))
            path.parent.mkdir(parents=True, exist_ok=True)
            with gzip.open(path, 'wt', encoding='utf-8') as f: json.dump(data, f, ensure_ascii=False)
            return data
        except Exception as error:
            if attempt == 7: raise
            print('Retry', type(error).__name__, str(error)[:100], flush=True)
            retry_after = error.headers.get('Retry-After', '') if isinstance(error, urllib.error.HTTPError) else ''
            delay = min(55, max(5 * (attempt+1), int(retry_after) if retry_after.isdigit() else 0))
            time.sleep(delay)

def wiki_url(title):
    return 'https://en.wikipedia.org/wiki/' + urllib.parse.quote(title.replace(' ', '_'))

def strip_refs(text):
    text = re.sub(r'<!--.*?-->', '', text or '', flags=re.S)
    text = re.sub(r'<ref\b[^>]*?/\s*>', '', text, flags=re.S | re.I)
    return re.sub(r'<ref\b[^>]*>.*?</ref\s*>', '', text, flags=re.S | re.I)

def split_top(text, delimiter='|'):
    out, start, braces, links, i = [], 0, 0, 0, 0
    while i < len(text):
        pair = text[i:i+2]
        if pair == '{{': braces += 1; i += 2; continue
        if pair == '}}': braces = max(0, braces-1); i += 2; continue
        if pair == '[[': links += 1; i += 2; continue
        if pair == ']]': links = max(0, links-1); i += 2; continue
        if text[i] == delimiter and braces == 0 and links == 0:
            out.append(text[start:i]); start = i+1
        i += 1
    return out + [text[start:]]

def templates(text):
    stack = []
    for match in re.finditer(r'\{\{|\}\}', text):
        if match[0] == '{{': stack.append(match.start())
        elif stack:
            start = stack.pop()
            yield text[start+2:match.start()]

def fields(text, names=('infobox football biography',)):
    candidates = []
    for template in templates(strip_refs(text)):
        parts = split_top(template)
        if parts[0].strip().lower().replace('_', ' ') not in names: continue
        candidates.append({p.split('=', 1)[0].strip().lower(): p.split('=', 1)[1].strip()
                           for p in parts[1:] if '=' in p})
    return max(candidates, key=lambda c: sum(bool(re.fullmatch(r'years\d+', k)) for k in c), default={})

def plain(text):
    text = strip_refs(text)
    text = re.sub(r'\[\[([^\]|]+)\|([^\]]+)\]\]', r'\2', text)
    text = re.sub(r'\[\[([^\]]+)\]\]', r'\1', text)
    for _ in range(5):
        text = re.sub(r'\{\{([^{}]*)\}\}', lambda m: split_top(m[1])[-1] if '|' in m[1] else '', text)
    text = re.sub(r'<[^>]+>|\[https?://[^ ]+\s*([^]]*)\]', r'\1', text)
    return re.sub(r'\s+', ' ', html.unescape(text).replace("'''", '').replace("''", '')).strip()

def links(text):
    return [(m[1].split('#')[0].strip(), plain(m[2] or m[1]))
            for m in re.finditer(r'\[\[([^\]|]+)(?:\|([^\]]+))?\]\]', strip_refs(text))]

def display_name(raw, title=''):
    """Remove honorific presentation without altering real names such as Dame N'Doye."""
    text = strip_refs(raw)
    for template in list(templates(text)):
        template_name = split_top(template)[0].strip().lower().replace('-', '').replace('_', '')
        if template_name in {'postnom', 'postnoms', 'postnominal', 'postnominals'}:
            text = text.replace('{{' + template + '}}', '')
    honors = {'MBE','OBE','CBE','KBE','DBE','GBE','OMRI','GOIH','GCIH','OIH','ComM','GCM','CMS','CM','OSSI','AO','OAM','MON','OON','OIS'}
    text = re.sub(r'\[\[([^\]|]+)(?:\|([^\]]+))?\]\]',
                  lambda m: '' if plain(m[2] or m[1]) in honors else m[0], text)
    text = re.sub(r'<br\s*/?>', ' ', text, flags=re.I)
    name = plain(text).strip(' ,;')
    # Raw plain text occasionally joins a post-nominal directly to the name.
    name = re.sub(r'(?:[\s,;]*(?:' + '|'.join(sorted(honors, key=len, reverse=True)) + r'))+$', '', name).strip(' ,;')
    canonical = re.sub(r' \([^)]*\)$', '', title).strip()
    if canonical and name.startswith(canonical + ' ') and any(ord(c) > 0x2ff and c.isalpha() for c in name[len(canonical):]):
        name = canonical  # Native-script second line belongs in aliases.
    for prefix in ['Sir', 'Dame', 'Dr.', 'Prof.']:
        if name.startswith(prefix) and not canonical.startswith(prefix):
            remainder = name[len(prefix):].lstrip()
            if remainder == canonical or name.startswith(prefix + ' '): name = remainder
    return name or canonical

def parse_years(raw):
    value = plain(raw).replace('−', '–').replace('-', '–')
    nums = re.findall(r'\b(?:18|19|20)\d{2}\b', value)
    if not nums: return None
    start = int(nums[0]); end = int(nums[1]) if len(nums)>1 else start
    short_end = re.fullmatch(r'\s*((?:18|19|20)\d{2})\s*–\s*(\d{2})\s*', value)
    if short_end:
        end = (start//100)*100 + int(short_end[2])
        if end < start: end += 100
    ongoing = bool(re.fullmatch(r'\s*(?:18|19|20)\d{2}\s*–\s*(?:present)?\s*', value, re.I))
    if ongoing: end = dt.date.today().year
    if end < start or start < 1850 or end > dt.date.today().year + 1: return None
    return {'startYear': start, 'endYear': end, 'ongoing': ongoing}

def parse_player(page):
    revisions = page.get('revisions', [])
    if not revisions or 'missing' in page: return None
    revision = revisions[0]
    content = revision.get('slots', {}).get('main', {}).get('content', '')
    info = fields(content)
    if not info: return None
    career = []
    for number in sorted(int(k[5:]) for k in info if re.fullmatch(r'years\d+', k)):
        raw = info.get('clubs' + str(number), '')
        club_links = links(raw)
        years = parse_years(info['years' + str(number)])
        if not years or not club_links: continue
        club_title, club_name = club_links[0]
        apps_raw = plain(info.get('caps' + str(number), ''))
        apps_match = re.fullmatch(r'\d+', apps_raw.replace(',', ''))
        career.append({'seq': number, 'yearsRaw': plain(info['years' + str(number)]), **years,
                       'clubTitle': club_title, 'clubName': club_name,
                       'loan': bool(re.search(r'loan|→|&rarr;', raw, re.I)),
                       'apps': int(apps_match[0]) if apps_match else None,
                       'appsRaw': apps_raw})
    birth_links = links(info.get('birth_place', ''))
    aliases = [display_name(info.get('full_name', ''), page['title']), re.sub(r' \([^)]*\)$', '', page['title'])]
    name = display_name(info.get('name', ''), page['title']) or aliases[-1]
    return {'id': page.get('pageprops', {}).get('wikibase_item') or 'enwiki:' + str(page['pageid']),
            'pageid': page['pageid'], 'name': name, 'wikipediaTitle': page['title'],
            'aliases': sorted(set(a for a in aliases if a and a != name and '{{' not in a)),
            'revision': revision['revid'], 'fetchedAt': NOW,
            'sources': [wiki_url(page['title']), 'https://en.wikipedia.org/w/index.php?oldid=' + str(revision['revid'])],
            'birthRaw': plain(info.get('birth_place', '')),
            'birthPlaceTitle': birth_links[0][0] if birth_links else None,
            'position': plain(info.get('position', '')), 'career': career}

def batches(items, size=50):
    items = list(items)
    for i in range(0, len(items), size): yield items[i:i+size]

def fetch_pages(titles, cache_name, with_content=True):
    path = RAW / cache_name
    prior = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {'pages': {}, 'resolved': {}}
    missing = [t for t in dict.fromkeys(t.replace('_', ' ') for t in titles) if t not in prior['resolved']]
    for index, batch in enumerate(batches(missing)):
        params = {'action': 'query', 'prop': 'pageprops|coordinates' + ('|revisions' if with_content else ''),
                  'titles': '|'.join(batch), 'redirects': 1, 'coprimary': 'primary', 'colimit': 'max'}
        if with_content: params.update(rvprop='content|ids', rvslots='main', rvsection=0)
        data = cached_query(params).get('query', {})
        mapping = {v['from']: v['to'] for key in ['normalized', 'redirects'] for v in data.get(key, [])}
        for p in data.get('pages', []): prior['pages'][p['title']] = p
        for title in batch:
            canonical = title
            for _ in range(8):
                if canonical not in mapping: break
                canonical = mapping[canonical]
            prior['resolved'][title] = canonical
        if index % 5 == 0 or (index+1)*50 >= len(missing):
            dump(path, prior)
            print(cache_name, min((index+1)*50, len(missing)), '/', len(missing), flush=True)
    return prior

def categories(names):
    records = {}
    for name in names:
        params = {'action': 'query', 'list': 'categorymembers', 'cmtitle': 'Category:' + name,
                  'cmlimit': 500, 'cmtype': 'page', 'cmnamespace': 0}
        while True:
            data = cached_query(params)
            for row in data.get('query', {}).get('categorymembers', []): records[row['title']] = row
            if 'continue' not in data: break
            params.update(data['continue'])
        print('Category', name, 'combined titles', len(records), flush=True)
        dump(RAW / 'discovery.json', {'categories': names, 'fetchedAt': NOW, 'pages': list(records.values())})
    dump(RAW / 'discovery.json', {'categories': names, 'fetchedAt': NOW, 'pages': list(records.values())})
    return sorted(records)

def entities(ids):
    path = RAW / 'wikidata.json'
    output = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    missing = sorted({i for i in ids if i and i.startswith('Q')} - set(output))
    for index, batch in enumerate(batches(missing)):
        data = cached_query({'action': 'wbgetentities', 'ids': '|'.join(batch),
                             'props': 'labels|claims|sitelinks', 'languages': 'en', 'sitefilter': 'enwiki'}, WDAPI)
        output.update(data.get('entities', {}))
        if index % 5 == 0 or (index+1)*50 >= len(missing):
            dump(path, output); print('Wikidata', min((index+1)*50, len(missing)), '/', len(missing), flush=True)
    return output

def values(entity, prop):
    claims = entity.get('claims', {}).get(prop, [])
    claims = [c for c in claims if c.get('rank') != 'deprecated' and c.get('mainsnak', {}).get('snaktype') == 'value']
    preferred = [c for c in claims if c.get('rank') == 'preferred']
    return [c['mainsnak']['datavalue']['value'] for c in (preferred or claims)]

def qids(entity, prop):
    return [v['id'] for v in values(entity, prop) if isinstance(v, dict) and 'id' in v]

def label(entity): return entity.get('labels', {}).get('en', {}).get('value')

def ingest(args):
    roster_path = ROOT / 'data' / 'player-tiers.json'
    roster = json.loads(roster_path.read_text(encoding='utf-8')) if roster_path.exists() else {'tiers': {}}
    tiers = {p['wikipediaTitle'].replace('_', ' '): tier for tier, rows in roster.get('tiers', {}).items() for p in rows}
    titles = list(tiers)
    if args.titles: titles.extend(args.titles.split('|'))
    if args.discover:
        titles.extend(categories(['Premier League players', 'La Liga players', 'Bundesliga players',
                                  'Serie A players', 'Ligue 1 players']))
    elif args.use_discovery and (RAW / 'discovery.json').exists():
        titles.extend(p['title'] for p in json.loads((RAW / 'discovery.json').read_text(encoding='utf-8'))['pages'])
    if args.limit: titles = titles[:args.limit]
    pages = fetch_pages(titles, 'player-pages.json')
    canonical_tiers = {pages['resolved'].get(title, title): tier for title, tier in tiers.items()}
    previous_path = RAW / 'players.json'
    previous = {p['id']: p for p in json.loads(previous_path.read_text(encoding='utf-8'))['players']} if previous_path.exists() else {}
    club_cache = json.loads((RAW / 'club-pages.json').read_text(encoding='utf-8')) if (RAW / 'club-pages.json').exists() else {'resolved': {}, 'pages': {}}
    players = []
    rejected = []
    for title, page in pages['pages'].items():
        p = parse_player(page)
        if not p or not p['career']: rejected.append(title); continue
        p['difficulty'] = canonical_tiers.get(title)
        if previous.get(p['id'], {}).get('birthplace'): p['birthplace'] = previous[p['id']]['birthplace']
        for spell in p['career']:
            canonical = club_cache['resolved'].get(spell['clubTitle'])
            club_page = club_cache['pages'].get(canonical, {})
            if club_page:
                spell['clubId'] = club_page.get('pageprops', {}).get('wikibase_item') or 'enwiki:' + str(club_page.get('pageid', canonical))
                spell['canonicalClubTitle'] = canonical
        players.append(p)
    dump(RAW / 'players.json', {'schemaVersion': 1, 'fetchedAt': NOW, 'license': 'CC BY-SA 4.0',
                               'players': players, 'rejected': rejected})
    good_titles = {p['wikipediaTitle'] for p in players}
    dump(RAW / 'roster-resolution.json', [{'requested': t, 'canonical': pages['resolved'].get(t, t),
        'status': 'ok' if pages['resolved'].get(t,t) in good_titles else 'needs_correction'} for t in tiers])
    print('Parsed', len(players), 'players;', len(rejected), 'rejected;',
          {tier: sum(p['difficulty'] == tier for p in players) for tier in ['easy', 'medium', 'hard']}, flush=True)

def enrich(args):
    data = json.loads((RAW / 'players.json').read_text(encoding='utf-8'))
    players = data['players']
    club_titles = sorted({s['clubTitle'] for p in players for s in p['career']})
    club_pages = fetch_pages(club_titles, 'club-pages.json')
    birth_titles = sorted({p['birthPlaceTitle'] for p in players if p['difficulty'] and p['birthPlaceTitle']})
    birth_pages = fetch_pages(birth_titles, 'birth-pages.json', with_content=False)
    player_qids = []  # P19 fallback is fetched only when the infobox place fails.
    needed_titles = {club_pages['resolved'].get(s['clubTitle'], s['clubTitle']) for p in players if p['difficulty'] for s in p['career']}
    # Prefer the club article's explicit "based in" place over an office or
    # stadium coordinate attached to the club entity itself.
    city_candidates = {}
    for title, page in club_pages['pages'].items():
        if title not in needed_titles: continue
        content = page.get('revisions', [{}])[0].get('slots', {}).get('main', {}).get('content', '')
        match = re.search(r'\b(?:based|located) in\s+(.{0,240})', strip_refs(content), re.I)
        if match:
            # A phrase can start "the [[commune]] of [[Guingamp]]" or
            # "the [[stadium]] in [[Kyzylorda]]". Select a located place,
            # not the first arbitrary wikilink, and stop at the sentence end.
            text = match[1]; depth = 0; stop = len(text)
            for index in range(len(text)-1):
                if text[index:index+2] == '[[': depth += 1
                elif text[index:index+2] == ']]': depth = max(0, depth-1)
                elif text[index:index+2] == '. ' and not depth: stop = index; break
            city_candidates[title] = [t for t,n in links(text[:stop]) if not re.search(r'stadium|arena|training|sports complex', t, re.I)]
    city_pages = fetch_pages([t for options in city_candidates.values() for t in options], 'city-pages.json', with_content=False)
    city_titles = {}
    for title, options in city_candidates.items():
        for option in options:
            cp = city_pages['pages'].get(city_pages['resolved'].get(option), {})
            if cp.get('coordinates'):
                city_titles[title] = option; break
    club_qids = [p.get('pageprops', {}).get('wikibase_item') for title,p in club_pages['pages'].items() if title in needed_titles and title not in city_titles]
    birth_qids = [p.get('pageprops', {}).get('wikibase_item') for p in birth_pages['pages'].values()]
    city_qids = [p.get('pageprops', {}).get('wikibase_item') for p in city_pages['pages'].values()]
    wd = entities(player_qids + club_qids + birth_qids + city_qids)
    for p in players:
        if not p['difficulty']: continue
        bp = birth_pages['pages'].get(birth_pages['resolved'].get(p['birthPlaceTitle']), {})
        bq = bp.get('pageprops', {}).get('wikibase_item')
        if not bp.get('coordinates') and not values(wd.get(bq, {}), 'P625'): player_qids.append(p['id'])
    wd = entities(player_qids)
    places = set(birth_qids)
    for qid in player_qids: places.update(qids(wd.get(qid, {}), 'P19'))
    club_city = {}
    city_page_by_club = {}
    for title, page in club_pages['pages'].items():
        entity = wd.get(page.get('pageprops', {}).get('wikibase_item'), {})
        city_page = city_pages['pages'].get(city_pages['resolved'].get(city_titles.get(title)), {})
        explicit_city = city_page.get('pageprops', {}).get('wikibase_item')
        options = [explicit_city] if explicit_city else qids(entity, 'P159') or qids(entity, 'P131')
        if city_page: city_page_by_club[title] = city_page
        if options: club_city[title] = options[0]; places.add(options[0])
    wd = entities(places)
    # Country may be carried by the administrative parent rather than a suburb.
    ancestors = set()
    for place in places:
        if not qids(wd.get(place, {}), 'P17'): ancestors.update(qids(wd.get(place, {}), 'P131'))
    wd = entities(ancestors)
    ancestors2 = {q for a in ancestors for q in qids(wd.get(a, {}), 'P131') if not qids(wd.get(a, {}), 'P17')}
    wd = entities(ancestors2)
    countries = {q for place in places | ancestors | ancestors2 for q in qids(wd.get(place, {}), 'P17')}
    wd = entities(countries)
    def location(qid, fallback_page=None):
        entity = wd.get(qid, {})
        coords = [v for v in values(entity, 'P625') if v.get('globe', '').endswith('/Q2')]
        name = label(entity)
        source = ['https://www.wikidata.org/wiki/' + qid] if qid else []
        country_ids = qids(entity, 'P17')
        if not country_ids:
            for ancestor in qids(entity, 'P131'):
                country_ids = qids(wd.get(ancestor, {}), 'P17')
                if not country_ids:
                    for parent in qids(wd.get(ancestor, {}), 'P131'):
                        country_ids = qids(wd.get(parent, {}), 'P17')
                        if country_ids: break
                if country_ids:
                    source.append('https://www.wikidata.org/wiki/' + ancestor); break
        country = label(wd.get(country_ids[0], {})) if country_ids else None
        if coords:
            c = coords[0]; lat, lng = c['latitude'], c['longitude']
        elif fallback_page and fallback_page.get('coordinates'):
            c = fallback_page['coordinates'][0]; lat, lng = c['lat'], c['lon']
        else: return None
        if fallback_page: name = name or fallback_page['title']; source.append(wiki_url(fallback_page['title']))
        return {'id': qid, 'name': name, 'country': country, 'lat': lat, 'lng': lng, 'sources': source}
    for p in players:
        if not p['difficulty']: continue
        birth_title = birth_pages['resolved'].get(p['birthPlaceTitle'])
        birth_page = birth_pages['pages'].get(birth_title, {})
        qid = birth_page.get('pageprops', {}).get('wikibase_item')
        birth = location(qid, birth_page)
        if not birth:
            opts = qids(wd.get(p['id'], {}), 'P19')
            if opts: birth = location(opts[0])
        if birth:
            birth['sources'] = list(dict.fromkeys(p['sources'] + birth['sources']))
            p['birthplace'] = birth
    clubs = {}
    for title, page in club_pages['pages'].items():
        qid = page.get('pageprops', {}).get('wikibase_item')
        city = location(club_city.get(title), city_page_by_club.get(title))
        if city and (re.search(r'stadium|arena|training|sports complex', city.get('name') or '', re.I)
                     or (city['name'] == city['country'] and city['name'] not in ['Monaco', 'Singapore', 'San Marino', 'Vatican City'])
                     or title.startswith(('List of ', 'Football in '))):
            city = None
        club = {'id': qid or 'enwiki:' + str(page.get('pageid', title)), 'name': re.sub(r' F\.C\.$', '', title),
                'wikipediaTitle': title, 'sources': [wiki_url(title)]}
        if city: club.update(city=city['name'], country=city['country'], lat=city['lat'], lng=city['lng'], citySources=city['sources'])
        clubs[title] = club
    for p in players:
        for spell in p['career']:
            title = club_pages['resolved'].get(spell['clubTitle'], spell['clubTitle'])
            spell['clubId'] = clubs.get(title, {}).get('id')
            spell['canonicalClubTitle'] = title
    dump(RAW / 'players.json', data)
    dump(RAW / 'clubs.json', {'clubs': list(clubs.values())})
    print('Enriched births', sum('birthplace' in p for p in players), 'of', sum(bool(p['difficulty']) for p in players),
          '; clubs', sum('lat' in c for c in clubs.values()), 'of', len(clubs), flush=True)

def clean_names(args):
    """Reprocess cached name fields only; preserve IDs, careers and geography."""
    data = json.loads((RAW / 'players.json').read_text(encoding='utf-8'))
    pages = json.loads((RAW / 'player-pages.json').read_text(encoding='utf-8'))['pages']
    audit_path = RAW / 'name-cleanup-audit.json'
    previous_changes = {c['id']: c for c in json.loads(audit_path.read_text(encoding='utf-8'))['changes']} if audit_path.exists() else {}
    changes = []
    for player in data['players']:
        page = pages.get(player['wikipediaTitle'], {})
        content = page.get('revisions', [{}])[0].get('slots', {}).get('main', {}).get('content', '')
        raw = fields(content).get('name') or player['name']
        name = display_name(raw, player['wikipediaTitle'])
        aliases = sorted({display_name(a, player['wikipediaTitle']) for a in player['aliases']} - {name, ''})
        rendered = plain(re.sub(r'<br\s*/?>', ' ', raw, flags=re.I))
        if rendered.startswith(name + ' '):
            native = rendered[len(name):].strip()
            if any(ord(c) > 0x2ff and c.isalpha() for c in native): aliases = sorted(set(aliases + [native]))
        if name != player['name']:
            previous_changes[player['id']] = {'id': player['id'], 'before': previous_changes.get(player['id'], {}).get('before', player['name']), 'after': name}
        player['name'], player['aliases'] = name, aliases
    dump(RAW / 'players.json', data)
    changes = list(previous_changes.values())
    dump(RAW / 'name-cleanup-audit.json', {'changes': changes, 'count': len(changes)})
    print(json.dumps({'changedNames': len(changes), 'changes': changes}, ensure_ascii=False, indent=2), flush=True)

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['players', 'enrich', 'clean-names'])
    parser.add_argument('--titles', default='')
    parser.add_argument('--discover', action='store_true')
    parser.add_argument('--use-discovery', action='store_true')
    parser.add_argument('--limit', type=int)
    args = parser.parse_args()
    {'players': ingest, 'enrich': enrich, 'clean-names': clean_names}[args.mode](args)
