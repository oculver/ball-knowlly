import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDayKey, getNextReset, selectDailyPuzzles, newRound, getBasePoints,
  getRoundScore, guessPlayer, revealTeammate, useMapHint, normalizeName,
  calculatePenalty, haversine, getRevealedClues, getHintTargets,
} from '../dist/core.js';

function fixture(difficulty = 'easy', suffix = 'one') {
  return {
    id: `${difficulty}-${suffix}`, difficulty,
    answer: {
      id: `answer-${difficulty}-${suffix}`, name: `Mystery ${difficulty} ${suffix}`,
      aliases: ['Jóse Example', 'The Answer'],
      birthplace: { name: 'Birth city', country: 'Example', lat: 30, lng: 10 },
    },
    clues: Array.from({ length: 5 }, (_, index) => ({
      id: `clue-${index}`, name: `Teammate ${index}`,
      clubs: [{ name: `Club ${index}`, city: `City ${index}`, lat: 40 + index, lng: index, years: '2010–2012' }],
    })),
  };
}

function bank() {
  return ['easy', 'medium', 'hard'].flatMap(difficulty =>
    Array.from({ length: 7 }, (_, index) => fixture(difficulty, String(index))));
}

function freezeDeep(value) {
  Object.freeze(value);
  for (const item of Object.values(value)) if (item && typeof item === 'object' && !Object.isFrozen(item)) freezeDeep(item);
  return value;
}

test('Chicago day keys use the correct winter and summer midnight', () => {
  assert.equal(getDayKey('2026-12-01T05:59:59.999Z'), '2026-11-30');
  assert.equal(getDayKey('2026-12-01T06:00:00.000Z'), '2026-12-01');
  assert.equal(getDayKey('2026-07-01T04:59:59.999Z'), '2026-06-30');
  assert.equal(getDayKey('2026-07-01T05:00:00.000Z'), '2026-07-01');
});

test('next reset is the next local midnight, including year rollover', () => {
  assert.equal(getNextReset('2026-12-01T05:59:59Z').toISOString(), '2026-12-01T06:00:00.000Z');
  assert.equal(getNextReset('2026-12-01T06:00:00Z').toISOString(), '2026-12-02T06:00:00.000Z');
  assert.equal(getNextReset('2026-07-01T12:00:00Z').toISOString(), '2026-07-02T05:00:00.000Z');
  assert.equal(getNextReset('2027-01-01T04:00:00Z').toISOString(), '2027-01-01T06:00:00.000Z');
});

test('spring-forward reset day is 23 hours, fall-back reset day is 25', () => {
  const springStart = new Date('2026-03-08T06:00:00.000Z');
  const fallStart = new Date('2026-11-01T05:00:00.000Z');
  assert.equal(getNextReset(springStart).toISOString(), '2026-03-09T05:00:00.000Z');
  assert.equal(getNextReset(fallStart).toISOString(), '2026-11-02T06:00:00.000Z');
  assert.equal((getNextReset(springStart) - springStart) / 3600000, 23);
  assert.equal((getNextReset(fallStart) - fallStart) / 3600000, 25);
  assert.equal(getDayKey('2026-11-01T06:30:00Z'), getDayKey('2026-11-01T07:30:00Z'));
});

test('invalid dates and impossible calendar keys are rejected', () => {
  assert.throws(() => getDayKey('bad date'), /Invalid date/);
  assert.throws(() => getNextReset('bad date'), /Invalid date/);
  assert.throws(() => selectDailyPuzzles(bank(), '2026-02-30'), /Invalid calendar/);
  assert.throws(() => selectDailyPuzzles(bank(), '12/01/2026'), /YYYY-MM-DD/);
});

