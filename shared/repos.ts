// מאגרים שהמשתמש מוסיף לקטלוג (תיקיית דרייב, קטלוג OPDS, דף עם קישורים לקבצים).
// הרשימה נשמרת בשרת ומסונכרנת בין המכשירים: הכתיבה האחרונה גוברת, מחיקה נשמרת כ-deleted.
// הפענוח כאן הוא טקסטואלי (בלי DOM), כדי שירוץ גם בשרת וגם בבדיקות.

import { driveFileId, urlHash } from './links';

export interface Repo {
  /** מזהה קצר (אותיות ומספרים) – חלק ממזהי הספרים שיובאו ממנו */
  id: string;
  name: string;
  url: string;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

export type RepoKind = 'drive' | 'opds' | 'page';

export interface RepoEntry {
  id: string;
  kind: 'book' | 'folder';
  title: string;
  author: string;
  /** לספר: קישור הורדה. לתיקייה: כתובת לעיון בה */
  url: string;
  format?: string;
  description?: string;
}

export interface RepoListing {
  kind: RepoKind;
  title: string;
  entries: RepoEntry[];
}

export const REPO_ID = /^[a-z0-9]{4,20}$/;

export function validateRepo(r: unknown): string | null {
  const x = r as Partial<Repo> | null;
  if (!x || typeof x !== 'object') return 'רשומה לא תקינה';
  if (typeof x.id !== 'string' || !REPO_ID.test(x.id)) return 'מזהה מאגר לא תקין';
  if (typeof x.name !== 'string' || !x.name.trim() || x.name.length > 60) return 'שם מאגר לא תקין';
  if (typeof x.url !== 'string' || x.url.length > 1000 || !/^https?:\/\//.test(x.url)) return 'כתובת מאגר לא תקינה';
  if (!Number.isFinite(x.createdAt) || !Number.isFinite(x.updatedAt)) return 'זמן לא תקין';
  if (typeof x.deleted !== 'boolean') return 'שדה מחיקה לא תקין';
  return null;
}

// ---------- עזרי טקסט ----------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const stripTags = (s: string) => decodeEntities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function attr(tag: string, name: string): string {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? decodeEntities(m[2] ?? m[3] ?? '') : '';
}

function resolve(href: string, base: string): string {
  try {
    return new URL(href, base).toString();
  } catch {
    return '';
  }
}

function fileTitle(url: string): string {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? '');
    return last.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();
  } catch {
    return '';
  }
}

const formatOf = (s: string) => /\.(epub|pdf|txt)(?:$|[?#])/i.exec(s)?.[1]?.toUpperCase();

// ---------- דרייב ----------

/** דף התצוגה הציבורי של תיקייה (embeddedfolderview) → קבצים ותתי-תיקיות */
export function parseDriveFolder(html: string): RepoListing {
  const title = stripTags(/<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '') || 'תיקיית דרייב';
  const entries: RepoEntry[] = [];
  const seen = new Set<string>();
  const re = /<div[^>]*class="flip-entry"[^>]*>([\s\S]*?)<div[^>]*class="flip-entry-title"[^>]*>([\s\S]*?)<\/div>/gi;
  for (let m; (m = re.exec(html)); ) {
    const href = /<a\s[^>]*href="([^"]+)"/i.exec(m[1])?.[1];
    if (!href) continue;
    const link = decodeEntities(href);
    const name = stripTags(m[2]);
    const folder = /\/folders\/([\w-]+)/.exec(link)?.[1];
    const file = driveFileId(link);
    const id = folder ?? file;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (folder) {
      entries.push({ id: urlHash(id), kind: 'folder', title: name, author: '', url: `https://drive.google.com/drive/folders/${folder}` });
    } else {
      const format = formatOf(name);
      if (!format) continue; // רק קובצי ספר (תמונות, וידאו וכד' – לא)
      entries.push({
        id: urlHash(id),
        kind: 'book',
        title: name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim(),
        author: '',
        url: `https://drive.google.com/file/d/${file}/view`,
        format,
      });
    }
  }
  return { kind: 'drive', title, entries };
}

// ---------- OPDS ----------

const ACQ_PREF = ['application/epub+zip', 'text/plain', 'application/pdf'];

