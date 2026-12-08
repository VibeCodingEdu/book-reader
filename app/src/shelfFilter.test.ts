import { describe, expect, it } from 'vitest';
import type { BookMeta } from '../../shared/book';
import { EMPTY_FILTER, filterAndSort, lengthBucket, readState } from './shelfFilter';

const book = (id: string, wordCount: number, level?: string): BookMeta => ({
  id,
  lang: 'en',
  title: id,
  author: '',
  source: 'upload',
  level,
  chapterCount: 1,
  wordCount,
  chapterTitles: [''],
});

const books = [book('c-long', 90_000, 'B2'), book('a-short', 8_000, 'A2/B1'), book('b-mid', 30_000)];
const pct: Record<string, number> = { 'a-short': 100, 'b-mid': 40 };
const opened: Record<string, number> = { 'b-mid': 5, 'c-long': 9 };
const info = { percent: (id: string) => pct[id] ?? null, lastOpened: (id: string) => opened[id] ?? 0 };
const ids = (l: BookMeta[]) => l.map((b) => b.id);

describe('lengthBucket / readState', () => {
  it('גבולות', () => {
    expect(lengthBucket(19_999)).toBe('short');
    expect(lengthBucket(20_000)).toBe('medium');
    expect(lengthBucket(60_000)).toBe('long');
    expect(readState(null)).toBe('unread');
    expect(readState(0)).toBe('unread');
    expect(readState(50)).toBe('reading');
    expect(readState(97)).toBe('done');
  });
});

describe('filterAndSort', () => {
  it('בלי סינון, "נוסף לאחרונה" שומר את סדר השרת', () => {
    expect(ids(filterAndSort(books, EMPTY_FILTER, 'recent', info))).toEqual(['c-long', 'a-short', 'b-mid']);
  });
  it('מיון לפי אורך ולפי פתיחה אחרונה', () => {
    expect(ids(filterAndSort(books, EMPTY_FILTER, 'length', info))).toEqual(['a-short', 'b-mid', 'c-long']);
    expect(ids(filterAndSort(books, EMPTY_FILTER, 'opened', info))).toEqual(['c-long', 'b-mid', 'a-short']);
  });
  it('סינון לפי רמה (כולל רמת ביניים), אורך ומצב', () => {
    expect(ids(filterAndSort(books, { ...EMPTY_FILTER, level: 'B1' }, 'recent', info))).toEqual(['a-short']);
    expect(ids(filterAndSort(books, { ...EMPTY_FILTER, length: 'long' }, 'recent', info))).toEqual(['c-long']);
    expect(ids(filterAndSort(books, { ...EMPTY_FILTER, state: 'done' }, 'recent', info))).toEqual(['a-short']);
    expect(ids(filterAndSort(books, { ...EMPTY_FILTER, state: 'unread' }, 'recent', info))).toEqual(['c-long']);
  });
});
