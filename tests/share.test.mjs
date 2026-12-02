import test from 'node:test';
import assert from 'node:assert/strict';
import { newRound, guessPlayer, revealTeammate, useMapHint } from '../dist/core.js';
import { GAME_URL, buildScoreShare, buildEmailHref, buildSmsHref } from '../dist/share.js';

const DAY = '2026-12-02';
const LEVELS = ['easy', 'medium', 'hard'];
const target = { name: 'Secret birthplace', country: 'Secret country', lat: 0, lng: 0 };
const farAway = { lat: 0, lng: 180 };
function puzzle(difficulty) {
  return {
    id: `private-puzzle-${difficulty}`, difficulty,
    answer: { id: `private-answer-${difficulty}`, name: `Secret Answer ${difficulty}`, birthplace: target },
    clues: Array.from({ length: 5 }, (_, i) => ({ id: `private-clue-${i}`, name: `Secret Teammate ${i}`,
      clubs: [{ ...target, name: `Secret Club ${i}`, city: 'Secret City', years: '2000–2002' }] })),
  };
}
const puzzles = LEVELS.map(puzzle);
const untouched = () => puzzles.map(newRound);
const solve = (round, p) => guessPlayer(round, p, p.answer);

test('scorecards show all three earned scores in difficulty order and the public invitation once', () => {
  const rounds = puzzles.map(p => solve(newRound(p), p));
  const result = buildScoreShare(DAY, [rounds[2], rounds[0], rounds[1]]);
  assert.equal(result.title, 'Ball Knowlly · 2026-12-02');
  assert.equal(result.total, 600);
  assert.equal(result.maximum, 840);
  assert.deepEqual(result.text.split('\n').slice(1, 5), [
    'Easy ×1: 100/140', 'Medium ×2: 200/280', 'Hard ×3: 300/420', 'Total: 600/840',
  ]);
  assert.ok(result.text.endsWith(`Your turn: ${GAME_URL}`));
  assert.equal(result.text.split(GAME_URL).length - 1, 1);
});

test('unfinished scorecards distinguish untouched rounds, guesses and hint-only progress without banking points', () => {
  const rounds = untouched();
  rounds[1] = guessPlayer(rounds[1], puzzles[1], 'Secret Wrong Guess');
  rounds[2] = useMapHint(rounds[2], puzzles[2], 'birthplace', undefined, target);
  const result = buildScoreShare(DAY, rounds);
  assert.equal(result.total, 0);
  assert.match(result.text, /Easy ×1: 0\/140 \(not started\)/);
  assert.match(result.text, /Medium ×2: 0\/280 \(in progress\)/);
  assert.match(result.text, /Hard ×3: 0\/420 \(in progress\)/);
  assert.match(result.text, /Total so far: 0\/840/);
  const extraOnly = untouched();
  extraOnly[0] = revealTeammate(extraOnly[0], puzzles[0]);
  assert.match(buildScoreShare(DAY, extraOnly).text, /Easy ×1: 0\/140 \(in progress\)/);
});

test('failed and voluntarily revealed rounds remain zero even with provisional map bonuses', () => {
  const rounds = untouched();
  rounds[0] = solve(rounds[0], puzzles[0]);
  rounds[1] = useMapHint(rounds[1], puzzles[1], 'birthplace', undefined, target);
  for (let i = 0; i < 5; i++) rounds[1] = guessPlayer(rounds[1], puzzles[1], `Secret Miss ${i}`);
  rounds[2] = { ...rounds[2], status: 'failed' };
  const result = buildScoreShare(DAY, rounds);
  assert.equal(result.total, 100);
  assert.match(result.text, /Medium ×2: 0\/280 \(not solved\)/);
  assert.match(result.text, /Hard ×3: 0\/420 \(not solved\)/);
  assert.match(result.text, /Total: 100\/840/);
  assert.doesNotMatch(result.text, /Total so far/);
});

test('shared scores preserve the solve floor before exact bonuses and difficulty multipliers', () => {
  const rounds = puzzles.map(p => {
    let round = revealTeammate(revealTeammate(newRound(p), p), p);
    for (let i = 0; i < 4; i++) round = guessPlayer(round, p, `Secret Miss ${i}`);
    round = useMapHint(round, p, 'birthplace', undefined, target);
    for (let i = 0; i < 5; i++) round = useMapHint(round, p, 'clue', i, farAway);
    return solve(round, p);
  });
  const snapshot = JSON.stringify(rounds);
  const result = buildScoreShare(DAY, rounds);
  assert.equal(result.total, 120);
  assert.match(result.text, /Easy ×1: 20\/140/);
  assert.match(result.text, /Medium ×2: 40\/280/);
  assert.match(result.text, /Hard ×3: 60\/420/);
  assert.equal(JSON.stringify(rounds), snapshot);
  assert.doesNotMatch(result.text + result.title, /Secret|private-|2000|2002/);
});

test('perfect scores share the complete 840-point daily maximum', () => {
  const rounds = puzzles.map(p => {
    let round = useMapHint(newRound(p), p, 'birthplace', undefined, target);
    for (let i = 0; i < 3; i++) round = useMapHint(round, p, 'clue', i, target);
    return solve(round, p);
  });
  const result = buildScoreShare(DAY, rounds);
  assert.equal(result.total, 840);
  assert.match(result.text, /Easy ×1: 140\/140/);
  assert.match(result.text, /Medium ×2: 280\/280/);
  assert.match(result.text, /Hard ×3: 420\/420/);
  assert.match(result.text, /Total: 840\/840/);
});

test('share construction rejects incomplete days, duplicate tiers and invalid dates', () => {
  assert.throws(() => buildScoreShare(DAY, untouched().slice(0, 2)), /three daily rounds/);
  assert.throws(() => buildScoreShare(DAY, [untouched()[0], untouched()[0], untouched()[2]]), /Invalid daily round/);
  assert.throws(() => buildScoreShare('2026-02-30', untouched()), /valid challenge date/);
  assert.throws(() => buildScoreShare('2026-12-02\nSecret Answer', untouched()), /valid challenge date/);
});

test('email and SMS links round-trip Unicode, punctuation and URLs without adding recipients or parameters', () => {
  const title = 'Ball Knowlly · café + 100% & friends?';
  const text = `First line 🟩 & + % # ? =\nSecond\r\nThird\rFourth\n${GAME_URL}?a=1&b=2#play`;
  const email = new URL(buildEmailHref({ title, text }));
  assert.equal(email.protocol, 'mailto:');
  assert.equal(email.pathname, '');
  assert.deepEqual([...email.searchParams.keys()], ['subject', 'body']);
  assert.equal(email.searchParams.get('subject'), title);
  assert.equal(email.searchParams.get('body'), text.replace(/\r\n|\r|\n/g, '\r\n'));
  assert.ok(email.href.includes('%0D%0A'));
  assert.ok(email.href.includes('%20'));
  assert.ok(!email.href.includes('+'));
  const sms = new URL(buildSmsHref(text));
  assert.equal(sms.protocol, 'sms:');
  assert.equal(sms.pathname, '');
  assert.deepEqual([...sms.searchParams.keys()], ['body']);
  assert.equal(sms.searchParams.get('body'), text);
  assert.equal(sms.hash, '');
});
