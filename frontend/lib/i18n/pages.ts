import type { Triplet } from './core';
import { P1 } from './pages1';
import { P2 } from './pages2';
import { P3 } from './pages3';
import { P4 } from './pages4';
import { OS1 } from './os1';
import { OS2 } from './os2';
import { OS3 } from './os3';
import { OS4 } from './os4';
import { OS5 } from './os5';
import { OS6 } from './os6';
import { OS7 } from './os7';
import { OS8 } from './os8';
import { OS9 } from './os9';
import { OS10 } from './os10';

export const PAGES: Record<string, Triplet> = { ...P1, ...P2, ...P3, ...P4, ...OS1, ...OS2, ...OS3, ...OS4, ...OS5, ...OS6, ...OS7, ...OS8, ...OS9, ...OS10 };
