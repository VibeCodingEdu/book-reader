// אחוז המילים הלא מוכרות בספר – לפי הרמה שנבחרה בהגדרות ולפי המילים שכבר נלמדו.

import { CEFR_BANDS, unknownPercent } from '../../shared/cefr';
import type { BookMeta } from '../../shared/book';
import { inflections, type SavedWord } from '../../shared/words';

/** הרמות שאפשר לבחור בהגדרות (C2 = הכול מוכר, ולכן לא מוצע) */
export const KNOWN_LEVELS = CEFR_BANDS.slice(0, 5);

/** כל הצורות של המילים שהגיעו לשלב "כמעט ידועה" (מילה בודדת, לא ביטוי ולא שם) */
export function learnedForms(words: SavedWord[]): Set<string> {
  const out = new Set<string>();
  for (const w of words) {
    if (w.deleted || w.stage !== 'known' || w.unitType !== 'word') continue;
    for (const src of [w.lemma, w.unit]) {
      const t = src.trim();
      if (t && !/\s/.test(t)) for (const f of inflections(t)) out.add(f);
    }
  }
  return out;
}

/** אחוז מעוגל, או null אם לספר אין עדיין פרופיל מילים, או שאין לו רמה (לא באנגלית / קצר מדי) */
export function unknownOf(b: BookMeta, knownLevel: number, learned: Set<string>): number | null {
  if (!b.vocab?.level) return null;
  const p = unknownPercent(b.vocab, knownLevel, learned);
  return p === null ? null : Math.round(p);
}
