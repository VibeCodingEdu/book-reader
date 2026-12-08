// קצב קריאה בפועל (מילים לדקה) וזמן קריאה משוער.
//
// בכל פעם שהמיקום בספר משתנה (דפדוף) נרשמת "דגימה": זמן + מספר המילים מתחילת הספר.
// קטע בין שתי דגימות נספר רק אם הקצב בו סביר (40–600 מילים לדקה):
// קצב איטי מזה = הפסקה או טלפון מונח; מהיר מזה = קפיצה בתוכן העניינים או רפרוף.
// הקצב נשמר לכל מכשיר בנפרד (בוקס עם רענון דף איטי קורא אחרת מאייפון).

export const MIN_WPM = 40;
export const MAX_WPM = 600;
/** קצב ברירת מחדל עד שנאספו מספיק מדידות (קורא ממוצע בשפה שנייה) */
export const DEFAULT_WPM = 150;
/** מכמה דקות מדודות הקצב האישי נחשב אמין */
export const MIN_MEASURED_MS = 5 * 60_000;
/** כשהמדידות עוברות 10 שעות, הן מוקטנות באופן יחסי כדי שהקצב העדכני ישפיע יותר */
const CAP_MS = 10 * 3_600_000;

export interface PaceTotals {
  words: number;
  ms: number;
}

export interface Sample {
  t: number;
  words: number;
}

/** מחזיר את הסיכומים אחרי הוספת קטע בין שתי דגימות (או את אותם סיכומים אם הקטע לא נספר) */
export function addSegment(totals: PaceTotals, prev: Sample, next: Sample): PaceTotals {
  const dw = next.words - prev.words;
  const dt = next.t - prev.t;
  if (dw <= 0 || dt <= 0) return totals;
  const wpm = dw / (dt / 60_000);
  if (wpm < MIN_WPM || wpm > MAX_WPM) return totals;
  let words = totals.words + dw;
  let ms = totals.ms + dt;
  if (ms > CAP_MS) {
    const k = CAP_MS / ms;
    words *= k;
    ms = CAP_MS;
  }
  return { words, ms };
}

/** הקצב האישי, או null אם עוד אין מספיק מדידות */
export function measuredWpm(t: PaceTotals): number | null {
  return t.ms >= MIN_MEASURED_MS ? t.words / (t.ms / 60_000) : null;
}

/** מספר המילים מתחילת הספר עד מיקום (פרק + חלק מהפרק) */
export function wordsBefore(chapterWords: number[] | undefined, chapterIdx: number, fraction: number): number | null {
  if (!chapterWords?.length || chapterIdx < 0 || chapterIdx >= chapterWords.length) return null;
  let sum = 0;
  for (let i = 0; i < chapterIdx; i++) sum += chapterWords[i];
  return sum + fraction * chapterWords[chapterIdx];
}

/** "כ-25 דקות", "כשעה וחצי", "כ-12 שעות" */
export function formatDuration(minutes: number): string {
  if (minutes < 1) return 'פחות מדקה';
  if (minutes < 55) {
    const m = minutes < 10 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 5) * 5;
    return m === 1 ? 'כדקה' : `כ-${m} דקות`;
  }
  const hours = minutes / 60;
  if (hours >= 10) return `כ-${Math.round(hours)} שעות`;
  const half = Math.round(hours * 2) / 2;
  const whole = Math.floor(half);
  const andHalf = half % 1 ? ' וחצי' : '';
  if (whole === 1) return `כשעה${andHalf}`;
  if (whole === 2) return `כשעתיים${andHalf}`;
  return `כ-${andHalf ? half : whole} שעות`;
}

// ---------- שמירה במכשיר ----------

const KEY = 'reader.pace';

export function loadPace(): PaceTotals {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && Number.isFinite(v.words) && Number.isFinite(v.ms)) return v;
  } catch {
    /* ignore */
  }
  return { words: 0, ms: 0 };
}

export function savePace(t: PaceTotals) {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* ignore */
  }
}

/** קצב לחישוב: האישי אם יש, אחרת ברירת המחדל */
export function currentWpm(): { wpm: number; personal: boolean } {
  const m = measuredWpm(loadPace());
  return m ? { wpm: m, personal: true } : { wpm: DEFAULT_WPM, personal: false };
}

/** זמן משוער לסיום ספר, לפי אחוז שנקרא (null = לא התחיל) */
export function timeLeftLabel(wordCount: number, percent: number | null, wpm: number): string {
  const left = wordCount * (1 - (percent ?? 0) / 100);
  return formatDuration(left / wpm);
}
