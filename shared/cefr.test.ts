import { describe, expect, it } from 'vitest';
import data from './cefr-words.json';
import { buildLexicon, estimateLevel, isVocabProfile, lookup, OTHER_BAND, unknownPercent, vocabProfile } from './cefr';
import type { Chapter } from './book';

const lex = buildLexicon(data);
const band = (w: string) => lookup(w, lex)?.band;

describe('lookup', () => {
  it('מילים בסיסיות ונטיות רגילות', () => {
    expect(band('the')).toBe(0);
    expect(lookup('houses', lex)?.base).toBe('house');
    expect(lookup('stopped', lex)?.base).toBe('stop');
    expect(lookup('carried', lex)?.base).toBe('carry');
    expect(lookup('making', lex)?.base).toBe('make');
  });
  it('פעלים חריגים וקיצורים', () => {
    expect(lookup('went', lex)?.base).toBe('go');
    expect(lookup('children', lex)?.base).toBe('child');
    expect(lookup("don't", lex)?.base).toBe('do');
    expect(lookup("can't", lex)?.base).toBe('can');
    expect(lookup("I'll", lex)?.base).toBe('i');
  });
  it('מילה שאינה ברשימה', () => {
    expect(lookup('zxqv', lex)).toBeNull();
  });
});

const ch = (...sentences: string[]): Chapter => ({ title: '', paragraphs: [sentences] });

describe('vocabProfile', () => {
  it('שמות לא נספרים, מילים נדירות נספרות כ"לא ברשימה"', () => {
    const p = vocabProfile([ch('Then Alice saw the glimmering zxqv.', 'Mr Darcy went home.')], lex);
    // Alice, Darcy – שמות (לא נספרים); glimmering, zxqv – לא ברשימה
    expect(p.total).toBe(8);
    expect(p.bands[OTHER_BAND]).toBe(2);
    expect(p.top.some(([w]) => w === 'alice' || w === 'darcy')).toBe(false);
    expect(isVocabProfile(p)).toBe(true);
  });
  it('המילים הנפוצות מ-A2 ומעלה נשמרות עם מספר המופעים', () => {
    const p = vocabProfile([ch('The zxqv ate a zxqv.', 'Another zxqv.')], lex);
    expect(p.top[0]).toEqual(['zxqv', OTHER_BAND, 3]);
  });
});

describe('estimateLevel', () => {
  it('הרמה הנמוכה שמכסה 90%', () => {
    expect(estimateLevel([900, 50, 30, 20, 0, 0, 0])).toBe('A1');
    expect(estimateLevel([800, 90, 60, 30, 10, 5, 5])).toBe('B1');
    expect(estimateLevel([500, 100, 100, 100, 50, 50, 100])).toBe('C2');
  });
  it('בלי מספיק טקסט, או רוב המילים לא ברשימה (לא אנגלית) – בלי רמה', () => {
    expect(estimateLevel([50, 0, 0, 0, 0, 0, 0])).toBe('');
    expect(estimateLevel([100, 0, 0, 0, 0, 0, 900])).toBe('');
  });
});

describe('unknownPercent', () => {
  const p = { v: 1, total: 1000, bands: [800, 100, 50, 20, 10, 0, 20], top: [['ardent', 2, 30] as [string, number, number]], level: 'B1' };
  it('לפי הרמה שנבחרה', () => {
    expect(unknownPercent(p, 1, new Set())).toBe(10); // B1 ומעלה + לא ברשימה = 100
    expect(unknownPercent(p, 0, new Set())).toBe(20);
  });
  it('מילים שנלמדו יורדות מהספירה', () => {
    expect(unknownPercent(p, 1, new Set(['ardent']))).toBeCloseTo(7);
    // ברמה B1 המילה כבר מוכרת ממילא – לא יורדת פעמיים
    expect(unknownPercent(p, 2, new Set(['ardent']))).toBe(5);
  });
  it('בלי פרופיל', () => {
    expect(unknownPercent(undefined, 1, new Set())).toBeNull();
  });
});
