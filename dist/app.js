import { playerOptions, getPuzzlesForDay, calendar, dataNotes } from './puzzles.js';
import { getDayKey, getNextReset, selectDailyPuzzles, newRound, getBasePoints, getRoundScore, guessPlayer, revealTeammate, useMapHint, getHintTargets, getRevealedClues, normalizeName, DIFFICULTY_MULTIPLIERS, MAX_BASE_POINTS, EXACT_MAP_RADIUS_KM, MAP_FREE_RADIUS_KM } from './core.js';
import { mountMap } from './map.js';
import { buildScoreShare, buildEmailHref, buildSmsHref } from './share.js';

const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
const titleCase = value => value[0].toUpperCase() + value.slice(1);
const MAX = Object.fromEntries(Object.entries(DIFFICULTY_MULTIPLIERS).map(([difficulty,multiplier]) => [difficulty,MAX_BASE_POINTS*multiplier]));
const DAILY_MAX = Object.values(MAX).reduce((sum,value) => sum+value,0);
const STORAGE_PREFIX = 'touchline:v2:';
let dayKey, daily, rounds, selected = 0, selectedPlayer = null, suggestions = [], suggestionIndex = -1, mapView = null, storageWarned = false;
let resetAt = getNextReset();
let nativeSharePending = false;
const optionsByName = new Map();
const allOptions = new Map();
for (const option of playerOptions) {
  if (!option?.name) continue;
  const id = String(option.id || normalizeName(option.name));
  const existing = allOptions.get(id);
  allOptions.set(id, { id, name:option.name, aliases:[...new Set([...(existing?.aliases || []), ...(option.aliases || [])])] });
}
const choices = [...allOptions.values()].sort((a,b) => a.name.localeCompare(b.name));
for (const option of choices) for (const name of [option.name, ...option.aliases]) {
  const key = normalizeName(name);
  if (!optionsByName.has(key)) optionsByName.set(key, []);
  if (!optionsByName.get(key).some(item => item.id === option.id)) optionsByName.get(key).push(option);
}

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { $('toast').hidden = true; }, 4200);
}

function restoreRound(saved, puzzle) {
  if (!saved || saved.puzzleId !== puzzle.id) return newRound(puzzle);
  try {
    let result = newRound(puzzle);
    for (let i=0; i<Math.min(2, Number(saved.extraRevealed) || 0); i++) result = revealTeammate(result,puzzle);
    for (const [key,hint] of Object.entries(saved.mapHints || {})) {
      if (key === 'birthplace') result = useMapHint(result,puzzle,'birthplace',undefined,hint);
      else if (/^clue:[0-4]$/.test(key)) result = useMapHint(result,puzzle,'clue',Number(key.split(':')[1]),hint);
    }
    for (const guess of (saved.guesses || []).slice(0,5)) {
      const matches=optionsByName.get(normalizeName(guess.name)) || [];
      const migrated=!allOptions.has(String(guess.id)) && matches.length===1 ? matches[0] : guess;
      result = guessPlayer(result,puzzle,migrated);
    }
    if (saved.status === 'failed' && result.status === 'playing') result = { ...result, status:'failed' };
    return result;
  } catch { return newRound(puzzle); }
}

function loadDay(key) {
  dayKey = key;
  resetAt = getNextReset();
  try {
    daily = selectDailyPuzzles(getPuzzlesForDay(key),key,calendar);
    $('schedule-unavailable').hidden=true;
    $('game-layout').hidden=false;
  } catch(error) {
    daily=null;rounds=[];
    $('game-layout').hidden=true;
    $('schedule-unavailable').hidden=false;
    $('schedule-message').textContent=error.code==='SCHEDULE_EXHAUSTED'
      ? `The published challenge calendar runs through ${dataNotes.lastDate}. New puzzles need to be added before this date can be played.`
      : 'There is no published challenge for this date. Check your device’s date, or come back later.';
    console.error('Daily puzzle unavailable:',error.message);
    return;
  }
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_PREFIX + key)); } catch { /* A new day also works without storage. */ }
  rounds = daily.map((puzzle,index) => restoreRound(saved?.rounds?.[index],puzzle));
  selected = Number.isInteger(saved?.selected) && saved.selected >= 0 && saved.selected <= 2 ? saved.selected : 0;
  resetAt = getNextReset();
  selectedPlayer = null;
}

