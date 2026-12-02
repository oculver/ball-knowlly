import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { validateCalendar } from '../dist/core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS = ['easy', 'medium', 'hard'];
const START = '2026-12-03';
const END = '2027-06-02';
// International (senior national-team) teammates were added after the calendar was
// published through 2027-06-02. Pairs scheduled before the ledger's nationalFrom
// date keep exactly their original club targets; national capitals apply from it on.
// TOUCHLINE_REPLAN_FROM (owner-approved, December 2026) regenerates unplayed dates
// from that day and moves nationalFrom earlier. Played dates are never touched.
export const NATIONAL_FROM = '2027-06-03';
const REPLAN_MIN_DAYS_AHEAD = 2;
// International-only teammates are mixed in at random, never more than this many per puzzle.
export const MAX_NATIONAL_CLUES = 2;
const nationalOnly = edge => edge.clubs.every(club=>club.kind==='national');
const DAY = 86400000;
const epoch = key => Date.parse(key + 'T00:00:00Z') / DAY;
const dateKey = day => new Date(day * DAY).toISOString().slice(0, 10);
const hash = value => { let n=2166136261; for(const c of value){n^=c.charCodeAt(0);n=Math.imul(n,16777619);} return n>>>0; };
function random(seed) { let n=hash(seed); return () => { n+=0x6D2B79F5; let t=n; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; }; }
function shuffled(values, rng) { const result=[...values]; for(let i=result.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[result[i],result[j]]=[result[j],result[i]];} return result; }
const normalize = value => String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const locationValid = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat)<=90 && Math.abs(p.lng)<=180;

export function prepareGraph(graph) {
  const nameCounts=new Map();
  for(const p of graph.players){const key=normalize(p.name);nameCounts.set(key,(nameCounts.get(key)||0)+1);}
  const players = new Map(graph.players.map(p=>{
    if(nameCounts.get(normalize(p.name))>1 && p.wikipediaTitle && p.wikipediaTitle!==p.name){
      const name=p.wikipediaTitle.replace(/ \(footballer, born (\d{4})\)$/,' ($1)');
      return [String(p.id),{...p,name,aliases:[...new Set([p.name,...(p.aliases||[])])]}];
    }
    return [String(p.id),p];
  }));
  const edges = new Map();
  const possible = new Map(Object.entries(graph.possibleEdges || {}).map(([id,ids])=>[id,new Set(ids.map(String))]));
  for(const [id,neighbors] of [...possible])for(const other of neighbors){
    if(!possible.has(other))possible.set(other,new Set());
    possible.get(other).add(id);
  }
  for(const p of graph.players) {
    const id=String(p.id), byId=new Map();
    for(const raw of graph.edges[id] || []) {
      const teammate=String(raw.id);
      const clubs=raw.clubs?.filter(c=>locationValid(c) && c.name && c.city) || [];
      if(teammate!==id && players.has(teammate) && clubs.length) byId.set(teammate,{...raw,id:teammate,clubs});
    }
    edges.set(id,[...byId.values()]);
    if(!possible.has(id))possible.set(id,new Set());
    for(const e of byId.values()) {
      possible.get(id).add(e.id);
      if(!possible.has(e.id))possible.set(e.id,new Set());
      possible.get(e.id).add(id);
    }
  }
  // National-only links may open a puzzle only once every graph player's national career was read.
  return {players,edges,possible,nationalComplete:graph.nationalCoverage?.complete===true};
}

function uniqueTriple(ids,answerId,possible) {
  const sets=ids.map(id=>possible.get(id) || new Set()).sort((a,b)=>a.size-b.size);
  if(!sets.every(s=>s.has(answerId)))return false;
  for(const other of sets[0])if(other!==answerId && sets[1].has(other) && sets[2].has(other))return false;
  return true;
}
function differentStops(clues) {
  const visit=(i,used)=> i===clues.length || clues[i].clubs.some(c=>{const id=String(c.id || c.name);return !used.has(id) && visit(i+1,new Set([...used,id]));});
  return visit(0,new Set());
}

