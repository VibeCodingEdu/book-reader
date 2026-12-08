// הורדה מאתר חיצוני – רק בלחיצה של משתמש מחובר: ספר מקטלוג, קישור שהודבק, או רשימה של מאגר.
// כל כתובת ציבורית מותרת, אבל לא כתובות פנימיות, ובדיקה חוזרת בכל הפניה (redirect).

import { isPublicUrl } from '../../shared/links';

export const MAX_BYTES = 40 * 1024 * 1024;
const MAX_REDIRECTS = 6;

export interface ExternalResponse {
  res: Response;
  /** הכתובת אחרי ההפניות */
  finalUrl: string;
}

export async function fetchExternal(url: string, fetcher: typeof fetch = fetch): Promise<ExternalResponse> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isPublicUrl(current)) throw new Error('כתובת לא מורשית');
    const res = await fetcher(current, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (book-reader; user-initiated download)',
        Accept: 'application/epub+zip, application/pdf, application/atom+xml, text/html, text/plain, */*;q=0.5',
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location')!, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`האתר החזיר שגיאה (${res.status})`);
    const len = Number(res.headers.get('content-length') ?? 0);
    if (len > MAX_BYTES) throw new Error('הקובץ גדול מדי');
    return { res, finalUrl: current };
  }
  throw new Error('יותר מדי הפניות');
}

/** זרם שנעצר כשעובר את הגודל המרבי (כשהאתר לא הצהיר על גודל) */
export function limitStream(body: ReadableStream<Uint8Array>, max = MAX_BYTES): ReadableStream<Uint8Array> {
  let total = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctrl) {
        total += chunk.byteLength;
        if (total > max) ctrl.error(new Error('הקובץ גדול מדי'));
        else ctrl.enqueue(chunk);
      },
    }),
  );
}

/** טקסט מוגבל בגודל (לרשימות של מאגרים) */
export async function readTextLimited(res: Response, max = 8 * 1024 * 1024): Promise<string> {
  if (!res.body) return '';
  const buf = await new Response(limitStream(res.body, max)).arrayBuffer();
  const charset = /charset=([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}
