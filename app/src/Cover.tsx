// כריכת ספר: התמונה מהשרת (נשמרת במכשיר ב-IndexedDB, כך שהיא מוצגת גם בלי רשת),
// ואם אין – כריכה טיפוגרפית: שם הספר והמחבר עם מסגרת, בזוג צבעים קבוע שנגזר ממזהה הספר.

import { useEffect, useState } from 'preact/hooks';
import type { BookMeta } from '../../shared/book';
import { getCover } from './api';
import { idbGet, idbSet } from './idb';

const KEY = (id: string) => `cover.v1:${id}`;
/** אחרי "אין כריכה" מנסים שוב רק אחרי יום (השרת עצמו מנסה שוב אחרי כמה ימים) */
const NONE_TTL = 24 * 3600 * 1000;

type Cached = Blob | { none: number };

// כתובות שכבר נוצרו בהפעלה הזו – כדי לא ליצור URL חדש בכל רינדור
const urls = new Map<string, string | null>();

function useCoverUrl(bookId: string): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(urls.get(bookId));
  useEffect(() => {
    if (urls.has(bookId)) {
      setUrl(urls.get(bookId));
      return;
    }
    let alive = true;
    const done = (u: string | null) => {
      urls.set(bookId, u);
      if (alive) setUrl(u);
    };
    (async () => {
      const cached = await idbGet<Cached>(KEY(bookId));
      if (cached instanceof Blob) return done(URL.createObjectURL(cached));
      if (cached && Date.now() - cached.none < NONE_TTL) return done(null);
      try {
        let blob = await getCover(bookId);
        // כריכה "גנרית" שגוטנברג מייצר לספר בלי כריכה – עדיפה הכריכה הטיפוגרפית שלנו
        if (blob && (await isGeneratedCover(blob))) blob = null;
        await idbSet(KEY(bookId), blob ?? { none: Date.now() });
        done(blob ? URL.createObjectURL(blob) : null);
      } catch {
        // אין רשת – כריכה טיפוגרפית בינתיים, וננסה שוב בפעם הבאה
        if (alive) setUrl(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [bookId]);
  return url;
}

/**
 * גוטנברג מייצר לספרים בלי כריכה תמונה גנרית: בדיוק 200×300, שם הספר על פס לבן בחלק העליון
 * ודוגמה צבעונית מתחת. מזהים לפי המידות ולפי הפס הלבן (כריכה סרוקה כמעט אף פעם לא לבנה לגמרי שם).
 */
async function isGeneratedCover(blob: Blob): Promise<boolean> {
  try {
    const bmp = await createImageBitmap(blob);
    if (bmp.width !== 200 || bmp.height !== 300) return false;
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(bmp, 0, 0, 200, 60, 0, 0, 200, 60);
    const px = ctx.getImageData(0, 0, 200, 60).data;
    let white = 0;
    let total = 0;
    for (let i = 0; i < px.length; i += 16) {
      total++;
      if (px[i] > 240 && px[i + 1] > 240 && px[i + 2] > 240) white++;
    }
    return white / total > 0.8;
  } catch {
    return false;
  }
}

/** זוגות מתואמים של רקע ומסגרת לכריכה הקלאסית */
const PAIRS: [bg: string, frame: string][] = [
  ['#4a3b5c', '#e9d9a8'], // סגול – זהב
  ['#1f4a3a', '#eee3c4'], // ירוק בקבוק – שמנת
  ['#6b2433', '#ecc9a4'], // בורדו – זהב ורדרד
  ['#1c2b4a', '#c9d3e0'], // כחול לילה – כסף
  ['#5a3522', '#e3a874'], // חום עור – נחושת
  ['#1e4d57', '#e8c98a'], // טורקיז כהה – זהב חם
  ['#38404a', '#e6dcc6'], // אפור צפחה – שנהב
  ['#4c4a22', '#eadf9e'], // זית – קש
  ['#7a3a1d', '#f3dcb5'], // טרקוטה כהה – חול
  ['#4f2447', '#e7bfd0'], // שזיף – ורוד עתיק
];

/** "הגרלה" קבועה: אותו ספר מקבל תמיד אותו זוג, בכל המכשירים */
export function pairFor(id: string): [string, string] {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  return PAIRS[(h >>> 7) % PAIRS.length];
}

export function Cover({ book, size = 'md' }: { book: Pick<BookMeta, 'id' | 'title' | 'author'>; size?: 'sm' | 'md' | 'lg' }) {
  const url = useCoverUrl(book.id);
  const [broken, setBroken] = useState(false);
  if (url && !broken) {
    return (
      <div class={`cover ${size}`}>
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
      </div>
    );
  }
  const [bg, frame] = pairFor(book.id);
  return (
    <div
      class={`cover ${size} typo ${url === undefined ? 'loading' : ''}`}
      style={{ '--cover-shade': bg, '--cover-frame': frame }}
      aria-hidden="true"
    >
      <span class="cover-title en" lang="en">
        {book.title}
      </span>
      <span class="cover-orn" />
      <span class="cover-author en" lang="en">
        {book.author}
      </span>
    </div>
  );
}
