import { describe, expect, it } from 'vitest';
import { cleanNames, nameMatcher } from './names';

const marked = (names: string[], sentence: string, chapter = sentence) =>
  nameMatcher(names, chapter)
    .offsets(sentence)
    .map((o) => sentence.slice(o).match(/^[\w'’-]+/)![0]);

describe('cleanNames', () => {
  it('מסיר תארים, שייכות, כפילויות ומה שאינו שם', () => {
    expect(cleanNames(['Mr. James Young', "Della's", 'Della', 'the', 'He', 'coat', 7, 'New York'])).toEqual([
      'James Young',
      'Della',
      'New York',
    ]);
    expect(cleanNames(null)).toEqual([]);
  });
});

describe('nameMatcher', () => {
  it('מסמן שם של כמה מילים וצורת שייכות', () => {
    expect(marked(['New York', 'Della'], "Della's friend left New York.")).toEqual(["Della's", 'New', 'York']);
  });
  it('לא מסמן באות קטנה', () => {
    expect(marked(['Hope'], 'I hope so.')).toEqual([]);
  });
  it('שם שהוא גם מילה רגילה לא מסומן בתחילת משפט', () => {
    const chapter = 'Will you come? I will. Then Will left.';
    expect(marked(['Will'], 'Will you come?', chapter)).toEqual([]);
    expect(marked(['Will'], 'Then Will left.', chapter)).toEqual(['Will']);
  });
});