test('daily set is deterministic, reorder-independent, and cycles all seven per difficulty', () => {
  const puzzles = bank();
  const first = selectDailyPuzzles(puzzles, '2026-12-01');
  assert.deepEqual(first, selectDailyPuzzles([...puzzles].reverse(), '2026-12-01'));
  assert.deepEqual(first.map(p => p.difficulty), ['easy', 'medium', 'hard']);
  assert.equal(new Set(first.map(p => p.answer.id)).size, 3);
  for (let difficultyIndex = 0; difficultyIndex < 3; difficultyIndex += 1) {
    const ids = Array.from({ length: 7 }, (_, i) =>
      selectDailyPuzzles(puzzles, `2026-12-0${i + 1}`)[difficultyIndex].id);
    assert.equal(new Set(ids).size, 7);
    assert.equal(selectDailyPuzzles(puzzles, '2026-12-08')[difficultyIndex].id, ids[0]);
  }
});

test('daily selection avoids the same player across difficulties and rejects impossible banks', () => {
  const puzzles = bank();
  const initiallyChosen = selectDailyPuzzles(puzzles, '2026-12-01');
  initiallyChosen[1].answer.id = initiallyChosen[0].answer.id;
  const chosen = selectDailyPuzzles(puzzles, '2026-12-01');
  assert.equal(new Set(chosen.map(p => p.answer.id)).size, 3);
  assert.notEqual(chosen[1].id, initiallyChosen[1].id);
  assert.throws(() => selectDailyPuzzles([fixture()], '2026-12-01'), /No medium/);
  assert.throws(() => selectDailyPuzzles([...puzzles, puzzles[0]], '2026-12-01'), /Duplicate puzzle/);
  const impossible = ['easy', 'medium', 'hard'].map(difficulty => fixture(difficulty));
  impossible.forEach(puzzle => { puzzle.answer.id = 'same-player'; });
  assert.throws(() => selectDailyPuzzles(impossible, '2026-12-01'), /distinct/);
});

test('normalization handles accents, spacing and common name punctuation', () => {
  assert.equal(normalizeName('  JOÃO   Félix '), 'joao felix');
  assert.equal(normalizeName('Alex Oxlade-Chamberlain'), normalizeName('Alex Oxlade Chamberlain'));
  assert.equal(normalizeName('John O’Shea'), normalizeName('John OShea'));
  assert.equal(normalizeName('Søren Łukasz'), 'soren lukasz');
});

test('canonical IDs and normalized aliases solve; first-guess score uses each multiplier', () => {
  for (const [difficulty, multiplier] of [['easy', 1], ['medium', 2], ['hard', 3]]) {
    const puzzle = fixture(difficulty);
    const initial = freezeDeep(newRound(puzzle));
    const solved = guessPlayer(initial, puzzle, { id: puzzle.answer.id, name: 'Display variant' });
    assert.equal(solved.status, 'solved');
    assert.equal(getRoundScore(solved), 100 * multiplier);
    assert.equal(initial.guesses.length, 0);
    assert.equal(getRoundScore(initial), 0);
  }
  const puzzle = fixture();
  assert.equal(guessPlayer(newRound(puzzle), puzzle, 'jose example').status, 'solved');
});

test('wrong guesses cost ten, fifth correct guess is accepted, fifth wrong fails', () => {
  const puzzle = fixture();
  let round = newRound(puzzle);
  for (let index = 0; index < 4; index += 1) round = guessPlayer(round, puzzle, `Wrong ${index}`);
  assert.equal(getBasePoints(round), 60);
  assert.equal(round.status, 'playing');
  const solved = guessPlayer(round, puzzle, puzzle.answer.name);
  assert.equal(solved.status, 'solved');
  assert.equal(getRoundScore(solved), 60);
  const failed = guessPlayer(round, puzzle, 'Wrong final');
  assert.equal(failed.status, 'failed');
  assert.equal(getRoundScore(failed), 0);
  assert.throws(() => guessPlayer(failed, puzzle, puzzle.answer.name), /ended/);
});

