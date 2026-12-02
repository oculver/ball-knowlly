import test from 'node:test';
import assert from 'node:assert/strict';
import { puzzles, playerOptions, dataNotes } from '../dist/puzzles.js';
import {
  getDayKey, selectDailyPuzzles, newRound, guessPlayer, revealTeammate,
  useMapHint, getHintTargets, getBasePoints, getRoundScore, normalizeName,
} from '../dist/core.js';
import { findNearestTarget } from '../dist/map.js';

function validPlace(place, description) {
  assert.ok(Number.isFinite(place.lat) && Math.abs(place.lat) <= 90, `${description}: latitude`);
  assert.ok(Number.isFinite(place.lng) && Math.abs(place.lng) <= 180, `${description}: longitude`);
  assert.ok(place.name && place.country, `${description}: name and country`);
  assert.ok(Array.isArray(place.sources) && place.sources.length, `${description}: source provenance`);
  for (const source of place.sources) assert.equal(new URL(source).protocol, 'https:');
}

test('harder bank has seven distinct answers per difficulty and sourced club clues without giveaway contexts', () => {
  assert.equal(puzzles.length, dataNotes.puzzleCount);
  assert.equal(new Set(puzzles.map(puzzle => puzzle.id)).size, puzzles.length);
  assert.equal(new Set(puzzles.map(puzzle => puzzle.answer.id)).size, puzzles.length);
  for (const difficulty of ['easy', 'medium', 'hard']) {
    assert.ok(puzzles.filter(puzzle => puzzle.difficulty === difficulty).length >= 7);
  }
  for (const puzzle of puzzles) {
    assert.equal(Object.hasOwn(puzzle, 'context'), false, `${puzzle.id}: no upfront career giveaway`);
    assert.equal(puzzle.clues.length, 5, puzzle.id);
    assert.equal(new Set(puzzle.clues.map(clue => clue.id)).size, 5, puzzle.id);
    validPlace(puzzle.answer.birthplace, `${puzzle.id}: birthplace`);
    assert.ok(puzzle.answer.sources.length);
    for (const clue of puzzle.clues) {
      assert.notEqual(clue.id, puzzle.answer.id, `${puzzle.id}: a clue cannot be the answer`);
      assert.equal(clue.evidenceBasis, 'documented_senior_club_overlap');
      assert.ok(clue.sources.length >= 2, `${puzzle.id}/${clue.id}: both player biographies`);
      assert.ok(clue.clubs.length, `${puzzle.id}/${clue.id}: a shared club`);
      for (const club of clue.clubs) {
        validPlace(club, `${puzzle.id}/${clue.id}/${club.id}`);
        assert.ok(club.city && club.years, `${puzzle.id}/${clue.id}: city and overlap period`);
      }
    }
  }
});

test('every real answer and alias is selectable and graded correctly without nationality hints', () => {
  const options = new Map(playerOptions.map(option => [option.id, option]));
  assert.equal(options.size, playerOptions.length);
  for (const puzzle of puzzles) {
    const choice = options.get(puzzle.answer.id);
    assert.ok(choice, `${puzzle.id}: answer is in autocomplete`);
    for (const name of [choice.name, ...choice.aliases]) {
      assert.ok(normalizeName(name));
      const solved = guessPlayer(newRound(puzzle), puzzle, name);
      assert.equal(solved.status, 'solved', `${puzzle.id}: ${name}`);
    }
    const initial = newRound(puzzle);
    assert.deepEqual(initial.mapHints, {});
    assert.throws(() => useMapHint(initial, puzzle, 'nationality', undefined, { lat: 0, lng: 0 }), /Invalid map hint/);
  }
});

test('actual daily rotation covers the complete starter bank and remains unique around reset boundaries', () => {
  const visited = new Set();
  for (let day = 1; day <= 7; day += 1) {
    const date = `2026-12-0${day}`;
    const daily = selectDailyPuzzles(puzzles, date);
    assert.deepEqual(daily.map(puzzle => puzzle.difficulty), ['easy', 'medium', 'hard']);
    assert.equal(new Set(daily.map(puzzle => puzzle.answer.id)).size, 3);
    daily.forEach(puzzle => visited.add(puzzle.id));
  }
  assert.equal(visited.size, puzzles.length);
  for (const timestamp of ['2026-03-08T05:59:59Z', '2026-03-08T06:00:00Z',
    '2026-11-01T04:59:59Z', '2026-11-01T05:00:00Z', '2026-12-31T23:59:59Z', '2027-01-01T06:00:00Z']) {
    const key = getDayKey(timestamp);
    const daily = selectDailyPuzzles(puzzles, key);
    assert.equal(new Set(daily.map(puzzle => puzzle.answer.id)).size, 3, timestamp);
    assert.deepEqual(daily, selectDailyPuzzles([...puzzles].reverse(), key), timestamp);
  }
});

test('all real birthplace and club targets work through the core without consuming guesses', () => {
  for (const puzzle of puzzles) {
    let round = newRound(puzzle);
    round = useMapHint(round, puzzle, 'birthplace', undefined, puzzle.answer.birthplace);
    assert.equal(round.mapHints.birthplace.penalty, 0, puzzle.id);
    for (let index = 0; index < 5; index += 1) {
      if (index >= 3) round = revealTeammate(round, puzzle);
      for (const target of getHintTargets(puzzle, 'clue', index)) {
        const hinted = useMapHint(round, puzzle, 'clue', index, target);
        assert.equal(hinted.mapHints[`clue:${index}`].penalty, 0, `${puzzle.id}/${index}`);
        // Distinct shared clubs can use the same city pin (e.g. Fulham/Spurs).
        // The selected club in an exact distance tie is immaterial to scoring.
        const accepted = hinted.mapHints[`clue:${index}`].target;
        assert.equal(accepted.lat, target.lat);
        assert.equal(accepted.lng, target.lng);
        assert.equal(hinted.mapHints[`clue:${index}`].bonus, 10);
      }
      round = useMapHint(round, puzzle, 'clue', index, puzzle.clues[index].clubs[0]);
    }
    assert.equal(round.guesses.length, 0);
    assert.equal(Object.keys(round.mapHints).length, 6);
    assert.equal(getBasePoints(round), 120);
  }
});

