// רמת קושי של ספר לפי רשימות המילים של CEFR-J ו-Octanove (ראו scripts/cefr/build_cefr.py).
//
// בזמן הייבוא השרת עובר על כל הטקסט ובונה "פרופיל מילים" קטן שנשמר בפרטי הספר:
//   * כמה מופעים של מילים יש בכל רמה (A1..C2, ועוד "לא ברשימה");
//   * המילים הנפוצות בספר מרמה A2 ומעלה, עם מספר המופעים – כדי שהאפליקציה תוכל להוריד
//     מהספירה מילים שהקורא כבר למד.
// שמות (מילה באות גדולה שאינה ברשימה) לא נספרים בכלל.
//
// מהפרופיל מחושבים:
//   * רמה משוערת: הרמה הנמוכה ביותר שמילותיה (וכל הרמות שמתחתיה) מכסות 90% מהטקסט
//     (כויל מול הרמות שבקטלוג: Peter Rabbit = A2, Velveteen Rabbit = A2–B1, Gift of the Magi = B1;
//     ב-95% כולם יצאו B2 ומעלה, כי בספרי ילדים יש הרבה מילים נדירות שאינן ברשימה);
//   * אחוז מילים לא מוכרות: לפי הרמה שהקורא בחר, פחות המילים שלמד (במכשיר).

import type { Chapter } from './book';

export const CEFR_BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
/** מקום "לא ברשימה" במערך הספירות (אחרי C2) */
export const OTHER_BAND = CEFR_BANDS.length;
/** מעלים כשמשתנה אופן החישוב, כדי שספרים קיימים יחושבו מחדש */
export const VOCAB_VERSION = 1;
/** כמה מילים נפוצות (A2 ומעלה) נשמרות לכל ספר */
export const TOP_WORDS = 200;
/** אחוז הכיסוי שממנו טקסט נחשב "בר קריאה" ברמה מסוימת (ראו הכיול למעלה) */
export const COVERAGE = 0.9;
/** מעל אחוז כזה של מילים שאינן ברשימה – כנראה הטקסט לא באנגלית, ולא נותנים רמה */
export const MAX_OTHER = 0.25;
/** פחות מזה – אין מספיק טקסט להערכה */
export const MIN_WORDS = 100;

export interface VocabProfile {
  v: number;
  /** מספר המילים שנספרו (בלי שמות ומספרים) */
  total: number;
  /** מופעים בכל רמה: A1, A2, B1, B2, C1, C2, לא ברשימה */
  bands: number[];
  /** המילים הנפוצות מ-A2 ומעלה: [מילה, רמה, מופעים], מהנפוצה לפחות נפוצה */
  top: [string, number, number][];
  /** רמה משוערת, למשל "B1" */
  level: string;
}

/** רשימת המילים: צורת בסיס → מספר הרמה (0 = A1) */
export type Lexicon = Map<string, number>;

/** בונה את המילון מהקובץ shared/cefr-words.json */
export function buildLexicon(data: { bands: Record<string, string> }): Lexicon {
  const lex: Lexicon = new Map();
  CEFR_BANDS.forEach((b, i) => {
    for (const w of (data.bands[b] ?? '').split(/\s+/)) if (w && !lex.has(w)) lex.set(w, i);
  });
  return lex;
}

