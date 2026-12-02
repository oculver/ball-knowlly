/** Pure game rules. Actions return a new round and throw on invalid actions. */
export const TIME_ZONE = 'America/Chicago';
export const DIFFICULTY_MULTIPLIERS = Object.freeze({ easy: 1, medium: 2, hard: 3 });
export const MAX_GUESSES = 5;
export const MAX_EXTRA_CLUES = 2;
export const EXACT_MAP_RADIUS_KM = 10;
export const MAP_FREE_RADIUS_KM = 40;
export const EXACT_MAP_BONUS = 10;
// Three initial teammates plus birthplace; extra teammates cost more than their bonus.
export const MAX_BASE_POINTS = 100 + 4 * EXACT_MAP_BONUS;
export const MAP_PENALTY_ANCHORS = Object.freeze([
  Object.freeze([MAP_FREE_RADIUS_KM, 0]), Object.freeze([100, 3]), Object.freeze([300, 8]),
  Object.freeze([750, 14]), Object.freeze([1500, 20]),
]);

const dayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE, calendar: 'gregory', numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit',
});
const timeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE, calendar: 'gregory', numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function asDate(value = new Date()) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid date.');
  return date;
}

function dateParts(formatter, date) {
  return Object.fromEntries(formatter.formatToParts(date)
    .filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
}

/** Chicago calendar date, independent of the browser's local time zone. */
export function getDayKey(value = new Date()) {
  const parts = dateParts(dayFormatter, asDate(value));
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`;
}

function dayNumber(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    throw new Error('Expected a date key in YYYY-MM-DD format.');
  }
  const timestamp = Date.parse(`${key}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== key) {
    throw new Error('Invalid calendar date.');
  }
  return timestamp / 86400000;
}

/** Date of the next Chicago midnight; DST days can be 23 or 25 hours long. */
export function getNextReset(value = new Date()) {
  const date = asDate(value);
  const nextCalendarMidnight = (dayNumber(getDayKey(date)) + 1) * 86400000;
  let candidate = nextCalendarMidnight + 6 * 3600000;
  for (let pass = 0; pass < 4; pass += 1) {
    const p = dateParts(timeFormatter, new Date(candidate));
    const representedLocalTime = Date.parse(
      `${p.year.padStart(4, '0')}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}.000Z`,
    );
    const adjustment = nextCalendarMidnight - representedLocalTime;
    if (adjustment === 0) return new Date(candidate);
    candidate += adjustment;
  }
  throw new Error('Could not calculate the next Chicago midnight.');
}

