import { ABP } from './abp.js';
import { NRCH } from './nrch.js';
import { Nematic } from './nematic.js';
import { Kuramoto } from './kuramoto.js';
export const MODELS = { mips: ABP, nrch: NRCH, nematic: Nematic, kuramoto: Kuramoto };
export const defaults = (M) => Object.fromEntries(Object.entries(M.params).map(([k, v]) => [k, v.value]));
