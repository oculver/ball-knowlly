import {calendar,getPuzzlesForDay,dataNotes} from '../dist/puzzles.js';
import {validateCalendar} from '../dist/core.js';
const puzzles=Object.keys(calendar.days).sort().flatMap(getPuzzlesForDay);
const stats=validateCalendar(puzzles,calendar,{minDistinctAnswersPerDifficulty:180});
if(stats.dayCount<181)throw new Error('The release must contain at least six months.');
if(Object.values(dataNotes.poolSizes).length!==3 || Object.values(dataNotes.poolSizes).some(n=>n<365))throw new Error('Each difficulty needs a qualified reserve pool of at least365 players.');
if(stats.scheduledPuzzles!==dataNotes.puzzleCount)throw new Error('Published coverage metadata does not match the calendar.');
console.log(JSON.stringify(stats));
