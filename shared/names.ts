// שמות פרטיים בטקסט הפרק: ניקוי הרשימה שמגיעה מהמנוע, ומציאת מקומם בכל משפט.
// המנוע מחזיר רק רשימת שמות (מיקומים ממודל שפה לא אמינים), וההתאמה נעשית כאן.

import { tokenize } from './tokenize';

export interface NamesResponse {
  names: string[];
  /** false = אין זיהוי בשרת (חסר מפתח / הספר לא באנגלית); לא לשמור במכשיר */
  available: boolean;
}

/** מילים שלא יסומנו לבדן גם אם המנוע החזיר אותן */
const NOT_NAMES = new Set(
  'I A An The He She It We They You His Her Its Our Their My Your Mr Mrs Ms Miss Dr Sir Madam Lady Lord'.split(' '),
);

const stripPossessive = (w: string) => w.replace(/['’]s$/, '');

const wordsOf = (text: string) => tokenize(text).filter((t) => t.word);

export function cleanNames(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    if (typeof item !== 'string' || item.length > 60) continue;
    const words = wordsOf(item).map((t) => stripPossessive(t.text));
    // תואר בתחילת השם ("Mr. Young") לא חלק מהסימון
    while (words.length && NOT_NAMES.has(words[0])) words.shift();
    if (!words.length || !/^[A-ZÀ-Þ]/.test(words[0])) continue;
    if (words.length === 1 && words[0].length < 2) continue;
    out.add(words.join(' '));
  }
  return [...out].slice(0, 400);
}

export interface NameMatcher {
  /** מיקומי המילים (offset) במשפט ששייכות לשם */
  offsets(sentence: string): number[];
}

/**
 * chapterText משמש לזיהוי שמות שהם גם מילה רגילה (Will, Hope): אם המילה מופיעה בפרק
 * באות קטנה, לא מסמנים אותה בתחילת משפט, שם האות הגדולה לא אומרת כלום.
 */
export function nameMatcher(names: string[], chapterText: string): NameMatcher {
  const lower = new Set(wordsOf(chapterText).map((t) => t.text).filter((w) => w === w.toLowerCase()));
  const byFirst = new Map<string, string[][]>();
  for (const name of names) {
    const words = name.split(' ');
    const list = byFirst.get(words[0]) ?? [];
    list.push(words);
    list.sort((a, b) => b.length - a.length); // השם הארוך קודם
    byFirst.set(words[0], list);
  }
  return {
    offsets(sentence) {
      const tokens = wordsOf(sentence);
      const bare = tokens.map((t) => stripPossessive(t.text));
      const out: number[] = [];
      for (let i = 0; i < tokens.length; i++) {
        const hit = byFirst.get(bare[i])?.find((words) => words.every((w, k) => bare[i + k] === w));
        if (!hit) continue;
        if (i === 0 && hit.length === 1 && lower.has(hit[0].toLowerCase())) continue;
        for (let k = 0; k < hit.length; k++) out.push(tokens[i + k].offset);
        i += hit.length - 1;
      }
      return out;
    },
  };
}
