import { describe, expect, it } from 'vitest';
import { addSegment, formatDuration, measuredWpm, timeLeftLabel, wordsBefore } from './pace';

const MIN = 60_000;
const zero = { words: 0, ms: 0 };

describe('addSegment', () => {
  it('סופר דף בקצב סביר', () => {
    expect(addSegment(zero, { t: 0, words: 1000 }, { t: 2 * MIN, words: 1300 })).toEqual({ words: 300, ms: 2 * MIN });
  });
  it('מתעלם מהפסקה, מקפיצה ומחזרה אחורה', () => {
    expect(addSegment(zero, { t: 0, words: 0 }, { t: 30 * MIN, words: 300 })).toEqual(zero); // 10 מילים לדקה
    expect(addSegment(zero, { t: 0, words: 0 }, { t: MIN, words: 5000 })).toEqual(zero); // קפיצה
    expect(addSegment(zero, { t: 0, words: 500 }, { t: MIN, words: 200 })).toEqual(zero); // אחורה
  });
  it('מקטין מדידות ישנות מעל 10 שעות ושומר על הקצב', () => {
    const big = { words: 150 * 600, ms: 600 * MIN };
    const after = addSegment(big, { t: 0, words: 0 }, { t: 2 * MIN, words: 300 });
    expect(after.ms).toBe(600 * MIN);
    expect(measuredWpm(after)).toBeCloseTo(150, 0);
  });
});

describe('measuredWpm', () => {
  it('צריך לפחות 5 דקות מדודות', () => {
    expect(measuredWpm({ words: 400, ms: 4 * MIN })).toBeNull();
    expect(measuredWpm({ words: 1000, ms: 5 * MIN })).toBe(200);
  });
});

describe('wordsBefore', () => {
  it('מילים מתחילת הספר', () => {
    expect(wordsBefore([100, 200, 300], 2, 0.5)).toBe(450);
    expect(wordsBefore(undefined, 0, 0)).toBeNull();
    expect(wordsBefore([100], 3, 0)).toBeNull();
  });
});

describe('formatDuration', () => {
  it('ניסוח בעברית', () => {
    expect(formatDuration(0.5)).toBe('פחות מדקה');
    expect(formatDuration(1)).toBe('כדקה');
    expect(formatDuration(7)).toBe('כ-7 דקות');
    expect(formatDuration(23)).toBe('כ-25 דקות');
    expect(formatDuration(60)).toBe('כשעה');
    expect(formatDuration(95)).toBe('כשעה וחצי');
    expect(formatDuration(125)).toBe('כשעתיים');
    expect(formatDuration(150)).toBe('כשעתיים וחצי');
    expect(formatDuration(200)).toBe('כ-3.5 שעות');
    expect(formatDuration(240)).toBe('כ-4 שעות');
    expect(formatDuration(700)).toBe('כ-12 שעות');
  });
  it('זמן שנשאר לפי אחוז', () => {
    expect(timeLeftLabel(30_000, 50, 150)).toBe('כשעה וחצי');
    expect(timeLeftLabel(30_000, null, 150)).toBe('כ-3.5 שעות');
  });
});
