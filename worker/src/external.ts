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

export async function fetchExternal(url: string, fetcher: typeof fetch = fetch, extraHeaders: Record<string, string> = {}): Promise<ExternalResponse> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isPublicUrl(current)) throw new Error('כתובת לא מורשית');
    const res = await fetcher(current, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (book-reader; user-initiated download)',
        Accept: 'application/epub+zip, application/pdf, application/atom+xml, text/html, text/plain, */*;q=0.5',
        ...extraHeaders,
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

const SE_HOST = 'standardebooks.org';

/** כתובת ההפניה (meta refresh) בדף "ההורדה התחילה" של Standard Ebooks: אותו קובץ, עם טוקן חד-פעמי */
export function standardEbooksTokenUrl(html: string, base: string): string | null {
  const m = /<meta[^>]+http-equiv="refresh"[^>]+content="[^"]*url=([^"]+)"/i.exec(html);
  if (!m) return null;
  try {
    const u = new URL(m[1].replace(/&amp;/g, '&'), base);
    return u.hostname === SE_HOST && /\/downloads\/[\w.-]+\.epub$/.test(u.pathname) && u.searchParams.has('download-token') ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * כמו fetchExternal, אבל ל-Standard Ebooks: בקשה ראשונה מחזירה דף "ההורדה התחילה" עם הפניה לקובץ,
 * ודפדפן עוקב אחריה. עושים אותו דבר – פעם אחת, באותו קובץ בלבד.
 */
export async function fetchExternalFollowingGate(url: string, fetcher: typeof fetch = fetch): Promise<ExternalResponse> {
  const first = await fetchExternal(url, fetcher);
  const type = first.res.headers.get('content-type') ?? '';
  if (new URL(first.finalUrl).hostname !== SE_HOST || !/html/i.test(type)) return first;
  const next = standardEbooksTokenUrl(await readTextLimited(first.res, 200_000), first.finalUrl);
  if (!next) throw new Error('האתר החזיר דף במקום קובץ');
  const cookie = (first.res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  return fetchExternal(next, fetcher, { Referer: first.finalUrl, ...(cookie ? { Cookie: cookie } : {}) });
}
