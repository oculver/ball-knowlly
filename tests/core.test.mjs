import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDayKey, getNextReset, selectDailyPuzzles, validateCalendar, ScheduleUnavailableError, newRound, getBasePoints,
  getRoundScore, guessPlayer, revealTeammate, useMapHint, normalizeName,
  calculatePenalty, calculateMapBonus, haversine, getRevealedClues, getHintTargets,
  EXACT_MAP_RADIUS_KM, MAP_FREE_RADIUS_KM, EXACT_MAP_BONUS, MAX_BASE_POINTS,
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

function bank(count = 7) {
  return ['easy', 'medium', 'hard'].flatMap(difficulty =>
    Array.from({ length: count }, (_, index) => fixture(difficulty, String(index))));
}

function calendarEntry(puzzles) {
  return Object.fromEntries(puzzles.map(puzzle => [puzzle.difficulty, puzzle.id]));
}

function fixtureCalendar(puzzles, count = 7, start = '2026-12-03') {
  const days = {};
  for (let index = 0; index < count; index += 1) {
    const key = new Date(Date.parse(`${start}T00:00:00Z`) + index * 86400000).toISOString().slice(0, 10);
    days[key] = calendarEntry(['easy', 'medium', 'hard'].map(difficulty =>
      puzzles.filter(puzzle => puzzle.difficulty === difficulty)[index]));
  }
  return { schemaVersion: 1, days };
}

