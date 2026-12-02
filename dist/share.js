import { DIFFICULTY_MULTIPLIERS, MAX_BASE_POINTS, getRoundScore } from './core.js';

export const GAME_URL = 'https://touchline-daily-ojc.inventiveatoll1.chatgpt.site/';

const LEVELS = ['easy', 'medium', 'hard'];

/** Build one spoiler-free payload for native sharing, copy, email and text. */
export function buildScoreShare(dayKey, rounds) {
  const date = typeof dayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dayKey)
    ? new Date(`${dayKey}T00:00:00Z`) : null;
  if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dayKey) {
    throw new TypeError('A valid challenge date is required.');
  }
  if (!Array.isArray(rounds) || rounds.length !== LEVELS.length) {
    throw new TypeError('All three daily rounds are required.');
  }
  const byDifficulty = new Map();
  for (const round of rounds) {
    if (!round || !LEVELS.includes(round.difficulty) || byDifficulty.has(round.difficulty)
      || !['playing', 'solved', 'failed'].includes(round.status)
      || !Array.isArray(round.guesses) || !round.mapHints || typeof round.mapHints !== 'object') {
      throw new TypeError('Invalid daily round.');
    }
    byDifficulty.set(round.difficulty, round);
  }

  let total = 0;
  let maximum = 0;
  const lines = LEVELS.map(difficulty => {
    const round = byDifficulty.get(difficulty);
    const multiplier = DIFFICULTY_MULTIPLIERS[difficulty];
    const score = getRoundScore(round);
    const roundMaximum = MAX_BASE_POINTS * multiplier;
    total += score;
    maximum += roundMaximum;
    let suffix = '';
    if (round.status === 'failed') suffix = ' (not solved)';
    if (round.status === 'playing') {
      const started = round.guesses.length > 0 || round.extraRevealed > 0 || Object.keys(round.mapHints).length > 0;
      suffix = started ? ' (in progress)' : ' (not started)';
    }
    const label = difficulty[0].toUpperCase() + difficulty.slice(1);
    return `${label} ×${multiplier}: ${score}/${roundMaximum}${suffix}`;
  });
  const title = `Ball Knowlly · ${dayKey}`;
  const totalLabel = rounds.some(round => round.status === 'playing') ? 'Total so far' : 'Total';
  const text = `${title}\n${lines.join('\n')}\n${totalLabel}: ${total}/${maximum}\n\nYour turn: ${GAME_URL}`;
  return { title, text, total, maximum };
}

/** RFC 6068: encode UTF-8 components separately and use CRLF body newlines. */
export function buildEmailHref({ title, text }) {
  const body = text.replace(/\r\n|\r|\n/g, '\r\n');
  return `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

/** Best-effort composer link; recipient-free SMS body support varies by device. */
export function buildSmsHref(text) {
  return `sms:?body=${encodeURIComponent(text)}`;
}