function save() {
  try { localStorage.setItem(STORAGE_PREFIX + dayKey,JSON.stringify({ version:2, dayKey, selected, rounds })); }
  catch {
    if (!storageWarned) { toast('Browser storage is unavailable. Keep this tab open to preserve your progress.'); storageWarned = true; }
  }
}

function checkNewDay() {
  const current = getDayKey();
  if (current === dayKey) return false;
  closeMap();
  for (const id of ['info-dialog','confirm-dialog','share-dialog']) if ($(id).open) $(id).close();
  loadDay(current);
  $('player-input').value = '';
  render();
  if(daily)toast('A new Central Time day. Three fresh mysteries are ready.');
  return true;
}

function clockTick() {
  checkNewDay();
  const seconds = Math.max(0,Math.ceil((resetAt.getTime() - Date.now()) / 1000));
  const hours = Math.floor(seconds/3600), minutes = Math.floor(seconds%3600/60), remaining = seconds%60;
  $('reset-countdown').textContent = [hours,minutes,remaining].map(value => String(value).padStart(2,'0')).join(':');
}

function setRound(next) { rounds[selected] = next; save(); render(); }
function currentPuzzle() { return daily[selected]; }
function currentRound() { return rounds[selected]; }

function render() {
  if(!daily)return;
  const puzzle = currentPuzzle(), round = currentRound(), multiplier = DIFFICULTY_MULTIPLIERS[puzzle.difficulty];
  const ended = round.status !== 'playing';
  const date = new Date(dayKey + 'T12:00:00Z');
  $('edition').textContent = new Intl.DateTimeFormat('en-US',{ timeZone:'America/Chicago', weekday:'long', month:'short', day:'numeric' }).format(date).toUpperCase() + ' · DAILY CHALLENGE';
  $('round-tabs').innerHTML = daily.map((item,index) => `<button type="button" class="round-tab" role="tab" id="tab-${index}" aria-controls="round-panel" aria-selected="${index===selected}" data-round="${index}"><span>${titleCase(item.difficulty)}</span><span class="multiplier">×${DIFFICULTY_MULTIPLIERS[item.difficulty]}</span>${rounds[index].status==='solved'?'<span class="tab-done" aria-label="Solved">✓</span>':rounds[index].status==='failed'?'<span class="tab-done" aria-label="Finished">×</span>':''}</button>`).join('');
  $('round-panel').setAttribute('aria-labelledby','tab-' + selected);
  $('round-caption').textContent = `${puzzle.difficulty.toUpperCase()} · ROUND ${selected+1}`;
  $('round-title').textContent = ended ? (round.status==='solved'?'Connection made.':'One for next time.') : 'Who’s the missing player?';
  $('potential').textContent = round.status==='failed' ? '0' : String(getBasePoints(round)*multiplier);
  $('potential-label').textContent = ended ? 'points earned' : 'score if solved';
  $('base-points').textContent = round.status==='failed' ? 'Round complete' : `${getBasePoints(round)} base ×${multiplier}`;
  const revealed = getRevealedClues(round,puzzle);
  $('clues').innerHTML = revealed.map((clue,index) => {
    const hint = round.mapHints['clue:' + index];
    const initials = clue.name.split(' ').filter(Boolean).map(part => part[0]).slice(0,2).join('');
    const detail = hint ? `${hint.target.name} · ${hint.target.city || ''}` : '';
    return `<div class="clue-row"><span class="clue-avatar" aria-hidden="true">${escape(initials)}</span><div class="clue-info"><strong>${escape(clue.name)}</strong>${detail?`<small>${escape(detail)}</small>`:''}</div><button type="button" class="map-clue-button${hint?' used':''}" data-map="${index}" ${ended&&!hint?'disabled':''} aria-label="${hint?'Review':'Guess'} where the mystery player played with ${escape(clue.name)}">${hint?'View map':'Map hint'}</button></div>`;
  }).join('');
  $('guesses-left').textContent = `${5-round.guesses.length} ${5-round.guesses.length===1?'guess':'guesses'} left`;
  $('guess-section').hidden = ended;
  $('hint-section').hidden = ended;
  $('give-up').hidden = ended;
  $('guess-history').innerHTML = round.guesses.map(guess => `<div class="guess-entry${guess.correct?' correct':''}"><span>${escape(guess.name)}</span><span>${guess.correct?'✓ Correct':'Not this player · −10 base'}</span></div>`).join('');
  const birthHint = round.mapHints.birthplace;
  $('birthplace-hint').innerHTML = `<span class="hint-icon" aria-hidden="true">◎</span><span><strong>${birthHint?'Birthplace revealed':'Birthplace'}</strong><small>${birthHint?escape(birthHint.target.name + ', ' + birthHint.target.country):'Pin where they were born'}</small></span><b>${birthHint?'View':'+10 / −20'}</b>`;
  const allExtra = round.extraRevealed >= 2 || revealed.length >= puzzle.clues.length;
  $('extra-teammate').disabled = allExtra;
  $('extra-teammate').innerHTML = `<span class="hint-icon" aria-hidden="true">＋</span><span><strong>${allExtra?'All five revealed':round.extraRevealed===1?'Fifth teammate':'Fourth teammate'}</strong><small>${allExtra?'Every connection is in play':'Another piece of the puzzle'}</small></span><b>${allExtra?'✓':'−20'}</b>`;
  const bonusTotal = Object.values(round.mapHints).reduce((sum,hint)=>sum+(hint.bonus || 0),0);
  $('floor-note').hidden = getBasePoints(round) - bonusTotal > 10;
  $('round-bottom-note').textContent = ended ? 'Your result is saved. Try another daily mystery.' : `Exact pins earn +${10*multiplier} before you solve. A correct solve earns at least ${10*multiplier}.`;
  $('answer-panel').hidden = !ended;
  if (ended) renderAnswer(puzzle,round);
  renderScore();
}

