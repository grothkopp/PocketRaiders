import { ITEMS } from '../data/items';
import { h } from './dom';
import atlas from '../assets/items.webp';
/** Order of the pictures in the atlas; tools/bake.ts uses the same list. */
export const ICONS = Object.keys(ITEMS); export const COLS = 10;
export const ROWS = Math.ceil(ICONS.length / COLS);
export function itemIcon(id: string, cls = ''): HTMLElement { const i = ICONS.indexOf(id), x = i % COLS, y = Math.floor(i / COLS); return h('i.ic' + (cls ? '.' + cls : ''), { style: `background-image:url(${atlas});background-size:${COLS * 100}% ${ROWS * 100}%;background-position:${(x / (COLS - 1)) * 100}% ${(y / (ROWS - 1)) * 100}%` }); }