test('duplicate guesses by ID or normalized name are rejected without charge', () => {
  const puzzle = fixture();
  const round = freezeDeep(guessPlayer(newRound(puzzle), puzzle, { id: 'other-player', name: 'André Else' }));
  assert.throws(() => guessPlayer(round, puzzle, { id: 'other-player', name: 'Different display' }), /already guessed/);
  assert.throws(() => guessPlayer(round, puzzle, 'andre else'), /already guessed/);
  assert.throws(() => guessPlayer(round, puzzle, '  '), /Choose a player/);
  assert.equal(round.guesses.length, 1);
  assert.equal(getBasePoints(round), 90);
});

test('fourth and fifth teammates reveal sequentially for twenty points each', () => {
  const puzzle = fixture();
  const initial = freezeDeep(newRound(puzzle));
  assert.equal(getRevealedClues(initial, puzzle).length, 3);
  const fourth = revealTeammate(initial, puzzle);
  assert.equal(getRevealedClues(fourth, puzzle).length, 4);
  assert.equal(getBasePoints(fourth), 80);
  const fifth = revealTeammate(fourth, puzzle);
  assert.equal(getRevealedClues(fifth, puzzle).length, 5);
  assert.equal(getBasePoints(fifth), 60);
  assert.throws(() => revealTeammate(fifth, puzzle), /All extra/);
  assert.equal(initial.extraRevealed, 0);
});

test('distance penalty honors every anchor, interpolation, grace boundary and cap', () => {
  for (const [distance, expected] of [[0, 0], [25, 0], [25.001, 1], [62.5, 2], [100, 3],
    [200, 6], [300, 8], [525, 11], [750, 14], [1125, 17], [1500, 20], [20000, 20]]) {
    assert.equal(calculatePenalty(distance), expected, `distance ${distance}`);
  }
  let previous = 0;
  for (let distance = 0; distance <= 2000; distance += 1) {
    const penalty = calculatePenalty(distance);
    assert.ok(penalty >= previous && penalty <= 20);
    previous = penalty;
  }
  assert.throws(() => calculatePenalty(NaN), /Invalid/);
  assert.throws(() => calculatePenalty(Infinity), /Invalid/);
});

