// סינון ומיון "הספרים שלי": רמה, אורך ומצב קריאה. פונקציות טהורות – הנתונים מבחוץ.

import type { BookMeta } from '../../shared/book';
import { bookLevel, levelMatches, levelRank } from './levels';

export type MySort = 'recent' | 'opened' | 'title' | 'level' | 'unknown' | 'length';
export type LengthBucket = '' | 'short' | 'medium' | 'long';
export type ReadState = '' | 'unread' | 'reading' | 'done';

export interface ShelfFilter {
  level: string; // '' = הכול, אחרת A1..C2
  length: LengthBucket;
  state: ReadState;
}

export const EMPTY_FILTER: ShelfFilter = { level: '', length: '', state: '' };

/** גבולות האורך במילים: ספר מדורג טיפוסי 5–25 אלף, רומן מלא 60 אלף ומעלה */
export const SHORT_MAX = 20_000;
export const LONG_MIN = 60_000;
/** מאחוז זה ומעלה הספר נחשב "נקרא" (הפרק האחרון לפעמים נגמר בנספחים) */
export const DONE_PERCENT = 97;

export function lengthBucket(words: number): Exclude<LengthBucket, ''> {
  if (words < SHORT_MAX) return 'short';
  if (words >= LONG_MIN) return 'long';
  return 'medium';
}

/** מצב קריאה לפי אחוז שנקרא (null = לא נפתח במכשיר הזה) */
export function readState(percent: number | null): Exclude<ReadState, ''> {
  if (!percent) return 'unread';
  if (percent >= DONE_PERCENT) return 'done';
  return 'reading';
}

export interface ShelfInfo {
  percent: (id: string) => number | null;
  lastOpened: (id: string) => number;
  /** אחוז המילים הלא מוכרות (null = עוד לא חושב) */
  unknown?: (b: BookMeta) => number | null;
}

export function filterAndSort(books: BookMeta[], f: ShelfFilter, sort: MySort, info: ShelfInfo): BookMeta[] {
  const list = books.filter(
    (b) =>
      (!f.level || levelMatches(bookLevel(b).level, new Set([f.level]))) &&
      (!f.length || lengthBucket(b.wordCount) === f.length) &&
      (!f.state || readState(info.percent(b.id)) === f.state),
  );
  // השרת מחזיר מהחדש לישן, ולכן 'recent' משאיר את הסדר כמו שהוא
  if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
  if (sort === 'level') list.sort((a, b) => levelRank(bookLevel(a).level) - levelRank(bookLevel(b).level));
  if (sort === 'unknown') {
    // ספר שעוד לא חושב – בסוף
    const u = (b: BookMeta) => info.unknown?.(b) ?? Infinity;
    list.sort((a, b) => u(a) - u(b));
  }
  if (sort === 'length') list.sort((a, b) => a.wordCount - b.wordCount);
  if (sort === 'opened') list.sort((a, b) => info.lastOpened(b.id) - info.lastOpened(a.id));
  return list;
}

export function isFiltering(f: ShelfFilter): boolean {
  return !!(f.level || f.length || f.state);
}