// פעלים חריגים נפוצים: צורה → צורת בסיס
const IRREGULAR: Record<string, string> = Object.fromEntries(
  `be:was,were,been,am,is,are|have:has,had|do:does,did,done|go:went,gone|say:said|get:got,gotten|make:made|know:knew,known|
think:thought|take:took,taken|see:saw,seen|come:came|give:gave,given|find:found|tell:told|become:became|leave:left|
feel:felt|bring:brought|begin:began,begun|keep:kept|hold:held|write:wrote,written|stand:stood|hear:heard|mean:meant|
meet:met|run:ran|pay:paid|sit:sat|speak:spoke,spoken|lie:lay,lain|lead:led|grow:grew,grown|lose:lost|fall:fell,fallen|
send:sent|build:built|understand:understood|draw:drew,drawn|break:broke,broken|spend:spent|rise:rose,risen|
drive:drove,driven|buy:bought|wear:wore,worn|choose:chose,chosen|seek:sought|throw:threw,thrown|catch:caught|
deal:dealt|win:won|forget:forgot,forgotten|sell:sold|fight:fought|teach:taught|eat:ate,eaten|sing:sang,sung|
drink:drank,drunk|swim:swam,swum|fly:flew,flown|ride:rode,ridden|shake:shook,shaken|steal:stole,stolen|
hide:hid,hidden|bite:bit,bitten|tear:tore,torn|freeze:froze,frozen|wake:woke,woken|sleep:slept|sweep:swept|
weep:wept|creep:crept|kneel:knelt|bend:bent|lend:lent|shoot:shot|feed:fed|flee:fled|bleed:bled|light:lit|
slide:slid|strike:struck|stick:stuck|swing:swung|hang:hung|dig:dug|spin:spun|wind:wound|bind:bound|
grind:ground|forgive:forgave,forgiven|arise:arose,arisen|shine:shone|tread:trod,trodden|bear:bore,borne|
swear:swore,sworn|spring:sprang,sprung|sink:sank,sunk|shrink:shrank,shrunk|ring:rang,rung|
undertake:undertook,undertaken|overcome:overcame|withdraw:withdrew,withdrawn|good:better,best|bad:worse,worst|
man:men|woman:women|child:children|foot:feet|tooth:teeth|mouse:mice|person:people|i:me|he:him|she:her|we:us|they:them`
    .replace(/\s+/g, '')
    .split('|')
    .flatMap((group) => {
      const [base, forms] = group.split(':');
      return forms.split(',').map((f) => [f, base] as const);
    }),
);

/** צורות בסיס אפשריות למילה נטויה (בלי לבדוק אם הן קיימות) */
function candidates(w: string): string[] {
  const out: string[] = [];
  const add = (s: string) => s.length >= 2 && out.push(s);
  const strip = (suf: string, ...repl: string[]) => {
    if (w.length > suf.length + 1 && w.endsWith(suf)) {
      const stem = w.slice(0, -suf.length);
      for (const r of repl) add(stem + r);
      // הכפלת עיצור: stopped → stop, bigger → big
      if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) add(stem.slice(0, -1));
    }
  };
  strip('ies', 'y');
  strip('ied', 'y');
  strip('ier', 'y');
  strip('iest', 'y');
  strip('ily', 'y');
  strip('es', '', 'e');
  strip('s', '');
  strip('ed', '', 'e');
  strip('ing', '', 'e');
  strip('er', '', 'e');
  strip('est', '', 'e');
  strip('ly', '', 'le');
  return out;
}

/** צורת הבסיס שנמצאה ברשימה ורמתה, או null אם המילה לא ברשימה */
export function lookup(word: string, lex: Lexicon): { base: string; band: number } | null {
  let w = word.toLowerCase().replace(/[’‘]/g, "'");
  const hit = (b: string) => (lex.has(b) ? { base: b, band: lex.get(b)! } : null);
  const direct = hit(w);
  if (direct) return direct;
  // קיצורים: don't, I'll, she's, can't, won't
  if (w.includes("'")) {
    if (w === "can't") return hit('can');
    if (w === "ain't") return hit('be');
    if (w === "won't") return hit('will');
    if (w === "shan't") return hit('shall');
    w = w.replace(/n't$/, '').replace(/'(s|ll|re|ve|d|m)$/, '');
    if (w.includes("'")) return null;
    const c = hit(w);
    if (c) return c;
  }
  if (w === 'cannot') return hit('can');
  const irr = IRREGULAR[w];
  if (irr) {
    const c = hit(irr);
    if (c) return c;
  }
  for (const cand of candidates(w)) {
    const c = hit(cand) ?? (IRREGULAR[cand] ? hit(IRREGULAR[cand]) : null);
    if (c) return c;
  }
  return null;
}