export function normalizeName(value) {
  return String(value ?? '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l')
    .replace(/[æÆ]/g, 'ae').replace(/[œŒ]/g, 'oe').replace(/ß/g, 'ss')
    .toLowerCase().replace(/['’‘`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function checkPuzzle(puzzle) {
  if (!puzzle || typeof puzzle.id !== 'string' || !puzzle.id) throw new Error('Puzzle needs an id.');
  if (!Object.hasOwn(DIFFICULTY_MULTIPLIERS, puzzle.difficulty)) throw new Error('Invalid puzzle difficulty.');
  if (!puzzle.answer || typeof puzzle.answer.name !== 'string' || !normalizeName(puzzle.answer.name)) {
    throw new Error('Puzzle needs an answer.');
  }
  if (!Array.isArray(puzzle.clues) || puzzle.clues.length < 3) throw new Error('Puzzle needs three initial clues.');
}

export class ScheduleUnavailableError extends Error {
  constructor(dateKey, { firstDate = null, lastDate = null, missing = false } = {}) {
    const exhausted = lastDate !== null && dateKey > lastDate;
    super(missing ? 'No published puzzle calendar is available.'
      : exhausted ? `The puzzle calendar ends on ${lastDate}; no puzzles are scheduled for ${dateKey}.`
        : `No puzzles are scheduled for ${dateKey}.`);
    this.name = 'ScheduleUnavailableError';
    this.code = missing ? 'SCHEDULE_MISSING' : exhausted ? 'SCHEDULE_EXHAUSTED' : 'SCHEDULE_UNAVAILABLE';
    this.dateKey = dateKey;
    this.firstDate = firstDate;
    this.lastDate = lastDate;
  }
}

function indexPuzzles(puzzles) {
  if (!Array.isArray(puzzles)) throw new Error('Puzzle bank must be an array.');
  const indexed = new Map();
  for (const puzzle of puzzles) {
    checkPuzzle(puzzle);
    if (indexed.has(puzzle.id)) throw new Error(`Duplicate puzzle id: ${puzzle.id}.`);
    indexed.set(puzzle.id, puzzle);
  }
  return indexed;
}

function readCalendar(calendar, dateKey = null) {
  if (!calendar) throw new ScheduleUnavailableError(dateKey, { missing: true });
  if (calendar.schemaVersion !== 1 || !calendar.days || typeof calendar.days !== 'object'
    || Array.isArray(calendar.days)) throw new Error('Invalid puzzle calendar schema.');
  const dates = Object.keys(calendar.days).sort();
  if (!dates.length) throw new ScheduleUnavailableError(dateKey, { missing: true });
  dates.forEach(dayNumber);
  return { dates, firstDate: dates[0], lastDate: dates.at(-1) };
}

function resolveDay(indexed, key, calendar) {
  const entry = calendar.days[key];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`Invalid calendar entry for ${key}.`);
  const chosenIds = new Set();
  const chosenNames = new Set();
  return Object.keys(DIFFICULTY_MULTIPLIERS).map(difficulty => {
    const id = entry[difficulty];
    const puzzle = indexed.get(id);
    if (!puzzle) throw new Error(`Missing ${difficulty} puzzle ${String(id)} for ${key}.`);
    if (puzzle.difficulty !== difficulty) throw new Error(`Wrong difficulty for ${key}/${id}.`);
    const answerId = puzzle.answer.id == null ? null : String(puzzle.answer.id);
    const answerName = normalizeName(puzzle.answer.name);
    if ((answerId !== null && chosenIds.has(answerId)) || chosenNames.has(answerName)) {
      throw new Error(`Mystery players must be distinct on ${key}.`);
    }
    if (answerId !== null) chosenIds.add(answerId);
    chosenNames.add(answerName);
    return puzzle;
  });
}

/** Resolve an explicitly published date. Bank order/size never changes the result.
 * No cycling or random fallback: the caller must display an unavailable state
 * when the published calendar is missing, has a gap, or has been exhausted.
 * The bank may contain only the three hydrated variants needed for this date.
 */
export function selectDailyPuzzles(puzzles, key, calendar) {
  dayNumber(key);
  const coverage = readCalendar(calendar, key);
  if (!Object.hasOwn(calendar.days, key)) throw new ScheduleUnavailableError(key, coverage);
  return resolveDay(indexPuzzles(puzzles), key, calendar);
}

/** Build-time calendar audit. All recurrence rules apply globally across tiers.
 * Variant IDs identify immutable content; a compiler should preserve published
 * variants and use previousCalendar to reject changed or removed published slots.
 */
export function validateCalendar(puzzles, calendar, {
  minDistinctAnswersPerDifficulty = 0, requireContiguous = true, previousCalendar = null,
} = {}) {
  if (!Number.isInteger(minDistinctAnswersPerDifficulty) || minDistinctAnswersPerDifficulty < 0) {
    throw new Error('Invalid minimum answer pool size.');
  }
  const indexed = indexPuzzles(puzzles);
  const { dates, firstDate, lastDate } = readCalendar(calendar);
  const difficulties = Object.keys(DIFFICULTY_MULTIPLIERS);
  if (previousCalendar) {
    const previous = readCalendar(previousCalendar);
    for (const date of previous.dates) {
      for (const difficulty of difficulties) {
        if (!Object.hasOwn(calendar.days, date)
          || calendar.days[date]?.[difficulty] !== previousCalendar.days[date]?.[difficulty]) {
          throw new Error(`Published calendar slot changed: ${date}/${difficulty}.`);
        }
      }
    }
  }
  const facts = new Map();
  for (const puzzle of indexed.values()) {
    const answerId = puzzle.answer.id == null ? '' : String(puzzle.answer.id);
    if (!answerId) throw new Error(`Puzzle ${puzzle.id} needs a canonical answer id.`);
    if (puzzle.clues.length !== 5) throw new Error(`Puzzle ${puzzle.id} needs exactly five clues.`);
    const clueIds = puzzle.clues.map(clue => clue.id == null ? '' : String(clue.id));
    const clueNames = puzzle.clues.map(clue => normalizeName(clue.name));
    if (clueIds.some(id => !id) || clueNames.some(name => !name)
      || new Set(clueIds).size !== 5 || new Set(clueNames).size !== 5) {
      throw new Error(`Puzzle ${puzzle.id} needs five distinct named clue players.`);
    }
    const answerName = normalizeName(puzzle.answer.name);
    if (clueIds.includes(answerId) || clueNames.includes(answerName)) {
      throw new Error(`Puzzle ${puzzle.id} uses its answer as a clue.`);
    }
    facts.set(puzzle.id, { answerId, answerName, clueIds, clueNames });
  }
  const previousById = new Map();
  const previousByName = new Map();
  const usedVariants = new Set();
  const usedClueSets = new Set();
  const perDifficulty = Object.fromEntries(difficulties.map(difficulty => [difficulty,
    { scheduledDays: 0, answers: new Set() }]));
  let previousDay = null;
  for (const date of dates) {
    const day = dayNumber(date);
    if (requireContiguous && previousDay !== null && day !== previousDay + 1) {
      throw new Error(`Puzzle calendar has a gap before ${date}.`);
    }
    previousDay = day;
    for (const puzzle of resolveDay(indexed, date, calendar)) {
      if (usedVariants.has(puzzle.id)) throw new Error(`Puzzle variant already scheduled: ${puzzle.id}.`);
      const fact = facts.get(puzzle.id);
      const prior = [previousById.get(fact.answerId), previousByName.get(fact.answerName)]
        .filter(Boolean).sort((a, b) => b.day - a.day)[0];
      if (prior && day - prior.day < 365) {
        throw new Error(`Mystery player ${puzzle.answer.name} repeats before 365 days on ${date}.`);
      }
      if (prior && (fact.clueIds.some(id => prior.clueIds.includes(id))
        || fact.clueNames.some(name => prior.clueNames.includes(name)))) {
        throw new Error(`All five clue players must change for ${puzzle.answer.name} on ${date}.`);
      }
      const fingerprints = [
        JSON.stringify(['id', fact.answerId, [...fact.clueIds].sort()]),
        JSON.stringify(['name', fact.answerName, [...fact.clueNames].sort()]),
      ];
      if (fingerprints.some(fingerprint => usedClueSets.has(fingerprint))) {
        throw new Error(`Five-clue puzzle set reused for ${puzzle.answer.name} on ${date}.`);
      }
      fingerprints.forEach(fingerprint => usedClueSets.add(fingerprint));
      const record = { ...fact, day };
      previousById.set(fact.answerId, record);
      previousByName.set(fact.answerName, record);
      usedVariants.add(puzzle.id);
      perDifficulty[puzzle.difficulty].scheduledDays += 1;
      perDifficulty[puzzle.difficulty].answers.add(fact.answerId);
    }
  }
  for (const [difficulty, stats] of Object.entries(perDifficulty)) {
    if (stats.answers.size < minDistinctAnswersPerDifficulty) {
      throw new Error(`${difficulty} needs at least ${minDistinctAnswersPerDifficulty} distinct mystery players; found ${stats.answers.size}.`);
    }
    perDifficulty[difficulty] = { scheduledDays: stats.scheduledDays, distinctAnswers: stats.answers.size };
  }
  return { firstDate, lastDate, dayCount: dates.length, scheduledPuzzles: usedVariants.size,
    distinctAnswers: previousById.size, perDifficulty };
}

export function newRound(puzzle) {
  checkPuzzle(puzzle);
  return {
    puzzleId: puzzle.id, difficulty: puzzle.difficulty,
    guesses: [], extraRevealed: 0, mapHints: {}, status: 'playing',
  };
}

function checkRound(round, puzzle, requirePlaying = false) {
  checkPuzzle(puzzle);
  if (!round || round.puzzleId !== puzzle.id || round.difficulty !== puzzle.difficulty) {
    throw new Error('Round does not belong to this puzzle.');
  }
  if (!Array.isArray(round.guesses) || !Number.isInteger(round.extraRevealed)
    || round.extraRevealed < 0 || round.extraRevealed > MAX_EXTRA_CLUES
    || !round.mapHints || typeof round.mapHints !== 'object') {
    throw new Error('Invalid round.');
  }
  if (requirePlaying && round.status !== 'playing') throw new Error('This round has ended.');
}

/** Apply the minimum solve award before adding earned map bonuses. */
export function getBasePoints(round) {
  const wrongGuesses = round.guesses.filter(guess => !guess.correct).length;
  let mapBonus = 0;
  const mapCost = Object.values(round.mapHints).reduce((total, hint) => {
    if (!Number.isInteger(hint.penalty) || hint.penalty < 0 || hint.penalty > 20) {
      throw new Error('Invalid saved map penalty.');
    }
    // Older saved rounds have no bonus field; the UI replays their coordinates.
    const bonus = hint.bonus ?? 0;
    if (bonus !== 0 && bonus !== EXACT_MAP_BONUS) throw new Error('Invalid saved map bonus.');
    mapBonus += bonus;
    return total + hint.penalty;
  }, 0);
  return Math.max(10, 100 - wrongGuesses * 10 - round.extraRevealed * 20 - mapCost) + mapBonus;
}

/** Only a solved round contributes to the daily total. */
export function getRoundScore(round) {
  if (round.status !== 'solved') return 0;
  const multiplier = DIFFICULTY_MULTIPLIERS[round.difficulty];
  if (!multiplier) throw new Error('Invalid round difficulty.');
  return multiplier * getBasePoints(round);
}

export function getRevealedClues(round, puzzle) {
  checkRound(round, puzzle);
  return puzzle.clues.slice(0, 3 + round.extraRevealed);
}

/** String names and autocomplete {id,name} choices are both accepted. */
export function guessPlayer(round, puzzle, input) {
  checkRound(round, puzzle, true);
  if (round.guesses.length >= MAX_GUESSES) throw new Error('No player guesses remain.');
  const choice = typeof input === 'string' ? { name: input } : input;
  if (!choice || typeof choice.name !== 'string') throw new Error('Choose a player first.');
  const name = choice.name.trim();
  const normalized = normalizeName(name);
  if (!normalized) throw new Error('Choose a player first.');
  const id = choice.id == null ? normalized : String(choice.id);
  if (round.guesses.some(guess => {
    const previousName = normalizeName(guess.name);
    // Explicit identities distinguish homonyms. A name-only guess still reserves
    // that normalized name, including when it is later selected from autocomplete.
    return guess.id === id || (previousName === normalized
      && (choice.id == null || guess.id === previousName));
  })) {
    throw new Error('You already guessed that player.');
  }
  const answerNames = [puzzle.answer.name, ...(puzzle.answer.aliases ?? [])].map(normalizeName);
  const correct = choice.id != null
    ? puzzle.answer.id != null && String(choice.id) === String(puzzle.answer.id)
    : answerNames.includes(normalized);
  const guesses = [...round.guesses, { id, name, correct }];
  return {
    ...round, guesses,
    status: correct ? 'solved' : guesses.length === MAX_GUESSES ? 'failed' : 'playing',
  };
}

export function revealTeammate(round, puzzle) {
  checkRound(round, puzzle, true);
  if (round.extraRevealed >= MAX_EXTRA_CLUES || 3 + round.extraRevealed >= puzzle.clues.length) {
    throw new Error('All extra teammates have been revealed.');
  }
  return { ...round, extraRevealed: round.extraRevealed + 1 };
}

function coordinate(value) {
  if (!value || typeof value.lat !== 'number' || typeof value.lng !== 'number'
    || !Number.isFinite(value.lat) || !Number.isFinite(value.lng)
    || Math.abs(value.lat) > 90 || Math.abs(value.lng) > 180) {
    throw new Error('Invalid map coordinates.');
  }
  return { lat: value.lat, lng: value.lng };
}

/** Great-circle distance in kilometres, including correct antimeridian handling. */
export function haversine(first, second) {
  const a = coordinate(first);
  const b = coordinate(second);
  const radians = Math.PI / 180;
  const latitudeDelta = (b.lat - a.lat) * radians;
  const longitudeDelta = (b.lng - a.lng) * radians;
  const term = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, term))));
}