/** Build distinct, disjoint-on-return clue sets, with a unique opening triple. */
export function buildVariants(answerId, graph, count, seed='touchline-v3', history={}) {
  const candidates=graph.edges.get(answerId) || [];
  const answer=graph.players.get(answerId);
  if(candidates.length<15)return null;
  const known = e => ['easy','medium'].includes(graph.players.get(e.id)?.difficulty);
  // Retry the complete sequence: an early greedy choice can strand a later year.
  for(let restart=0;restart<6;restart++) {
    const rng=random(`${seed}:${answerId}:${restart}`), result=[], seen=new Set(history.seen || []);
    let previous=new Set(history.previous || []), failed=false;
    for(let version=0;version<count;version++) {
      const previousNames=new Set([...previous].map(id=>normalize(graph.players.get(id)?.name || id)));
      const available=candidates.filter(c=>!previous.has(c.id) && !previousNames.has(normalize(graph.players.get(c.id)?.name || c.id)));
      let chosen=null;
      const stopCount=new Set(available.flatMap(c=>c.clubs.map(club=>club.id || club.name))).size;
      const openers=graph.nationalComplete?available:available.filter(c=>c.clubs.some(club=>club.kind!=='national'));
      for(let attempt=0;attempt<2200;attempt++) {
        const indices=new Set();while(indices.size<Math.min(3,openers.length))indices.add(Math.floor(rng()*openers.length));
        const triple=[...indices].map(index=>openers[index]);
        if(triple.length<3 || !uniqueTriple(triple.map(c=>c.id),answerId,graph.possible))continue;
        // Prefer different career stops, but preserve fair era-spanning one-club puzzles.
        if(stopCount>=3 && attempt<1400 && !differentStops(triple))continue;
        if(attempt<1800 && answer.difficulty==='hard' && triple.filter(known).length<2)continue;
        const tripleNational=triple.filter(nationalOnly).length;
        if(tripleNational>MAX_NATIONAL_CLUES)continue;
        const selectedIds=new Set(triple.map(c=>c.id));
        let room=MAX_NATIONAL_CLUES-tripleNational;
        const extra=shuffled(available.filter(c=>!selectedIds.has(c.id)),rng).sort((a,b)=>Number(known(b))-Number(known(a)))
          .filter(c=>!nationalOnly(c) || room-->0).slice(0,2);
        const full=[...triple,...extra], signature=full.map(c=>c.id).sort().join('|');
        if(full.length!==5 || new Set(full.map(c=>normalize(graph.players.get(c.id).name))).size!==5 || seen.has(signature))continue;
        chosen=full.map(c=>c.id);seen.add(signature);break;
      }
      if(!chosen){failed=true;break;}
      result.push(chosen);previous=new Set(chosen);
    }
    if(!failed)return result;
  }
  return null;
}

const withoutNational = clubs => clubs.filter(c=>c.kind!=='national');

export function hydratePuzzle(graph, date, difficulty, row, nationalFrom=NATIONAL_FROM) {
  const [answerId,...clueIds]=row, answer=graph.players.get(answerId);
  if(!answer)throw new Error(`Unknown answer ${answerId}`);
  const clues=clueIds.map(id=>{
    const player=graph.players.get(id), edge=graph.edges.get(answerId)?.find(e=>e.id===id);
    if(!player || !edge)throw new Error(`Missing verified edge ${answerId}/${id}`);
    const clubs=date<nationalFrom?withoutNational(edge.clubs):edge.clubs;
    if(!clubs.length)throw new Error(`No map target for ${answerId}/${id} on ${date}`);
    return {id,name:player.name,aliases:player.aliases || [],clubs,sources:player.sources || [],evidenceBasis:edge.evidenceBasis || 'documented_senior_club_overlap'};
  });
  return {id:`${date}-${difficulty}-${answerId}`,difficulty,answer,clues};
}

