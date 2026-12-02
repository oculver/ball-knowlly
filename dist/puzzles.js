import bank from './puzzle-bank.js';
import {createPuzzleCatalog} from './puzzle-loader.js';
export const {calendar,getPuzzlesForDay,playerOptions,dataNotes}=createPuzzleCatalog(bank);