/** Fixed global scale. Any distance beyond the free radius costs at least 1. */
export function calculatePenalty(distanceKm) {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm)) throw new Error('Invalid map distance.');
  if (distanceKm <= MAP_FREE_RADIUS_KM) return 0;
  if (distanceKm >= 1500) return 20;
  for (let index = 1; index < MAP_PENALTY_ANCHORS.length; index += 1) {
    const [upperDistance, upperCost] = MAP_PENALTY_ANCHORS[index];
    if (distanceKm <= upperDistance) {
      const [lowerDistance, lowerCost] = MAP_PENALTY_ANCHORS[index - 1];
      const fraction = (distanceKm - lowerDistance) / (upperDistance - lowerDistance);
      return Math.max(1, Math.min(20, Math.round(lowerCost + fraction * (upperCost - lowerCost))));
    }
  }
  return 20;
}

/** A precise pin earns ten base points; the wider free radius incurs no deduction. */
export function calculateMapBonus(distanceKm) {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new Error('Invalid map distance.');
  }
  return distanceKm <= EXACT_MAP_RADIUS_KM ? EXACT_MAP_BONUS : 0;
}

function mapKey(kind, clueIndex) {
  if (kind === 'birthplace' || kind === 'birth') return 'birthplace';
  if (kind !== 'clue' || !Number.isInteger(clueIndex) || clueIndex < 0 || clueIndex >= 5) {
    throw new Error('Invalid map hint.');
  }
  return `clue:${clueIndex}`;
}