test('haversine is stable at identity, antipodes and the antimeridian', () => {
  assert.equal(haversine({ lat: 50, lng: 20 }, { lat: 50, lng: 20 }), 0);
  assert.ok(Math.abs(haversine({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) - 111.195) < 0.01);
  assert.ok(Math.abs(haversine({ lat: 0, lng: 179 }, { lat: 0, lng: -179 }) - 222.39) < 0.01);
  assert.ok(Number.isFinite(haversine({ lat: 0, lng: 0 }, { lat: 0, lng: 180 })));
  assert.throws(() => haversine({ lat: 91, lng: 0 }, { lat: 0, lng: 0 }), /Invalid map/);
});

test('map hints recompute their own cost and never consume player guesses', () => {
  const puzzle = fixture();
  const initial = freezeDeep(newRound(puzzle));
  const hinted = useMapHint(initial, puzzle, 'birthplace', null,
    { lat: -30, lng: -100, penalty: 0, distanceKm: 0, target: { name: 'Fake' } });
  assert.equal(hinted.mapHints.birthplace.penalty, 20);
  assert.equal(hinted.mapHints.birthplace.target.name, 'Birth city');
  assert.ok(hinted.mapHints.birthplace.distanceKm > 1500);
  assert.equal(getBasePoints(hinted), 80);
  assert.equal(hinted.guesses.length, 0);
  assert.deepEqual(initial.mapHints, {});
  const exact = useMapHint(newRound(puzzle), puzzle, 'birth', null, puzzle.answer.birthplace);
  assert.equal(exact.mapHints.birthplace.penalty, 0);
  assert.equal(getBasePoints(exact), 100);
});

test('multiple shared clubs score against and reveal the nearest legitimate target', () => {
  const puzzle = fixture();
  puzzle.clues[0].clubs.push({ name: 'Second legitimate club', city: 'Other city', lat: -30, lng: 150, years: '2014–2015' });
  const targets = getHintTargets(puzzle, 'clue', 0);
  targets[0].name = 'Changed copy';
  assert.equal(puzzle.clues[0].clubs[0].name, 'Club 0');
  const hinted = useMapHint(newRound(puzzle), puzzle, 'clue', 0, { lat: -30, lng: 150 });
  assert.equal(hinted.mapHints['clue:0'].penalty, 0);
  assert.equal(hinted.mapHints['clue:0'].target.name, 'Second legitimate club');
  assert.equal(hinted.mapHints['clue:0'].targetIndex, 1);
});

test('duplicate hints, hidden teammate hints and bad coordinates cannot charge points', () => {
  const puzzle = fixture();
  const initial = newRound(puzzle);
  assert.throws(() => useMapHint(initial, puzzle, 'clue', 3, { lat: 0, lng: 0 }), /Reveal that teammate/);
  assert.throws(() => useMapHint(initial, puzzle, 'clue', 5, { lat: 0, lng: 0 }), /Invalid map hint/);
  assert.throws(() => useMapHint(initial, puzzle, 'clue', 0, { lat: 0, lng: 181 }), /Invalid map coordinates/);
  assert.throws(() => useMapHint(initial, puzzle, 'nationality', null, { lat: 0, lng: 0 }), /Invalid map hint/);
  const hinted = freezeDeep(useMapHint(initial, puzzle, 'clue', 0, { lat: -40, lng: 100 }));
  assert.throws(() => useMapHint(hinted, puzzle, 'clue', 0, { lat: 40, lng: 0 }), /already been used/);
  assert.equal(getBasePoints(hinted), 80);
  assert.equal(getBasePoints(initial), 100);
});

test('all six map hints can be used once, with extra clues gated by reveals', () => {
  const puzzle = fixture();
  let round = useMapHint(newRound(puzzle), puzzle, 'birthplace', null, puzzle.answer.birthplace);
  for (let index = 0; index < 5; index += 1) {
    if (index >= 3) round = revealTeammate(round, puzzle);
    round = useMapHint(round, puzzle, 'clue', index, puzzle.clues[index].clubs[0]);
  }
  assert.equal(Object.keys(round.mapHints).length, 6);
  assert.equal(round.guesses.length, 0);
  assert.equal(getBasePoints(round), 60);
  assert.throws(() => useMapHint(round, puzzle, 'birth', null, puzzle.answer.birthplace), /already been used/);
});

test('a successful score floors at ten before multiplying and survives JSON persistence', () => {
  for (const [difficulty, expected] of [['easy', 10], ['medium', 20], ['hard', 30]]) {
    const puzzle = fixture(difficulty);
    let round = newRound(puzzle);
    for (let index = 0; index < 4; index += 1) round = guessPlayer(round, puzzle, `Wrong ${index}`);
    round = revealTeammate(revealTeammate(round, puzzle), puzzle);
    round = useMapHint(round, puzzle, 'birthplace', null, { lat: -50, lng: -150 });
    for (let index = 0; index < 5; index += 1) {
      round = useMapHint(round, puzzle, 'clue', index, { lat: -50, lng: -150 });
    }
    assert.equal(getBasePoints(round), 10);
    round = guessPlayer(round, puzzle, puzzle.answer.name);
    assert.equal(getRoundScore(round), expected);
    const restored = JSON.parse(JSON.stringify(round));
    assert.equal(getRoundScore(restored), expected);
    assert.deepEqual(restored, round);
  }
});

test('ended rounds reject all further actions and a different puzzle cannot reuse a round', () => {
  const puzzle = fixture();
  const solved = freezeDeep(guessPlayer(newRound(puzzle), puzzle, puzzle.answer.name));
  assert.throws(() => guessPlayer(solved, puzzle, 'Someone'), /ended/);
  assert.throws(() => revealTeammate(solved, puzzle), /ended/);
  assert.throws(() => useMapHint(solved, puzzle, 'birthplace', null, { lat: 0, lng: 0 }), /ended/);
  assert.throws(() => guessPlayer(newRound(puzzle), fixture('hard'), 'Someone'), /does not belong/);
  assert.equal(getRoundScore(solved), 100);
});
