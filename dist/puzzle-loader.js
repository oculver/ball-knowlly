import {normalizeName} from './core.js';
/** Hydrate only today's three puzzles from the compact published calendar. */
export function createPuzzleCatalog(bank) {
  const levels=['easy','medium','hard'];
  const launch=bank.launch;
  const calendar={schemaVersion:1,days:{[launch.date]:Object.fromEntries(launch.puzzles.map(p=>[p.difficulty,p.id]))}};
  for(const [date,rows] of Object.entries(bank.schedule)) {
    calendar.days[date]=Object.fromEntries(rows.map((row,i)=>[levels[i],`${date}-${levels[i]}-${bank.players[row[0]].id}`]));
  }
  const byId=new Map();
  const canonicalNames=new Map();
  for(const p of bank.players)for(const name of [p.name,...(p.aliases || [])]){
    const key=normalizeName(name);if(!canonicalNames.has(key))canonicalNames.set(key,new Set());canonicalNames.get(key).add(String(p.id));
  }
  for(const player of bank.players)byId.set(String(player.id),{id:player.id,name:player.name,aliases:player.aliases || []});
  for(const player of [...launch.playerOptions,...launch.puzzles.flatMap(p=>[p.answer,...p.clues])]) {
    const matches=canonicalNames.get(normalizeName(player.name));
    const canonicalId=matches?.size===1?[...matches][0]:String(player.id);
    const existing=byId.get(canonicalId);
    byId.set(canonicalId,{id:canonicalId,name:existing?.name || player.name,aliases:[...new Set([...(existing?.aliases || []),...(player.aliases || [])])]});
  }
  const getPuzzlesForDay=key=>{
    if(key===launch.date)return launch.puzzles;
    const rows=bank.schedule[key];
    if(!rows)return [];
    return rows.map(([answerIndex,...clueIndices],i)=>{
      const answer=bank.players[answerIndex];
      const links=new Map(bank.links[answerIndex]);
      return {
        id:calendar.days[key][levels[i]],difficulty:levels[i],answer,
        clues:clueIndices.map(index=>{
          const player=bank.players[index], targets=links.get(index);
          if(!player || !targets)throw new Error('Published puzzle has a missing career connection.');
          const clubs=targets.map(([clubIndex,years])=>{
            const club=bank.clubs[clubIndex];
            if(!club || !club.name || !club.city || !Number.isFinite(club.lat) || !Number.isFinite(club.lng))throw new Error('Published puzzle has an invalid map location.');
            return {...club,years};
          });
          return {id:player.id,name:player.name,aliases:player.aliases,sources:player.sources,clubs,evidenceBasis:'documented_senior_club_overlap'};
        }),
      };
    });
  };
  return {calendar,getPuzzlesForDay,playerOptions:[...byId.values()],dataNotes:{
    title:'Sourced daily career connections',edition:3,firstDate:bank.firstDate,lastDate:bank.lastDate,
    puzzleCount:bank.stats.scheduledPuzzles,playerCount:bank.stats.distinctAnswers,perDifficulty:bank.stats.perDifficulty,poolSizes:bank.poolSizes || {},
    relationshipRule:'Documented overlapping senior club or national-team careers. Individual shared match appearances have not been exhaustively verified.',
    rotationRule:'A dated schedule, with at least 365 days between mystery-player appearances and five different teammate hints on return.',
  }};
}