function safeSource(url) { try { const parsed = new URL(url); return parsed.protocol === 'https:' ? escape(parsed.href) : null; } catch { return null; } }
function renderAnswer(puzzle,round) {
  const solved = round.status === 'solved';
  const sources = [...new Set(puzzle.answer.sources || [])].map(safeSource).filter(Boolean);
  const nextIndex = rounds.findIndex((item,index) => index!==selected && item.status==='playing');
  $('answer-panel').className = 'answer-panel' + (solved?'':' failed');
  $('answer-panel').innerHTML = `<p class="eyebrow">${solved?'YOU FOUND THE CONNECTION':'THE MYSTERY PLAYER WAS'}</p><h3>${escape(puzzle.answer.name)}</h3><p class="result-points">${getRoundScore(round)} / ${MAX[puzzle.difficulty]} points</p><p class="birth-answer">Born in <strong>${escape(puzzle.answer.birthplace.name)}, ${escape(puzzle.answer.birthplace.country)}</strong>.</p><div class="connection-list">${puzzle.clues.map(clue => `<div><strong>${escape(clue.name)}</strong>${clue.clubs.map(club => `${escape(club.name)} · ${escape(club.city)}${club.years?' · '+escape(club.years):''}`).join('<br>')}</div>`).join('')}</div>${sources.length?`<p class="sources">Verify the career: ${sources.map((url,i)=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${i===0?'Player biography':'Source '+(i+1)}</a>`).join(' · ')}</p>`:''}${nextIndex>=0?`<button type="button" class="button primary" data-round="${nextIndex}">Play ${daily[nextIndex].difficulty}</button>`:''}`;
  if (round.mapHints.birthplace) $('answer-panel').insertAdjacentHTML('beforeend','<button type="button" class="button secondary" data-birth-review="true">View birthplace map</button>');
}

function renderScore() {
  const total = rounds.reduce((sum,round) => sum + getRoundScore(round),0);
  const completed = rounds.filter(round => round.status !== 'playing').length;
  const solved = rounds.filter(round => round.status === 'solved').length;
  $('daily-score').textContent = total;
  $('daily-maximum').textContent = '/ ' + DAILY_MAX;
  $('daily-status').textContent = completed===3 ? `${solved} of 3 mysteries solved. See you tomorrow.` : completed ? `${completed} of 3 rounds complete. Keep connecting.` : 'Three chances to make your mark.';
  $('score-breakdown').innerHTML = daily.map((puzzle,index) => {
    const round=rounds[index], ended=round.status!=='playing';
    return `<div class="score-line${round.status==='solved'?' finished':round.status==='failed'?' failed':''}"><span><i class="round-mark" aria-hidden="true">${round.status==='solved'?'✓':round.status==='failed'?'×':'·'}</i>${titleCase(puzzle.difficulty)} <small>×${DIFFICULTY_MULTIPLIERS[puzzle.difficulty]}</small></span><strong>${ended?getRoundScore(round):'—'}</strong></div>`;
  }).join('');
}

function switchRound(index) {
  if (!Number.isInteger(index) || index<0 || index>2) return;
  closeMap();
  selected=index; selectedPlayer=null;
  $('player-input').value=''; $('guess-feedback').textContent='';
  closeSuggestions(); save(); render();
}

function closeSuggestions() { suggestions=[]; suggestionIndex=-1; $('suggestions').hidden=true; $('player-input').setAttribute('aria-expanded','false'); $('player-input').removeAttribute('aria-activedescendant'); }
function chooseSuggestion(index) {
  const choice=suggestions[index];
  if (!choice) return;
  selectedPlayer=choice;
  $('player-input').value=choice.name;
  closeSuggestions(); $('player-input').focus();
}
function renderSuggestions() {
  $('suggestions').hidden=false;
  $('player-input').setAttribute('aria-expanded','true');
  $('suggestions').innerHTML = suggestions.length ? suggestions.map((choice,index)=>`<button type="button" class="suggestion" id="option-${index}" role="option" aria-selected="${index===suggestionIndex}" data-option="${index}">${escape(choice.name)}</button>`).join('') : '<p class="no-results">No match in the player list. Try a surname.</p>';
  if(suggestionIndex>=0) { $('player-input').setAttribute('aria-activedescendant','option-'+suggestionIndex); $('option-'+suggestionIndex)?.scrollIntoView({block:'nearest'}); }
}

$('player-input').addEventListener('input',()=>{
  selectedPlayer=null; $('guess-feedback').textContent='';
  const query=normalizeName($('player-input').value);
  if(query.length<2){closeSuggestions();return;}
  suggestions=choices.filter(choice=>[choice.name,...choice.aliases].some(name=>normalizeName(name).includes(query))).slice(0,8);
  suggestionIndex=-1; renderSuggestions();
});
$('player-input').addEventListener('keydown',event=>{
  if(event.key==='Escape'){closeSuggestions();return;}
  if($('suggestions').hidden || !suggestions.length)return;
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault(); suggestionIndex=(suggestionIndex+(event.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length;renderSuggestions();
  } else if(event.key==='Enter' && suggestionIndex>=0){event.preventDefault();chooseSuggestion(suggestionIndex);}
});
$('suggestions').addEventListener('mousedown',event=>event.preventDefault());
$('suggestions').addEventListener('click',event=>{const item=event.target.closest('[data-option]');if(item)chooseSuggestion(Number(item.dataset.option));});
document.addEventListener('click',event=>{if(!event.target.closest('.search-box'))closeSuggestions();});
$('guess-form').addEventListener('submit',event=>{
  event.preventDefault();
  if(checkNewDay())return;
  const exact=optionsByName.get(normalizeName($('player-input').value)) || [];
  const choice=selectedPlayer || (exact.length===1?exact[0]:null);
  if(!choice){$('guess-feedback').textContent='Choose a player from the suggestions. No guess has been used.';return;}
  try {
    const next=guessPlayer(currentRound(),currentPuzzle(),choice);
    $('player-input').value=''; selectedPlayer=null; closeSuggestions(); $('guess-feedback').textContent='';
    setRound(next);
    if(next.status==='playing')$('player-input').focus();
    else $('answer-panel').scrollIntoView({block:'nearest',behavior:'smooth'});
  } catch(error){$('guess-feedback').textContent=error.message;}
});

function closeMap() {
  if(mapView){mapView.destroy();mapView=null;}
  if($('map-dialog').open)$('map-dialog').close();
}
function openMap(kind,clueIndex) {
  if(checkNewDay())return;
  const puzzle=currentPuzzle(), round=currentRound(), capturedDay=dayKey, capturedIndex=selected;
  const key=kind==='birthplace'?'birthplace':'clue:'+clueIndex;
  if(round.status!=='playing'&&!round.mapHints[key])return;
  closeMap();
  const birth=kind==='birthplace';
  $('map-kicker').textContent=birth?'BIRTHPLACE HINT':`${puzzle.clues[clueIndex].name.toUpperCase()} CONNECTION`;
  $('map-dialog-title').textContent=birth?'Where were they born?':'Where did they play together?';
  $('map-context').textContent=birth?'Place a pin at the mystery player’s birth town or city.':'Place a pin at a shared club’s home city, or the capital of a country they both played for. Every verified shared team counts.';
  const multiplier=DIFFICULTY_MULTIPLIERS[puzzle.difficulty];
  $('map-multiplier').textContent=`Within ${EXACT_MAP_RADIUS_KM} km earns +${10*multiplier} points on ${puzzle.difficulty} (×${multiplier}). Bonuses count when you solve the player. Closing before confirmation is free.`;
  $('map-dialog').showModal();
  const targets=getHintTargets(puzzle,kind,clueIndex).map(target=>({...target,label:birth?`${target.name}, ${target.country}`:`${target.name} · ${target.city}`}));
  mapView=mountMap($('map-container'),{
    targets, multiplier, locationType:birth?'birthplace':'club', initialResult:round.mapHints[key] || null,
    onCancel:closeMap,
    onConfirm:result=>{
      if(checkNewDay()||dayKey!==capturedDay||selected!==capturedIndex)return;
      try{setRound(useMapHint(currentRound(),puzzle,kind,clueIndex,result));}
      catch(error){toast(error.message);}
    }
  });
}
$('close-map').addEventListener('click',closeMap);
$('return-to-game').addEventListener('click',closeMap);
$('map-dialog').addEventListener('cancel',()=>{mapView?.destroy();mapView=null;});
$('birthplace-hint').addEventListener('click',()=>openMap('birthplace'));
$('clues').addEventListener('click',event=>{const button=event.target.closest('[data-map]');if(button&&!button.disabled)openMap('clue',Number(button.dataset.map));});
$('extra-teammate').addEventListener('click',()=>{
  if(checkNewDay())return;
  try{setRound(revealTeammate(currentRound(),currentPuzzle()));}catch(error){toast(error.message);}
});
document.addEventListener('click',event=>{
  const tab=event.target.closest('[data-round]');if(tab)switchRound(Number(tab.dataset.round));
  if(event.target.closest('[data-birth-review]'))openMap('birthplace');
});
$('round-tabs').addEventListener('keydown',event=>{
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    event.preventDefault();switchRound((selected+(event.key==='ArrowRight'?1:2))%3);$('tab-'+selected).focus();
  }
});
$('give-up').addEventListener('click',()=>{if(!checkNewDay())$('confirm-dialog').showModal();});
$('keep-playing').addEventListener('click',()=>$('confirm-dialog').close());
$('confirm-reveal').addEventListener('click',()=>{
  $('confirm-dialog').close();if(checkNewDay())return;
  if(currentRound().status!=='playing')return;
  setRound({...currentRound(),status:'failed'});
});

function currentShare() {
  if(checkNewDay() || !daily)return null;
  const payload=buildScoreShare(dayKey,rounds);
  $('share-text').value=payload.text;
  $('share-email').href=buildEmailHref(payload);
  $('share-sms').href=buildSmsHref(payload.text);
  return payload;
}
function shareScore() {
  if(!currentShare())return;
  $('share-status').textContent='';
  $('share-native').hidden=typeof navigator.share!=='function';
  if(!$('share-dialog').open)$('share-dialog').showModal();
}
$('share-score').addEventListener('click',shareScore);
$('close-share').addEventListener('click',()=>$('share-dialog').close());
$('share-copy').addEventListener('click',async()=>{
  const payload=currentShare();if(!payload)return;
  const sharedDay=dayKey;
  try {
    await navigator.clipboard.writeText(payload.text);
    if($('share-dialog').open && getDayKey()===sharedDay)$('share-status').textContent='Score copied. Paste it into a message to a friend.';
  } catch {
    if(!$('share-dialog').open || getDayKey()!==sharedDay)return;
    $('share-text').focus();$('share-text').select();
    $('share-status').textContent='Select and copy the scorecard, then paste it into your message.';
  }
});
async function shareWithApps() {
  if(nativeSharePending)return;
  const payload=currentShare();if(!payload)return;
  if(typeof navigator.share!=='function')return;
  const sharedDay=dayKey;
  nativeSharePending=true;$('share-native').disabled=true;$('share-status').textContent='';
  try {
    // Call directly in the click gesture; the OS chooses the available targets.
    await navigator.share({title:payload.title,text:payload.text});
  } catch(error) {
    if(error?.name!=='AbortError' && $('share-dialog').open && getDayKey()===sharedDay)$('share-status').textContent='Use Email or Copy score to send this scorecard.';
  } finally {
    nativeSharePending=false;$('share-native').disabled=false;
  }
}
$('share-native').addEventListener('click',shareWithApps);
$('share-email').addEventListener('click',event=>{
  if(!currentShare())event.preventDefault();
});
$('share-sms').addEventListener('click',event=>{
  if(!currentShare()){event.preventDefault();return;}
  // Apple SMS links do not reliably prefill a body. Its native sheet carries the full scorecard.
  const appleMobile=/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints>1);
  if(appleMobile && typeof navigator.share==='function'){
    event.preventDefault();shareWithApps();
  } else {
    $('share-status').textContent='If your message opens empty, use Copy score and paste it into the message.';
  }
});

function showInfo() {
  $('info-title').textContent='The rules of the game';
  const reserveTotal=Object.values(dataNotes.poolSizes).reduce((sum,count)=>sum+count,0);
  $('info-content').innerHTML=`<p>Find three mystery footballers each day: <strong>easy ×1, medium ×2, hard ×3</strong>. You have five player guesses for each, and can play them in any order.</p>
  <h3>Follow the connections</h3><p>Start with three teammates, from club or international football. Work out the player whose career connects them. Search for a player and submit your guess. Spelling and accents aren’t the challenge.</p><p>Easy features established players. Medium leans toward cult heroes and supporting players at big clubs. Hard draws on forgotten loans, brief overlaps and unexpected career stops.</p>
  <h3>Spend points on information</h3><table><thead><tr><th>Action</th><th>Base cost</th></tr></thead><tbody><tr><td>Incorrect player guess</td><td>10</td></tr><tr><td>Reveal fourth teammate</td><td>20</td></tr><tr><td>Reveal fifth teammate</td><td>20</td></tr><tr><td>Map a shared team</td><td>0–20</td></tr><tr><td>Map the birthplace</td><td>0–20</td></tr></tbody></table>
  <p>Each revealed teammate gets one map attempt. You also get one birthplace attempt. Opening or cancelling a map is free; confirming applies the score change and reveals the location. Play any maps you want before solving the player: solving ends the round and locks its score. Revisiting a revealed map is free and cannot earn another bonus. There is no nationality reveal.</p>
  <h3>Pin it precisely</h3><p>Place the pin at a shared club’s home city or the mystery player’s birth town. For international teammates, pin the capital city of the country they played for together. If a pair shared several teams, your nearest valid location counts. The location is revealed even if your pin is far away.</p><table><thead><tr><th>Distance</th><th>Base score change</th></tr></thead><tbody><tr><td>Within ${EXACT_MAP_RADIUS_KM} km · exact</td><td>+10</td></tr><tr><td>Over ${EXACT_MAP_RADIUS_KM} km, within ${MAP_FREE_RADIUS_KM} km</td><td>0</td></tr><tr><td>100 km</td><td>−3</td></tr><tr><td>300 km</td><td>−8</td></tr><tr><td>750 km</td><td>−14</td></tr><tr><td>1,500 km or more</td><td>−20</td></tr></tbody></table><p>Costs increase gradually beyond ${MAP_FREE_RADIUS_KM} km. The same scale applies everywhere. “Exact” allows a ${EXACT_MAP_RADIUS_KM} km radius around the town or city center. Zoom in for accurate placement.</p>
  <h3>Every solve counts</h3><p>Start with 100 base points. Subtract costs, protect a minimum of 10 base points, then add any exact-pin bonuses. Finally apply the difficulty multiplier, including to bonuses: an exact pin earns <strong>+10 on easy, +20 on medium and +30 on hard</strong>. An unsolved or revealed answer earns 0.</p><p>The maximum is <strong>140 + 280 + 420 = ${DAILY_MAX}</strong> daily: solve each player on the first guess and pinpoint the initial three connections and birthplace. Extra teammates still cost 20 base points each; their maps can each earn a 10-base-point bonus.</p>
  <h3>A new matchday at midnight</h3><p>The daily challenge refreshes at <strong>12:00 am America/Chicago</strong>, following Central Standard and Daylight Time. Everyone sees the same dated challenge. Progress stays in this browser, including after refresh.</p>
  <h3>Fresh connections</h3><p>The reserve pool contains <strong>${reserveTotal.toLocaleString()} eligible mystery players</strong>, with the same difficulty standards.</p><p>The published calendar contains <strong>${dataNotes.playerCount.toLocaleString()} mystery players</strong> and ${dataNotes.puzzleCount.toLocaleString()} different puzzles, scheduled through <strong>${dataNotes.lastDate}</strong>. A mystery player cannot return within 365 days. On return, all five teammate clues differ from their previous appearance; a complete five-clue puzzle is never reused in this schedule.</p><h3>The football records</h3><p>Difficulty follows the same standards across the expanded pool. Career records come from sourced Wikipedia biographies and Wikidata places. Clues require documented overlapping senior club careers, with loan-away periods excluded, or overlapping senior national-team careers with caps for both players. They do not imply a verified shared match appearance. Youth, Olympic and coach/player links are excluded.</p><p>Initial clue combinations are checked for alternative answers within the sourced database. The database cannot establish uniqueness against every footballer ever. Sources appear after each answer. Wikipedia contributors, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a> where applicable; <a href="https://www.wikidata.org/wiki/Wikidata:Licensing" target="_blank" rel="noopener noreferrer">Wikidata structured data</a> is CC0. Map geometry is <a href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noopener noreferrer">Natural Earth</a>, through world-atlas.</p>`;
  $('info-dialog').showModal();
}
$('how-to').addEventListener('click',showInfo);
$('about-data').addEventListener('click',showInfo);
$('close-info').addEventListener('click',()=>$('info-dialog').close());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)clockTick();});
window.addEventListener('focus',clockTick);
window.addEventListener('storage',event=>{if(event.key===STORAGE_PREFIX+dayKey){closeMap();for(const id of ['confirm-dialog','share-dialog'])if($(id).open)$(id).close();loadDay(dayKey);render();}});

loadDay(getDayKey());
render();
clockTick();
setInterval(clockTick,1000);