// מילים באותיות בלבד (מספרים לא נספרים); מקף מפריד בין מילים
const WORD = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

/** פרופיל המילים של ספר שלם */
export function vocabProfile(chapters: Chapter[], lex: Lexicon): VocabProfile {
  const bands = new Array(OTHER_BAND + 1).fill(0) as number[];
  const counts = new Map<string, { band: number; n: number }>();
  const cache = new Map<string, { base: string; band: number } | null>();
  const find = (w: string) => {
    const k = w.toLowerCase();
    if (!cache.has(k)) cache.set(k, lookup(k, lex));
    return cache.get(k)!;
  };
  for (const ch of chapters) {
    for (const para of ch.paragraphs) {
      for (const sentence of para) {
        let first = true;
        for (const m of sentence.matchAll(WORD)) {
          const tok = m[0];
          const capital = /^[A-Z]/.test(tok);
          const found = find(tok);
          const atStart = first;
          first = false;
          let band: number;
          let key: string;
          if (found) {
            // באות גדולה באמצע משפט ומילה קצרה מאוד – כנראה ראשי תיבות או שם ("US", "Al"); לא נספר
            if (capital && !atStart && tok.length <= 2 && tok !== 'I') continue;
            band = found.band;
            key = found.base;
          } else if (capital) {
            continue; // שם של אדם או מקום
          } else {
            band = OTHER_BAND;
            key = tok.toLowerCase().replace(/[’‘]/g, "'");
          }
          bands[band]++;
          if (band >= 1) {
            const cur = counts.get(key);
            if (cur) cur.n++;
            else counts.set(key, { band, n: 1 });
          }
        }
      }
    }
  }
  const total = bands.reduce((a, b) => a + b, 0);
  const top = [...counts.entries()]
    .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
    .slice(0, TOP_WORDS)
    .map(([w, c]) => [w, c.band, c.n] as [string, number, number]);
  return { v: VOCAB_VERSION, total, bands, top, level: estimateLevel(bands) };
}

/** הרמה הנמוכה ביותר שמכסה 90% מהטקסט (כולל כל הרמות שמתחתיה); '' = אין מספיק טקסט או לא אנגלית */
export function estimateLevel(bands: number[]): string {
  const total = bands.reduce((a, b) => a + b, 0);
  if (total < MIN_WORDS || bands[OTHER_BAND] / total > MAX_OTHER) return '';
  let covered = 0;
  for (let i = 0; i < CEFR_BANDS.length; i++) {
    covered += bands[i];
    if (covered / total >= COVERAGE) return CEFR_BANDS[i];
  }
  return 'C2';
}

/**
 * אחוז המילים הלא מוכרות בספר (0–100), או null אם אין פרופיל.
 * @param knownBand עד איזו רמה המילים נחשבות מוכרות (0 = A1, 1 = A2 ...)
 * @param learned צורות של מילים שהקורא כבר למד (כולל נטיות), באותיות קטנות
 */
export function unknownPercent(p: VocabProfile | undefined, knownBand: number, learned: Set<string>): number | null {
  if (!p || !p.total) return null;
  let unknown = 0;
  for (let i = knownBand + 1; i < p.bands.length; i++) unknown += p.bands[i];
  for (const [w, band, n] of p.top) if (band > knownBand && learned.has(w)) unknown -= n;
  return (Math.max(0, unknown) / p.total) * 100;
}

/** בדיקת מבנה פרופיל שהגיע מבחוץ (מהמסד או מהאפליקציה) */
export function isVocabProfile(x: unknown): x is VocabProfile {
  const p = x as VocabProfile;
  return (
    !!p &&
    typeof p === 'object' &&
    p.v === VOCAB_VERSION &&
    Number.isFinite(p.total) &&
    Array.isArray(p.bands) &&
    p.bands.length === OTHER_BAND + 1 &&
    p.bands.every((n) => Number.isFinite(n)) &&
    Array.isArray(p.top) &&
    typeof p.level === 'string'
  );
}