function replacementVariant(previous, suffix) {
  return { ...previous, id: `${previous.id}-${suffix}`,
    clues: previous.clues.map((clue, index) => ({ ...clue, id: `${suffix}-clue-${index}`, name: `${suffix} Teammate ${index}` })) };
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

test('dated selection is stable when the bank is reordered or expanded', () => {
  const puzzles = bank();
  const calendar = fixtureCalendar(puzzles);
  const first = selectDailyPuzzles(puzzles, '2026-12-03', calendar);
  assert.deepEqual(first, selectDailyPuzzles([...puzzles].reverse(), '2026-12-03', calendar));
  assert.deepEqual(first, selectDailyPuzzles([...puzzles, fixture('easy', 'newly-added')], '2026-12-03', calendar));
  assert.deepEqual(first.map(p => p.difficulty), ['easy', 'medium', 'hard']);
  assert.equal(new Set(first.map(p => p.answer.id)).size, 3);
  // A compact client only needs to hydrate the three referenced variants.
  assert.deepEqual(selectDailyPuzzles(first, '2026-12-03', calendar), first);
  assert.deepEqual(validateCalendar(puzzles, calendar).perDifficulty.easy, { scheduledDays: 7, distinctAnswers: 7 });
});

test('dated selection rejects bad references and duplicate answers instead of substituting puzzles', () => {
  const puzzles = bank();
  const calendar = fixtureCalendar(puzzles);
  const initiallyChosen = selectDailyPuzzles(puzzles, '2026-12-03', calendar);
  initiallyChosen[1].answer.id = initiallyChosen[0].answer.id;
  assert.throws(() => selectDailyPuzzles(puzzles, '2026-12-03', calendar), /distinct/);
  assert.throws(() => selectDailyPuzzles([], '2026-12-03', calendar), /Missing easy/);
  assert.throws(() => selectDailyPuzzles([...puzzles, puzzles[0]], '2026-12-03', calendar), /Duplicate puzzle/);
  const wrongTier = fixtureCalendar(bank());
  wrongTier.days['2026-12-03'].easy = wrongTier.days['2026-12-03'].hard;
  assert.throws(() => selectDailyPuzzles(bank(), '2026-12-03', wrongTier), /Wrong difficulty/);
});

test('missing, absent and exhausted dates produce typed errors without looping', () => {
  const puzzles = bank();
  const calendar = fixtureCalendar(puzzles);
  for (const [date, suppliedCalendar, code] of [
    ['2026-12-03', undefined, 'SCHEDULE_MISSING'],
    ['2026-12-02', calendar, 'SCHEDULE_UNAVAILABLE'],
    ['2026-12-10', calendar, 'SCHEDULE_EXHAUSTED'],
  ]) {
    assert.throws(() => selectDailyPuzzles(puzzles, date, suppliedCalendar), error =>
      error instanceof ScheduleUnavailableError && error.code === code && error.dateKey === date);
  }
  delete calendar.days['2026-12-05'];
  assert.throws(() => selectDailyPuzzles(puzzles, '2026-12-05', calendar), error =>
    error.code === 'SCHEDULE_UNAVAILABLE' && error.firstDate === '2026-12-03' && error.lastDate === '2026-12-09');
  assert.throws(() => validateCalendar(puzzles, calendar), /gap/);
});

test('calendar extensions preserve published slots and do not rewrite earlier days', () => {
  const puzzles = bank();
  const previousCalendar = fixtureCalendar(puzzles, 3);
  const extended = fixtureCalendar(puzzles, 7);
  assert.equal(validateCalendar(puzzles, extended, { previousCalendar }).dayCount, 7);
  const rewritten = JSON.parse(JSON.stringify(extended));
  rewritten.days['2026-12-03'].easy = rewritten.days['2026-12-04'].easy;
  assert.throws(() => validateCalendar(puzzles, rewritten, { previousCalendar }), /Published calendar slot changed/);
  delete rewritten.days['2026-12-03'];
  assert.throws(() => validateCalendar(puzzles, rewritten, { previousCalendar }), /Published calendar slot changed/);
});

test('a complete year contains at least 365 distinct mystery answers per tier', () => {
  const puzzles = bank(365);
  const calendar = fixtureCalendar(puzzles, 365);
  const stats = validateCalendar(puzzles, calendar, { minDistinctAnswersPerDifficulty: 365 });
  assert.equal(stats.dayCount, 365);
  assert.equal(stats.scheduledPuzzles, 1095);
  assert.equal(stats.distinctAnswers, 1095);
  assert.equal(stats.firstDate, '2026-12-03');
  assert.equal(stats.lastDate, '2027-12-02');
  for (const difficulty of ['easy', 'medium', 'hard']) assert.equal(stats.perDifficulty[difficulty].distinctAnswers, 365);
  assert.throws(() => validateCalendar(bank(), fixtureCalendar(bank()), { minDistinctAnswersPerDifficulty: 365 }), /at least 365/);
});

test('a returning answer needs 365 calendar days and five different clue players', () => {
  const original = ['easy', 'medium', 'hard'].map(difficulty => fixture(difficulty));
  const replacements = original.map(puzzle => replacementVariant(puzzle, 'new'));
  const calendar = { schemaVersion: 1, days: {
    '2026-12-02': calendarEntry(original), '2027-12-02': calendarEntry(replacements),
  } };
  assert.equal(validateCalendar([...original, ...replacements], calendar, { requireContiguous: false }).dayCount, 2);
  const tooSoon = { schemaVersion: 1, days: {
    '2026-12-02': calendarEntry(original), '2027-12-01': calendarEntry(replacements),
  } };
  assert.throws(() => validateCalendar([...original, ...replacements], tooSoon, { requireContiguous: false }), /before 365 days/);
  replacements[0].clues[0].name = original[0].clues[0].name;
  assert.throws(() => validateCalendar([...original, ...replacements], calendar, { requireContiguous: false }), /All five clue players must change/);
});

test('the answer cooldown also applies when a player moves to another difficulty', () => {
  const original = ['easy', 'medium', 'hard'].map(difficulty => fixture(difficulty));
  const replacements = original.map(puzzle => replacementVariant(puzzle, 'new'));
  replacements[0].answer = original[1].answer;
  replacements[1].answer = { ...original[0].answer };
  const calendar = { schemaVersion: 1, days: {
    '2026-12-02': calendarEntry(original), '2026-12-03': calendarEntry(replacements),
  } };
  assert.throws(() => validateCalendar([...original, ...replacements], calendar), /before 365 days/);
});

test('five-clue sets cannot recur later even with a fresh variant id and changed order', () => {
  const original = ['easy', 'medium', 'hard'].map(difficulty => fixture(difficulty));
  const second = original.map(puzzle => replacementVariant(puzzle, 'second'));
  const third = original.map(puzzle => ({ ...puzzle, id: `${puzzle.id}-third`, clues: [...puzzle.clues].reverse() }));
  const calendar = { schemaVersion: 1, days: {
    '2026-12-02': calendarEntry(original), '2027-12-02': calendarEntry(second), '2028-12-02': calendarEntry(third),
  } };
  assert.throws(() => validateCalendar([...original, ...second, ...third], calendar, { requireContiguous: false }), /Five-clue puzzle set reused/);
  calendar.days['2028-12-02'] = calendarEntry(original);
  assert.throws(() => validateCalendar([...original, ...second], calendar, { requireContiguous: false }), /already scheduled/);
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

test('explicit player IDs distinguish homonyms even when their names or aliases match', () => {
  const puzzle = fixture();
  puzzle.answer = { ...puzzle.answer, id: 'Q312772', name: 'Fred', aliases: ['Frederico'] };
  let round = guessPlayer(newRound(puzzle), puzzle, { id: 'Q207729', name: 'Fred' });
  assert.equal(round.status, 'playing');
  assert.equal(round.guesses[0].correct, false);
  assert.equal(getBasePoints(round), 90);
  assert.throws(() => guessPlayer(round, puzzle, { id: 'Q207729', name: 'Frederico' }), /already guessed/);
  round = guessPlayer(round, puzzle, { id: 'Q312772', name: 'Fred' });
  assert.equal(round.status, 'solved');
  assert.equal(getRoundScore(round), 90);

  const aliasWithWrongId = guessPlayer(newRound(puzzle), puzzle, { id: 'different-player', name: 'Frederico' });
  assert.equal(aliasWithWrongId.status, 'playing');
  assert.equal(guessPlayer(newRound(puzzle), puzzle, 'Frederico').status, 'solved');
});

test('a name-only duplicate cannot be charged again through an autocomplete ID', () => {
  const puzzle = fixture();
  const round = guessPlayer(newRound(puzzle), puzzle, 'André Else');
  assert.throws(() => guessPlayer(round, puzzle, { id: 'Q-other', name: 'Andre Else' }), /already guessed/);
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
  for (const [distance, expected] of [[0, 0], [40, 0], [40.001, 1], [70, 2], [100, 3],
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
    { lat: -30, lng: -100, penalty: 0, bonus: 10, distanceKm: 0, target: { name: 'Fake' } });
  assert.equal(hinted.mapHints.birthplace.penalty, 20);
  assert.equal(hinted.mapHints.birthplace.bonus, 0);
  assert.equal(hinted.mapHints.birthplace.target.name, 'Birth city');
  assert.ok(hinted.mapHints.birthplace.distanceKm > 1500);
  assert.equal(getBasePoints(hinted), 80);
  assert.equal(hinted.guesses.length, 0);
  assert.deepEqual(initial.mapHints, {});
  const exact = useMapHint(newRound(puzzle), puzzle, 'birth', null, { ...puzzle.answer.birthplace, bonus: 0 });
  assert.equal(exact.mapHints.birthplace.penalty, 0);
  assert.equal(exact.mapHints.birthplace.bonus, 10);
  assert.equal(getBasePoints(exact), 110);
});

test('multiple shared clubs score against and reveal the nearest legitimate target', () => {
  const puzzle = fixture();
  puzzle.clues[0].clubs.push({ name: 'Second legitimate club', city: 'Other city', lat: -30, lng: 150, years: '2014–2015' });
  const targets = getHintTargets(puzzle, 'clue', 0);
  targets[0].name = 'Changed copy';
  assert.equal(puzzle.clues[0].clubs[0].name, 'Club 0');
  const hinted = useMapHint(newRound(puzzle), puzzle, 'clue', 0, { lat: -30, lng: 150 });
  assert.equal(hinted.mapHints['clue:0'].penalty, 0);
  assert.equal(hinted.mapHints['clue:0'].bonus, 10);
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
  assert.equal(getBasePoints(round), 120);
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

test('exact-map bonus includes ten kilometres but not the rest of the forty-kilometre free zone', () => {
  assert.equal(EXACT_MAP_RADIUS_KM, 10);
  assert.equal(MAP_FREE_RADIUS_KM, 40);
  assert.equal(EXACT_MAP_BONUS, 10);
  for (const distance of [0, 9.999, 10]) assert.equal(calculateMapBonus(distance), 10);
  for (const distance of [10.0001, 25, 40, 40.001, 1500]) assert.equal(calculateMapBonus(distance), 0);
  for (const distance of [0, 10, 10.0001, 40]) assert.equal(calculatePenalty(distance), 0);
  for (const distance of [-1, NaN, Infinity, '10']) assert.throws(() => calculateMapBonus(distance), /Invalid/);

  const puzzle = fixture();
  puzzle.answer.birthplace = { name: 'Equator city', country: 'Example', lat: 0, lng: 0 };
  for (const [distance, expectedBonus] of [[9.99, 10], [10.01, 0], [39.99, 0], [40.01, 0]]) {
    const pin = { lat: distance / 6371.0088 * 180 / Math.PI, lng: 0 };
    const hinted = useMapHint(newRound(puzzle), puzzle, 'birthplace', null, pin);
    assert.equal(hinted.mapHints.birthplace.bonus, expectedBonus, `${distance} km`);
    assert.equal(hinted.mapHints.birthplace.penalty, distance > 40 ? 1 : 0, `${distance} km`);
  }
});

test('precise-map rewards are multiplied on a solve and forfeited on a failure', () => {
  for (const [difficulty, multiplier] of [['easy', 1], ['medium', 2], ['hard', 3]]) {
    const puzzle = fixture(difficulty);
    const hinted = useMapHint(newRound(puzzle), puzzle, 'birthplace', null, puzzle.answer.birthplace);
    assert.equal(getRoundScore(hinted), 0);
    const solved = guessPlayer(hinted, puzzle, puzzle.answer);
    assert.equal(getRoundScore(solved), 110 * multiplier);
    assert.equal(getRoundScore(JSON.parse(JSON.stringify(solved))), 110 * multiplier);
    let failed = hinted;
    for (let index = 0; index < 5; index += 1) failed = guessPlayer(failed, puzzle, `Wrong ${index}`);
    assert.equal(failed.status, 'failed');
    assert.equal(getRoundScore(failed), 0);
  }
});

test('a precise pin is rewarded only once and cannot be collected after solving', () => {
  const puzzle = fixture();
  const hinted = freezeDeep(useMapHint(newRound(puzzle), puzzle, 'clue', 0, puzzle.clues[0].clubs[0]));
  assert.equal(getBasePoints(hinted), 110);
  assert.throws(() => useMapHint(hinted, puzzle, 'clue', 0, puzzle.clues[0].clubs[0]), /already been used/);
  assert.equal(getBasePoints(hinted), 110);
  const solved = guessPlayer(hinted, puzzle, puzzle.answer);
  assert.throws(() => useMapHint(solved, puzzle, 'clue', 1, puzzle.clues[1].clubs[0]), /ended/);
  assert.equal(getRoundScore(solved), 110);
});

test('earned bonuses survive the score floor instead of disappearing into deductions', () => {
  for (const [difficulty, multiplier] of [['easy', 1], ['medium', 2], ['hard', 3]]) {
    const puzzle = fixture(difficulty);
    let round = newRound(puzzle);
    for (let index = 0; index < 4; index += 1) round = guessPlayer(round, puzzle, `Wrong ${index}`);
    round = revealTeammate(revealTeammate(round, puzzle), puzzle);
    for (let index = 0; index < 3; index += 1) {
      round = useMapHint(round, puzzle, 'clue', index, { lat: -50, lng: -150 });
    }
    assert.equal(getBasePoints(round), 10);
    round = useMapHint(round, puzzle, 'birthplace', null, puzzle.answer.birthplace);
    assert.equal(getBasePoints(round), 20);
    round = useMapHint(round, puzzle, 'clue', 3, puzzle.clues[3].clubs[0]);
    assert.equal(getBasePoints(round), 30);
    round = guessPlayer(round, puzzle, puzzle.answer);
    assert.equal(getRoundScore(round), 30 * multiplier);
  }
});

test('the maximum is 140 base points; buying extra clues cannot increase it', () => {
  assert.equal(MAX_BASE_POINTS, 140);
  let dailyScore = 0;
  for (const [difficulty, multiplier] of [['easy', 1], ['medium', 2], ['hard', 3]]) {
    const puzzle = fixture(difficulty);
    let round = useMapHint(newRound(puzzle), puzzle, 'birthplace', null, puzzle.answer.birthplace);
    for (let index = 0; index < 3; index += 1) {
      round = useMapHint(round, puzzle, 'clue', index, puzzle.clues[index].clubs[0]);
    }
    assert.equal(getBasePoints(round), MAX_BASE_POINTS);
    const solved = guessPlayer(round, puzzle, puzzle.answer);
    assert.equal(getRoundScore(solved), MAX_BASE_POINTS * multiplier);
    dailyScore += getRoundScore(solved);
    for (let index = 3; index < 5; index += 1) {
      round = revealTeammate(round, puzzle);
      round = useMapHint(round, puzzle, 'clue', index, puzzle.clues[index].clubs[0]);
      assert.equal(getBasePoints(round), MAX_BASE_POINTS - 10 * (index - 2));
    }
  }
  assert.equal(dailyScore, 840);
});