async function main() {
  // Prefer the full raw graph when present; otherwise use the tracked compressed snapshot.
  const rawGraph=path.join(ROOT,'data/raw/graph.json');
  const graphFile=process.argv[2] || await fs.access(rawGraph).then(()=>rawGraph,()=>path.join(ROOT,'data/graph.json.gz'));
  const graphBytes=await fs.readFile(graphFile);
  const raw=JSON.parse((graphFile.endsWith('.gz')?zlib.gunzipSync(graphBytes):graphBytes).toString('utf8'));
  console.log(`graph: ${path.relative(ROOT,graphFile)}`);
  const launch=JSON.parse(await fs.readFile(path.join(ROOT,'data/launch-day.json'),'utf8'));
  const graph=prepareGraph(raw), through=process.env.TOUCHLINE_THROUGH || END;
  const identities=new Map();
  for(const p of graph.players.values())for(const name of [p.name,p.wikipediaTitle,...(p.aliases || [])].filter(Boolean))identities.set(normalize(name),String(p.id));
  for(const puzzle of launch.puzzles) {
    const id=identities.get(normalize(puzzle.answer.name));
    if(!id)throw new Error(`Cannot resolve the published answer ${puzzle.answer.name} to a canonical identity.`);
    puzzle.answer={...puzzle.answer,id};
    puzzle.clues=puzzle.clues.map(c=>({...c,id:identities.get(normalize(c.name)) || c.id}));
  }
  const totalDays=epoch(through)-epoch(START)+1;
  if(totalDays<180)throw new Error('Publish at least six months of challenges.');
  const requiredVersions=Math.max(2,Math.ceil(totalDays/365));
  const launchIds=new Set(launch.puzzles.map(p=>p.answer.id));
  const pools={},decks=new Map(), rejected=[];
  for(const level of LEVELS) {
    const candidates=[...graph.players.values()].filter(p=>p.difficulty===level && locationValid(p.birthplace) && p.birthplace.name && p.birthplace.country && !launchIds.has(String(p.id)))
      .sort((a,b)=>hash(`roster:${a.id}`)-hash(`roster:${b.id}`));
    pools[level]=[];
    for(const p of candidates) {
      const variants=buildVariants(String(p.id),graph,requiredVersions);
      if(variants){pools[level].push(String(p.id));decks.set(String(p.id),variants);}
      else rejected.push({id:p.id,name:p.name,difficulty:level,neighbors:graph.edges.get(String(p.id))?.length || 0});
    }
    console.log(`${level}: ${pools[level].length} qualified / ${candidates.length} located candidates`);
  }
  await fs.writeFile(path.join(ROOT,'data/schedule-eligibility.json'),JSON.stringify({qualified:Object.fromEntries(LEVELS.map(l=>[l,pools[l].length])),rejected},null,2));
  if(LEVELS.some(level=>pools[level].length<365))throw new Error('Insufficient qualified players; expand the sourced candidate pool. No repeating fallback was generated.');

  const ledgerPath=path.join(ROOT,'data/schedule-ledger.json');
  let previousLedger=null;
  try{previousLedger=JSON.parse(await fs.readFile(ledgerPath,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
  if(previousLedger && Object.keys(previousLedger.days).some(date=>date>through))throw new Error('Cannot shorten an already published calendar.');
  const days=previousLedger?.days || {};
  let nationalFrom=previousLedger?.nationalFrom || NATIONAL_FROM;
  const replanFrom=process.env.TOUCHLINE_REPLAN_FROM;
  if(replanFrom) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(replanFrom))throw new Error('TOUCHLINE_REPLAN_FROM must be YYYY-MM-DD.');
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date());
    if(epoch(replanFrom)-epoch(today)<REPLAN_MIN_DAYS_AHEAD)throw new Error(`Refusing to replan ${replanFrom}: it must be at least ${REPLAN_MIN_DAYS_AHEAD} days after today (${today}, Chicago).`);
    const removed=Object.keys(days).filter(date=>date>=replanFrom);
    for(const date of removed)delete days[date];
    if(replanFrom<nationalFrom)nationalFrom=replanFrom;
    console.log(`replanned from ${replanFrom}: ${removed.length} unplayed dates regenerated`);
  }
  const history=new Map(launch.puzzles.map(p=>[p.answer.id,{day:epoch(launch.date),previous:p.clues.map(c=>c.id),seen:new Set([p.clues.map(c=>c.id).sort().join('|')])}]));
  for(let offset=0;offset<totalDays;offset++) {
    const key=dateKey(epoch(START)+offset);
    if(!days[key])days[key]=LEVELS.map(level=>{
      if(!previousLedger){const pool=pools[level],id=pool[offset%pool.length],cycle=Math.floor(offset/pool.length);return [id,...decks.get(id)[cycle]];}
      // Append from actual published history, never a newly resized modulo pool.
      const eligible=pools[level].filter(id=>!history.has(id) || epoch(key)-history.get(id).day>=365)
        .sort((a,b)=>(history.get(a)?.day ?? -Infinity)-(history.get(b)?.day ?? -Infinity) || hash(`${key}:${a}`)-hash(`${key}:${b}`));
      for(const id of eligible){const variant=buildVariants(id,graph,1,`append:${key}`,history.get(id));if(variant)return [id,...variant[0]];}
      throw new Error(`No fresh verified ${level} puzzle can extend the calendar on ${key}.`);
    });
    for(const [id,...clues] of days[key]) {
      const prior=history.get(id), seen=new Set(prior?.seen || []);seen.add([...clues].sort().join('|'));
      history.set(id,{day:epoch(key),previous:clues,seen});
    }
  }
  const ledger={schemaVersion:1,startDate:START,throughDate:through,nationalFrom,pools,days};
  const calendar={schemaVersion:1,days:{[launch.date]:Object.fromEntries(launch.puzzles.map(p=>[p.difficulty,p.id]))}};
  const hydrated=[...launch.puzzles];
  for(const [date,rows] of Object.entries(days).sort(([a],[b])=>a.localeCompare(b))) {
    const daily=rows.map((row,i)=>hydratePuzzle(graph,date,LEVELS[i],row,nationalFrom));
    hydrated.push(...daily);
    calendar.days[date]=Object.fromEntries(daily.map(p=>[p.difficulty,p.id]));
  }
  const stats=validateCalendar(hydrated,calendar,{minDistinctAnswersPerDifficulty:Math.min(365,totalDays)});
  const poolSizes=Object.fromEntries(LEVELS.map(l=>[l,pools[l].length]));
  // The publication ledger keeps canonical IDs; only the browser bundle uses indices.
  const referencedIds=new Set(Object.values(days).flat(2));
  // Keep the complete candidate roster in search, but omit unrelated background records.
  const players=[...graph.players.values()].filter(p=>p.difficulty || referencedIds.has(String(p.id))).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const playerIndex=new Map(players.map((p,i)=>[String(p.id),i]));
  const usedLinks=new Map(), preNational=new Set();
  for(const [date,rows] of Object.entries(days))if(date<nationalFrom)for(const [id,...clues] of rows)clues.forEach(c=>preNational.add(`${id}|${c}`));
  for(const [id,...clues] of Object.values(days).flat()){
    if(!usedLinks.has(id))usedLinks.set(id,new Set());clues.forEach(c=>usedLinks.get(id).add(c));
  }
  const clubs=[],clubIndex=new Map();
  const compactClub=club=>{
    const key=String(club.id || club.name);
    if(!clubIndex.has(key)){
      clubIndex.set(key,clubs.length);
      const {id,name,city,country,lat,lng}=club, qid=String(id || '').split(':')[0];
      clubs.push({id,name,city,country,lat,lng,sources:qid.startsWith('Q')?[`https://www.wikidata.org/wiki/${qid}`]:[]});
    }
    return [clubIndex.get(key),club.years];
  };
  const links=Object.fromEntries([...usedLinks].map(([id,clues])=>[playerIndex.get(id),graph.edges.get(id).filter(e=>clues.has(e.id)).map(e=>[playerIndex.get(e.id),(preNational.has(`${id}|${e.id}`)?withoutNational(e.clubs):e.clubs).map(compactClub)])]));
  const schedule=Object.fromEntries(Object.entries(days).map(([date,rows])=>[date,rows.map(row=>row.map(id=>playerIndex.get(id)))]));
  const slimPlayers=players.map(p=>({id:p.id,name:p.name,aliases:p.aliases || [],sources:p.sources || [],birthplace:p.birthplace}));
  const generatedAt=new Date().toISOString();
  const bundle={players:slimPlayers,clubs,links,schedule,launch,stats,poolSizes,generatedAt,firstDate:launch.date,lastDate:through};
  await fs.writeFile(path.join(ROOT,'dist/puzzle-bank.js'),'// Generated from sourced career records. Regenerate with scripts/build-schedule.mjs.\nexport default '+JSON.stringify(bundle)+';\n');
  await fs.writeFile(ledgerPath,JSON.stringify(ledger));
  await fs.writeFile(path.join(ROOT,'data/schedule-report.json'),JSON.stringify({...stats,throughDate:through,poolSizes:Object.fromEntries(LEVELS.map(l=>[l,pools[l].length])),bundleBytes:Buffer.byteLength(JSON.stringify(bundle))},null,2));
  await fs.writeFile(path.join(ROOT,'dist/schedule-status.json'),JSON.stringify({game:'Ball Knowlly',generatedAt,firstDate:launch.date,lastDate:through,puzzleCount:stats.scheduledPuzzles,scheduledMysteryPlayers:stats.distinctAnswers,poolSizes,rules:{playerCooldownDays:365,allFiveHintsChangeOnReturn:true,reusedFiveClueSets:false,exactBonusKm:10,penaltyFreeKm:40},timezone:'America/Chicago'},null,2));
  console.log(JSON.stringify({stats,through,poolSizes:Object.fromEntries(LEVELS.map(l=>[l,pools[l].length]))}));
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(error=>{console.error(error.message);process.exitCode=1;});
