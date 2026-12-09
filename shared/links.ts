// קישורים שהמשתמש מדביק (ספר, דף, מאגר) – משותף לשרת ולאפליקציה.

/** כתובת ציבורית שמותר לשרת להוריד: http/https, בלי סיסמה בכתובת, ולא לכתובות פנימיות. */
export function isPublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== '443' && u.port !== '80') return false;
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || h.startsWith('[')) return false; // localhost, שמות פנימיים, IPv6
  if (/\.(localhost|local|internal|lan|home|arpa)$/.test(h)) return false;
  const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }
  return true;
}

/** מזהה קובץ בדרייב מתוך קישור שיתוף (file/d/ID, open?id=ID, uc?id=ID) */
export function driveFileId(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (!/(^|\.)drive\.google\.com$|^docs\.google\.com$|^drive\.usercontent\.google\.com$/.test(u.hostname)) return null;
    const m = /\/file\/d\/([\w-]{10,})/.exec(u.pathname);
    if (m) return m[1];
    if (/^\/(open|uc|download)$/.test(u.pathname)) return u.searchParams.get('id');
  } catch {
    /* לא כתובת */
  }
  return null;
}

/** מזהה תיקייה בדרייב (drive/folders/ID או embeddedfolderview?id=ID) */
export function driveFolderId(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (!/(^|\.)drive\.google\.com$/.test(u.hostname)) return null;
    const m = /\/folders\/([\w-]{10,})/.exec(u.pathname);
    if (m) return m[1];
    if (u.pathname === '/embeddedfolderview') return u.searchParams.get('id');
  } catch {
    /* לא כתובת */
  }
  return null;
}

/** קישור שיתוף של קובץ בדרייב → קישור הורדה ישיר (כולל אישור "לא נסרק לווירוסים" בקבצים גדולים) */
export function directDownloadUrl(raw: string): string {
  const id = driveFileId(raw);
  return id ? `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t` : raw;
}

/** מספר ספר ב-Gutenberg מתוך קישור לדף הספר (gutenberg.org/ebooks/1234) */
export function gutenbergIdFromUrl(raw: string): number | null {
  try {
    const u = new URL(raw);
    if (!/(^|\.)gutenberg\.org$/.test(u.hostname)) return null;
    const m = /^\/ebooks\/(\d+)\/?$/.exec(u.pathname);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

export type FileKind = 'epub' | 'pdf' | 'txt' | 'html';

/** סוג הקובץ: לפי סוג התוכן, שם הקובץ או הכתובת, ובסוף לפי הבתים הראשונים */
export function fileKind(contentType: string, name: string, head?: Uint8Array): FileKind | null {
  const t = contentType.toLowerCase();
  if (t.includes('epub')) return 'epub';
  if (t.includes('pdf')) return 'pdf';
  if (t.includes('html') || t.includes('xhtml')) return 'html';
  const ext = /\.([a-z0-9]{2,5})(?:$|[?#])/i.exec(name)?.[1]?.toLowerCase();
  if (ext === 'epub' || ext === 'pdf' || ext === 'txt') return ext;
  if (ext === 'htm' || ext === 'html') return 'html';
  if (head && head.length >= 4) {
    if (head[0] === 0x50 && head[1] === 0x4b) return 'epub'; // PK – קובץ zip
    if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return 'pdf'; // %PDF
    const start = new TextDecoder().decode(head.slice(0, 512)).trimStart().toLowerCase();
    if (start.startsWith('<!doctype html') || start.startsWith('<html') || start.includes('<body')) return 'html';
  }
  if (t.startsWith('text/plain')) return 'txt';
  return null;
}

/** שם קובץ מתוך כותרת Content-Disposition */
export function fileNameFromDisposition(header: string | null): string {
  if (!header) return '';
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      /* ממשיכים לשם הרגיל */
    }
  }
  return /filename\s*=\s*"?([^";]+)"?/i.exec(header)?.[1]?.trim() ?? '';
}

/** מזהה קצר ויציב לכתובת (FNV-1a), לאותיות ומספרים בלבד */
export function urlHash(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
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

export const isStandardEbooksUrl = (raw: string): boolean => {
  try {
    return new URL(raw).hostname === SE_HOST;
  } catch {
    return false;
  }
};