test('map display and authoritative scoring agree for actual multi-club clues', () => {
  const cases = [
    { answer: 'kaka', teammate: 'julio-baptista', club: 'orlando', pin: { lat: 28.6, lng: -81.4 } },
    { answer: 'didier-drogba', teammate: 'nicolas-anelka', club: 'shanghai', pin: { lat: 31.2, lng: 121.5 } },
    { answer: 'arjen-robben', teammate: 'mark-van-bommel', club: 'psv', pin: { lat: 51.5, lng: 5.5 } },
  ];
  for (const example of cases) {
    const puzzle = puzzles.find(item => item.answer.id === example.answer);
    const clueIndex = puzzle.clues.findIndex(clue => clue.id === example.teammate);
    let round = newRound(puzzle);
    while (3 + round.extraRevealed <= clueIndex) round = revealTeammate(round, puzzle);
    const hinted = useMapHint(round, puzzle, 'clue', clueIndex, example.pin);
    const authoritative = hinted.mapHints[`clue:${clueIndex}`];
    const displayed = findNearestTarget(example.pin, getHintTargets(puzzle, 'clue', clueIndex));
    assert.equal(authoritative.target.id, example.club);
    assert.equal(displayed.targetIndex, authoritative.targetIndex);
    assert.equal(displayed.penalty, authoritative.penalty);
    assert.equal(displayed.bonus, authoritative.bonus);
    assert.ok(Math.abs(displayed.distance - authoritative.distanceKm) < 0.000001);
  }
});

test('opening clues can be witnessed at three different clubs without using national-team links', () => {
  function distinctWitnesses(clues, used = new Set()) {
    if (!clues.length) return true;
    return clues[0].clubs.some(club => !used.has(club.id)
      && distinctWitnesses(clues.slice(1), new Set([...used, club.id])));
  }
  for (const puzzle of puzzles) {
    assert.ok(distinctWitnesses(puzzle.clues.slice(0, 3)), `${puzzle.id}: three distinct club stops`);
  }
});

test('editorial regressions preserve unusual loans and repair the known Tevez ambiguity', () => {
  const answer = name => puzzles.find(puzzle => puzzle.answer.id === name);
  const shared = (name, clue) => answer(name).clues.find(player => player.id === clue).clubs.map(club => club.id).sort();
  // Evra also fits Noble + Pirlo + Vidić. He did not play with Džeko at City.
  const tevezOpening = answer('carlos-tevez').clues.slice(0, 3).map(clue => clue.id);
  assert.ok(tevezOpening.includes('edin-dzeko'));
  assert.ok(!tevezOpening.includes('andrea-pirlo'));
  // Zlatan also fits Rebić + Messi + Ronaldinho. Robbie Keane removes that match.
  assert.deepEqual(answer('kevin-prince-boateng').clues.slice(0, 3).map(clue => clue.id),
    ['ante-rebic', 'lionel-messi', 'robbie-keane']);
  // Kranjčar and Modrić's loan timings do not support Dinamo as a shared first team.
  assert.deepEqual(shared('niko-kranjcar', 'luka-modric'), ['spurs']);
  assert.deepEqual(shared('niko-kranjcar', 'joey-barton'), ['qpr', 'rangers']);
  assert.deepEqual(shared('edgar-davids', 'wilfried-zaha'), ['palace']);
  assert.deepEqual(shared('edgar-davids', 'patrick-kluivert'), ['ajax', 'barca', 'milan']);
  assert.deepEqual(shared('joe-allen', 'wilfried-bony'), ['stoke']);
  assert.deepEqual(shared('xherdan-shaqiri', 'thiago-alcantara'), ['bayern', 'liverpool']);
  assert.deepEqual(shared('angel-di-maria', 'gianluigi-buffon'), ['psg']);
  assert.deepEqual(shared('kaka', 'julio-baptista'), ['orlando', 'saopaulo']);
});

test('real easy, medium and hard rounds apply deductions before multiplying and restore their score', () => {
  for (const [difficulty, multiplier] of [['easy', 1], ['medium', 2], ['hard', 3]]) {
    const puzzle = puzzles.find(item => item.difficulty === difficulty);
    let round = newRound(puzzle);
    const wrongChoice = playerOptions.find(option => option.id !== puzzle.answer.id);
    round = guessPlayer(round, puzzle, wrongChoice);
    round = revealTeammate(round, puzzle);
    // Antipodal to the real birthplace: guaranteed to hit the maximum map cost.
    const birth = puzzle.answer.birthplace;
    round = useMapHint(round, puzzle, 'birthplace', undefined,
      { lat: -birth.lat, lng: birth.lng >= 0 ? birth.lng - 180 : birth.lng + 180 });
    assert.equal(getBasePoints(round), 50);
    round = guessPlayer(round, puzzle, puzzle.answer);
    assert.equal(getRoundScore(round), 50 * multiplier);
    assert.equal(getRoundScore(JSON.parse(JSON.stringify(round))), 50 * multiplier);
  }
});