/** Targets are source facts. UI should not display these before committing a pin. */
export function getHintTargets(puzzle, kind, clueIndex) {
  checkPuzzle(puzzle);
  const key = mapKey(kind, clueIndex);
  const targets = key === 'birthplace' ? [puzzle.answer.birthplace] : puzzle.clues[clueIndex]?.clubs;
  if (!Array.isArray(targets) || !targets.length) throw new Error('No verified location for this hint.');
  return targets.map(target => ({ ...target, ...coordinate(target) }));
}

/** Commit one pin. result.penalty/bonus/distance/target are ignored: core recomputes all.
 * Birthplace can be used once; each revealed teammate can be used once. A clue
 * with several legitimate shared clubs scores against, and reveals, the nearest.
 */
export function useMapHint(round, puzzle, kind, clueIndex, result) {
  checkRound(round, puzzle, true);
  const key = mapKey(kind, clueIndex);
  if (Object.hasOwn(round.mapHints, key)) throw new Error('This map hint has already been used.');
  if (key !== 'birthplace' && clueIndex >= 3 + round.extraRevealed) {
    throw new Error('Reveal that teammate before using their map hint.');
  }
  const pin = coordinate(result);
  const targets = getHintTargets(puzzle, kind, clueIndex);
  let targetIndex = 0;
  let distanceKm = Infinity;
  targets.forEach((target, index) => {
    const distance = haversine(pin, target);
    if (distance < distanceKm) { distanceKm = distance; targetIndex = index; }
  });
  const hint = {
    ...pin, distanceKm, penalty: calculatePenalty(distanceKm), bonus: calculateMapBonus(distanceKm),
    target: targets[targetIndex], targetIndex,
  };
  return { ...round, mapHints: { ...round.mapHints, [key]: hint } };
}
