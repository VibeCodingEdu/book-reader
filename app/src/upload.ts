// העלאת קובץ מהמכשיר לספרייה: פענוח בדפדפן → שמירה בשרת

import { normalizeMeta, PARSER_VERSION, type BookMeta, type ParsedBook } from '../../shared/book';
import { detectLang } from '../../shared/lang';
import { directDownloadUrl, driveFileId, fileKind, gutenbergIdFromUrl, standardEbooksTokenUrl, urlHash } from '../../shared/links';
import { fetchExternal, importBook, uploadBook } from './api';
import { importFile, type ImportedFile } from './importers';

export type BuiltinSource = 'english-e-reader' | 'gutenberg' | 'standard-ebooks';

export interface CatalogLink {
  /** קטלוג מובנה, 'link' (קישור שהודבק) או 'repo-<מזהה>' (מאגר שהמשתמש הוסיף) */
  source: string;
  id: string;
  title: string;
  author: string;
  level?: string;
  url: string;
  audioUrl?: string;
}

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

/** שפת הספר לפי תחילת הטקסט. לא ידוע – אנגלית (ברירת המחדל של האפליקציה) */
export function bookLang(parsed: ParsedBook): string {
  let sample = '';
  for (const ch of parsed.chapters) {
    for (const p of ch.paragraphs) {
      sample += `${p.join(' ')}\n`;
      if (sample.length > 20000) break;
    }
    if (sample.length > 20000) break;
  }
  const lang = detectLang(sample);
  return lang === 'und' ? 'en' : lang;
}

/** שומר ספר שכבר פוענח. אם הגיע מקטלוג – לוקחים ממנו שם, מחבר ורמה. */
async function saveImported(imp: ImportedFile, from?: CatalogLink, onStage?: (s: string) => void): Promise<BookMeta> {
  if (!imp.parsed.chapters.length) throw new Error('לא נמצא טקסט בקובץ');
  const title = from?.title || imp.title;
  const meta = normalizeMeta(
    {
      id: from ? `${from.source}-${slug(from.id)}` : `upload-${slug(title) || 'book'}-${Date.now().toString(36)}`,
      lang: bookLang(imp.parsed),
      title,
      author: from?.author || imp.author,
      source: from?.source ?? 'upload',
      level: from?.level,
      sourceUrl: from?.url,
      audioUrl: from?.audioUrl,
      // הפענוח נעשה כאן בדפדפן – זו הגרסה שבה המזהים נוצרו
      parserVersion: PARSER_VERSION,
    },
    imp.parsed.chapters,
  );
  onStage?.('שומר בספרייה…');
  const cover = imp.cover ? await shrinkCover(imp.cover).catch(() => undefined) : undefined;
  return uploadBook(meta, imp.parsed.chapters, cover);
}

/** מפענח את הקובץ ושומר אותו */
export async function uploadFile(file: File, from?: CatalogLink, onStage?: (s: string) => void): Promise<BookMeta> {
  onStage?.('מפענח את הקובץ…');
  return saveImported(await importFile(file), from, onStage);
}