/** קטלוג OPDS (Atom): ספרים עם קישורי הורדה, ותתי-קטלוגים כתיקיות. כולל "עמוד הבא". */
export function parseOpds(xml: string, base: string): RepoListing {
  const head = xml.split(/<entry[\s>]/i)[0];
  const title = stripTags(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? '') || 'קטלוג OPDS';
  const entries: RepoEntry[] = [];
  const books = new Set<string>(); // אותו ספר בשתי מהדורות (עם/בלי תמונות) – פעם אחת
  for (const m of xml.matchAll(/<entry[\s>]([\s\S]*?)<\/entry>/gi)) {
    const body = m[1];
    const name = stripTags(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1] ?? '');
    const authors = [...body.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/gi)].map((a) => stripTags(a[1]));
    const summary = stripTags(/<(summary|content)[^>]*>([\s\S]*?)<\/\1>/i.exec(body)?.[2] ?? '').slice(0, 600);
    const links = [...body.matchAll(/<link\s[^>]*>/gi)].map((l) => ({ rel: attr(l[0], 'rel'), type: attr(l[0], 'type').toLowerCase(), href: attr(l[0], 'href') }));
    const acq = links
      .filter((l) => l.rel.startsWith('http://opds-spec.org/acquisition') && ACQ_PREF.some((t) => l.type.startsWith(t)))
      .sort((a, b) => ACQ_PREF.findIndex((t) => a.type.startsWith(t)) - ACQ_PREF.findIndex((t) => b.type.startsWith(t)));
    // מעדיפים EPUB בלי תמונות כשיש שתי גרסאות (Gutenberg: ".epub.noimages")
    const pick = acq.find((l) => l.type.startsWith('application/epub') && /noimages/.test(l.href)) ?? acq[0];
    if (pick) {
      const url = resolve(pick.href, base);
      if (!url) continue;
      const key = `${name}|${authors.join(',')}`.toLowerCase();
      if (books.has(key)) continue;
      books.add(key);
      const format = pick.type.includes('epub') ? 'EPUB' : pick.type.includes('pdf') ? 'PDF' : 'TXT';
      entries.push({ id: urlHash(url), kind: 'book', title: name, author: authors.join(', '), url, format, description: summary || undefined });
      continue;
    }
    const nav = links.find((l) => l.type.includes('atom+xml') && l.rel !== 'self' && !l.rel.includes('image'));
    if (nav) {
      const url = resolve(nav.href, base);
      // Gutenberg: רשומה שמובילה לדף של ספר בודד (/ebooks/98.opds) – זה ספר, שמיובא במסלול של Gutenberg
      const gid = /^https?:\/\/(www\.)?gutenberg\.org\/ebooks\/(\d+)\.opds$/.exec(url)?.[2];
      if (gid) {
        const bookUrl = `https://www.gutenberg.org/ebooks/${gid}`;
        entries.push({ id: `g${gid}`, kind: 'book', title: name, author: summary.length < 80 ? summary : '', url: bookUrl, format: 'PG' });
        continue;
      }
      // Gutenberg: בדף ספר בודד יש רשומה שמובילה לספרים דומים וכו'. ספר נשאר ספר, תיקייה – תיקייה.
      if (url) entries.push({ id: urlHash(url), kind: 'folder', title: name, author: summary.length < 80 ? summary : '', url });
    }
  }
  const next = [...head.matchAll(/<link\s[^>]*>/gi)].map((l) => l[0]).find((t) => attr(t, 'rel') === 'next');
  if (next) {
    const url = resolve(attr(next, 'href'), base);
    if (url) entries.push({ id: urlHash(url), kind: 'folder', title: 'עמוד הבא ←', author: '', url });
  }
  return { kind: 'opds', title, entries };
}

// ---------- דף עם קישורים ----------

/** דף אינטרנט רגיל: כל הקישורים לקובצי EPUB / PDF / TXT ולקבצים בדרייב */
export function parseLinkPage(html: string, base: string): RepoListing {
  const title = stripTags(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '') || base;
  const entries: RepoEntry[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\s([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(` ${m[1]}`, 'href');
    if (!href) continue;
    const url = resolve(href, base);
    if (!/^https?:/.test(url) || seen.has(url)) continue;
    const format = formatOf(url) ?? (driveFileId(url) ? undefined : null);
    if (format === null) continue;
    seen.add(url);
    const text = stripTags(m[2]);
    const generic = !text || /^(download|here|pdf|epub|txt|click|link|הורדה|להורדה|כאן)\b/i.test(text);
    entries.push({ id: urlHash(url), kind: 'book', title: generic ? fileTitle(url) || text || url : text, author: '', url, format });
  }
  return { kind: 'page', title, entries };
}

/** איזה סוג תוכן הגיע: XML של קטלוג או דף HTML */
export const looksLikeOpds = (text: string) => /<feed[\s>]/i.test(text.slice(0, 2000)) && /xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/i.test(text.slice(0, 2000));
