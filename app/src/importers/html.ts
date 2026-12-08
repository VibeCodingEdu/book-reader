// דף אינטרנט → טקסט הקריאה שלו (בלי תפריטים, פרסומות ותגובות), בעזרת Readability של Mozilla.

import { Readability } from '@mozilla/readability';
import { parsePlainText } from '../../../shared/book';
import type { ImportedFile } from './index';

const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,dd,dt,figcaption';

/** מחלץ פסקאות מ-HTML של מאמר: כל בלוק = פסקה; טקסט שאינו בתוך בלוק – לפי שורות */
function paragraphsOf(root: Element): string[] {
  const blocks = [...root.querySelectorAll(BLOCKS)].filter((el) => !el.querySelector(BLOCKS));
  return (blocks.length ? blocks : [root]).map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Rebbe Responsa: שורות הפתיחה של המכתב (ב"ה, תאריך) נמצאות בבלוק נפרד ש-Readability משמיט */
function letterHeader(doc: Document, url: string): string[] {
  if (!/(^|\.)rebberesponsa\.com$/.test(new URL(url).hostname)) return [];
  const el = doc.querySelector('.letter-html.tight');
  return el ? paragraphsOf(el) : [];
}

export function decodeHtml(bytes: ArrayBuffer, contentType: string): string {
  const fromHeader = /charset=([\w-]+)/i.exec(contentType)?.[1];
  const sniff = new TextDecoder('latin1').decode(bytes.slice(0, 4096));
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(sniff)?.[1];
  for (const cs of [fromHeader, fromMeta, 'utf-8']) {
    if (!cs) continue;
    try {
      return new TextDecoder(cs).decode(bytes);
    } catch {
      /* קידוד לא מוכר – מנסים את הבא */
    }
  }
  return new TextDecoder().decode(bytes);
}

export function importHtml(html: string, url: string): ImportedFile {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // כתובת בסיס – כדי ש-Readability יבין קישורים יחסיים
  const base = doc.createElement('base');
  base.href = url;
  doc.head.prepend(base);
  // אתרי React (Next.js) שולחים את התוכן בקטעים מוסתרים שהדפדפן משבץ אחרי הטעינה.
  // בלי לחשוף אותם Readability מדלג על הטקסט ורואה רק את תפריטי האתר.
  doc.querySelectorAll('div[hidden][id^="S:"]').forEach((el) => el.removeAttribute('hidden'));
  const fallbackTitle = doc.title.trim();
  const header = letterHeader(doc, url); // לפני Readability, שמשנה את המסמך
  const article = new Readability(doc, { charThreshold: 200 }).parse();
  if (!article?.content) throw new Error('לא נמצא בדף טקסט לקריאה');
  const body = new DOMParser().parseFromString(article.content, 'text/html').body;
  // מספרי הערות שוליים ("[2]", "[citation needed]") שוברים משפטים – מסירים
  body.querySelectorAll('sup').forEach((s) => {
    if (/^\s*\[[^\]]{1,30}\]\s*$|^\s*\d{1,3}\s*$/.test(s.textContent ?? '')) s.remove();
  });
  const paras = paragraphsOf(body).map((p) => p.replace(/\s?\[(\d{1,3}|citation needed|note \d+)\]/gi, '').trim()).filter(Boolean);
  if (!paras.length) throw new Error('לא נמצא בדף טקסט לקריאה');
  const missing = header.filter((h) => !paras.includes(h));
  paras.unshift(...missing);
  const title = (article.title || fallbackTitle || new URL(url).hostname).trim();
  return {
    title,
    author: (article.byline ?? '').replace(/^by\s+/i, '').trim(),
    parsed: parsePlainText(paras.join('\n\n')),
  };
}
