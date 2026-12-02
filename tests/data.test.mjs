import test from 'node:test';
import assert from 'node:assert/strict';
import {calendar,getPuzzlesForDay,playerOptions,dataNotes} from '../dist/puzzles.js';
import {createPuzzleCatalog} from '../dist/puzzle-loader.js';
import {getDayKey,selectDailyPuzzles,validateCalendar,newRound,guessPlayer,useMapHint,revealTeammate,getBasePoints,getHintTargets,calculateMapBonus,calculatePenalty,normalizeName} from '../dist/core.js';
import {findNearestTarget} from '../dist/map.js';

const dates=Object.keys(calendar.days).sort();
const allPuzzles=dates.flatMap(getPuzzlesForDay);
const representative=[...getPuzzlesForDay(dates[0]),...getPuzzlesForDay(dates[1]),...getPuzzlesForDay(dates.at(-1))];

test('published calendar provides six months and a year-sized reserve pool without recycling puzzles',()=>{
  const stats=validateCalendar(allPuzzles,calendar,{minDistinctAnswersPerDifficulty:180});
  assert.ok(stats.dayCount>=181);
  assert.equal(stats.scheduledPuzzles,dataNotes.puzzleCount);
  assert.equal(stats.lastDate,dataNotes.lastDate);
  for(const level of ['easy','medium','hard'])assert.ok(dataNotes.poolSizes[level]>=365);
});

test('every dated puzzle hydrates five sourced club connections with valid map targets',()=>{
  const checkedPairs=new Set(),checkedAnswers=new Set();
  const validPoint=point=>assert.ok(Number.isFinite(point.lat)&&Number.isFinite(point.lng)&&Math.abs(point.lat)<=90&&Math.abs(point.lng)<=180);
  for(const puzzle of allPuzzles){
    assert.equal(puzzle.context,undefined);assert.equal(puzzle.clues.length,5);
    if(!checkedAnswers.has(puzzle.answer.id)){
      validPoint(puzzle.answer.birthplace);assert.ok(puzzle.answer.birthplace.name);assert.ok(puzzle.answer.birthplace.country);
      assert.ok(puzzle.answer.sources.some(s=>s.startsWith('https://')));checkedAnswers.add(puzzle.answer.id);
    }
    for(const clue of puzzle.clues){
      const pair=puzzle.answer.id+'/'+clue.id;if(checkedPairs.has(pair))continue;checkedPairs.add(pair);
      assert.notEqual(clue.id,puzzle.answer.id);assert.ok(clue.clubs.length>0);assert.ok(clue.sources.length>0);
      for(const club of clue.clubs){validPoint(club);assert.ok(club.city);assert.ok(club.name);assert.ok(club.years);}
    }
  }
});

test('search contains every scheduled answer and representative aliases solve correctly',()=>{
  const options=new Map(playerOptions.map(p=>[String(p.id),p]));
  for(const puzzle of allPuzzles){
    const answer=options.get(String(puzzle.answer.id)) || playerOptions.find(p=>normalizeName(p.name)===normalizeName(puzzle.answer.name));
    assert.ok(answer,'Missing '+puzzle.answer.name);
  }
  for(const puzzle of representative)for(const name of [puzzle.answer.name,...(puzzle.answer.aliases||[])]){
    assert.equal(guessPlayer(newRound(puzzle),puzzle,name).status,'solved');
  }
});

test('real map targets award the new bonus once and preserve alternate same-city ties',()=>{
  for(const puzzle of representative){
    let round=useMapHint(newRound(puzzle),puzzle,'birthplace',undefined,puzzle.answer.birthplace);
    assert.equal(round.mapHints.birthplace.bonus,10);
    for(let i=0;i<5;i++){
      if(i>=3)round=revealTeammate(round,puzzle);
      const targets=getHintTargets(puzzle,'clue',i);
      for(const target of targets){
        const testRound=useMapHint(round,puzzle,'clue',i,target),hint=testRound.mapHints['clue:'+i];
        const displayed=findNearestTarget(target,targets);
        assert.equal(hint.penalty,0);assert.equal(hint.bonus,10);assert.equal(displayed.bonus,10);
        assert.equal(hint.targetIndex,displayed.targetIndex);
      }
      round=useMapHint(round,puzzle,'clue',i,targets[0]);
    }
    assert.equal(getBasePoints(round),120);assert.equal(round.guesses.length,0);
  }
  assert.equal(calculateMapBonus(10),10);assert.equal(calculateMapBonus(10.001),0);
  assert.equal(calculatePenalty(40),0);assert.equal(calculatePenalty(40.001),1);
});

test('date selection uses exact published slots across DST and has no modulo fallback',()=>{
  for(const timestamp of ['2027-03-14T05:59:59Z','2027-03-14T06:00:00Z','2027-01-01T05:59:59Z','2027-01-01T06:00:00Z']){
    const key=getDayKey(timestamp),puzzles=getPuzzlesForDay(key);
    assert.deepEqual(selectDailyPuzzles(puzzles,key,calendar),selectDailyPuzzles([...puzzles].reverse(),key,calendar));
  }
  assert.deepEqual(getPuzzlesForDay('2099-12-01'),[]);
  assert.throws(()=>selectDailyPuzzles([],'2099-12-01',calendar),error=>error.code==='SCHEDULE_EXHAUSTED');
});

test('catalog keeps legacy progress identities and avoids duplicate legacy search names',()=>{
  const launchPuzzle=getPuzzlesForDay(dates[0])[0];
  const bank={players:[{...launchPuzzle.answer,id:'canonical-player'}],links:{},schedule:{},launch:{date:dates[0],puzzles:[launchPuzzle],playerOptions:[{id:'old-id',name:launchPuzzle.answer.name,aliases:['Old nickname']}]},stats:{},firstDate:dates[0],lastDate:dates[0]};
  const catalog=createPuzzleCatalog(bank);
  assert.equal(catalog.getPuzzlesForDay(dates[0])[0].id,launchPuzzle.id);
  const matches=catalog.playerOptions.filter(p=>p.name===launchPuzzle.answer.name);
  assert.equal(matches.length,1);assert.ok(matches[0].aliases.includes('Old nickname'));
});