/** מקטין את הכריכה ל-JPEG ברוחב 400px לכל היותר (כמה עשרות KB) */
async function shrinkCover(cover: { bytes: Uint8Array; mime: string }): Promise<string | undefined> {
  const bmp = await createImageBitmap(new Blob([cover.bytes as BlobPart], { type: cover.mime }));
  const scale = Math.min(1, 400 / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  const url = canvas.toDataURL('image/jpeg', 0.82);
  return url.startsWith('data:image/jpeg') ? url : undefined;
}

export const ACCEPT = '.epub,.pdf,.txt,application/epub+zip,application/pdf,text/plain';

const EER_DL = (slug: string, format: 'epub' | 'mp3') => `https://english-e-reader.net/download?link=${slug}&format=${format}`;

/** מזהה הספר בספרייה, כפי שהוא נשמר אחרי הייבוא מקטלוג */
export function libraryIdFor(source: string, id: string): string {
  return source === 'gutenberg' ? `gutenberg-${id}` : `${source}-${slug(id)}`;
}

/** יש דרך לייבא את הספר בלחיצה אחת (קובץ ישיר, או ספר Gutenberg שהשרת מוריד) */
export function canImport(source: string, id: string, url: string): boolean {
  return source === 'gutenberg' || directFileUrl(source, id, url) !== null;
}

/** כתובת הקובץ להורדה ישירה מקטלוג, או null אם אין קישור ישיר (רק דף) */
export function directFileUrl(source: string, id: string, url: string): { url: string; name: string } | null {
  if (source === 'english-e-reader') return { url: EER_DL(id, 'epub'), name: `${id}.epub` };
  // Standard Ebooks: מזהה = נתיב הספר עם _ במקום / ; שם הקובץ באתר הוא אותו מזהה. השרת עוקב אחרי דף "ההורדה התחילה".
  if (source === 'standard-ebooks') return { url: `https://standardebooks.org/ebooks/${id.replace(/_/g, '/')}/downloads/${id}.epub`, name: `${id}.epub` };
  if (/\.pdf$/i.test(url) || url.includes('drive.google.com/uc')) return { url, name: `${id}.pdf` };
  return null;
}

export function audioUrlFor(source: string, id: string): string | undefined {
  return source === 'english-e-reader' ? EER_DL(id, 'mp3') : undefined;
}

/** ייבוא בלחיצה אחת: השרת מוריד את הקובץ מהאתר, והאפליקציה מפענחת ושומרת */
export async function importFromCatalog(from: CatalogLink, onStage?: (s: string) => void): Promise<BookMeta> {
  if (from.source === 'gutenberg') {
    onStage?.('מייבא מ-Gutenberg… זה לוקח כחצי דקה');
    return importBook(Number(from.id), { title: from.title, author: from.author });
  }
  const direct = directFileUrl(from.source, from.id, from.url);
  if (!direct) throw new Error('לספר הזה אין קישור הורדה ישיר. השתמשו ב"פתיחה באתר".');
  onStage?.('מוריד מהאתר…');
  // Standard Ebooks חוסם את השרת (403 מכתובות Cloudflare) – קודם מנסים מהדפדפן עצמו, ורק אחר כך דרך השרת
  const viaBrowser = from.source === 'standard-ebooks' ? await downloadFromBrowser(direct.url).catch(() => null) : null;
  if (viaBrowser) return uploadFile(new File([viaBrowser], direct.name), from, onStage);
  const ext = await fetchExternal(direct.url);
  if (ext.contentType.includes('text/html')) throw new Error('האתר החזיר דף אינטרנט במקום קובץ. נסו "פתיחה באתר".');
  return uploadFile(new File([ext.bytes], direct.name), from, onStage);
}

/** Standard Ebooks: בקשה ראשונה מחזירה דף "ההורדה התחילה" עם הפניה לקובץ (טוקן חד-פעמי); הדפדפן עוקב אחריה כמו בלחיצה רגילה. null = לא הצליח */
async function downloadFromBrowser(url: string): Promise<ArrayBuffer | null> {
  const first = await fetch(url, { credentials: 'omit' });
  if (!first.ok) return null;
  if (!/html/i.test(first.headers.get('content-type') ?? '')) return validEpub(await first.arrayBuffer());
  const next = standardEbooksTokenUrl(await first.text(), url);
  if (!next) return null;
  const second = await fetch(next, { credentials: 'omit' });
  return second.ok ? validEpub(await second.arrayBuffer()) : null;
}

/** קובץ EPUB הוא ZIP: מתחיל ב-PK */
function validEpub(buf: ArrayBuffer): ArrayBuffer | null {
  const h = new Uint8Array(buf.slice(0, 2));
  return h[0] === 0x50 && h[1] === 0x4b ? buf : null;
}

const EXT = { epub: 'epub', pdf: 'pdf', txt: 'txt' } as const;

/**
 * ייבוא מכל קישור: ספר ב-Gutenberg, קובץ (EPUB / PDF / TXT, גם קישור שיתוף מדרייב) או דף אינטרנט.
 * from – כשהקישור מגיע ממאגר (שם, מחבר ומזהה יציב); בלי from – קישור שהודבק.
 */
export async function importFromUrl(rawUrl: string, from?: CatalogLink, onStage?: (s: string) => void): Promise<BookMeta> {
  const url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) throw new Error('זו לא כתובת אינטרנט. הדביקו קישור שמתחיל ב-https://');
  const gid = gutenbergIdFromUrl(url);
  if (gid) {
    onStage?.('מייבא מ-Gutenberg…');
    return importBook(gid, from ? { title: from.title, author: from.author } : undefined);
  }
  const link: CatalogLink = from ?? { source: 'link', id: urlHash(url), title: '', author: '', url };
  onStage?.('מוריד…');
  const ext = await fetchExternal(directDownloadUrl(url));
  const head = new Uint8Array(ext.bytes.slice(0, 512));
  const kind = fileKind(ext.contentType, ext.fileName || ext.finalUrl, head);
  if (kind === 'html') {
    if (driveFileId(url)) throw new Error('דרייב לא מאפשר להוריד את הקובץ. ודאו שהוא משותף ל"כל מי שיש לו את הקישור".');
    onStage?.('מחלץ את הטקסט מהדף…');
    const { decodeHtml, importHtml } = await import('./importers/html');
    return saveImported(importHtml(decodeHtml(ext.bytes, ext.contentType), ext.finalUrl), link, onStage);
  }
  if (!kind) throw new Error('סוג הקובץ לא נתמך. אפשר לייבא EPUB, PDF, TXT או דף אינטרנט.');
  const fromPath = (() => {
    try {
      return decodeURIComponent(new URL(ext.finalUrl).pathname.split('/').pop() ?? '');
    } catch {
      return '';
    }
  })();
  const name = (ext.fileName || link.title || fromPath || 'book').replace(/\.[a-z0-9]{2,5}$/i, '') + `.${EXT[kind]}`;
  return uploadFile(new File([ext.bytes], name), link, onStage);
}
