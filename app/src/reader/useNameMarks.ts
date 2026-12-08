// סימון שמות פרטיים בטקסט הפרק: מוסיף מחלקה pn למילים ישירות ב-DOM, כמו המילים השמורות.
// הרשימה נשמרת במכשיר, כך שבפתיחה הבאה הסימון מיידי (וגם בלי רשת).

import type { RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { parserVersionOf, parseSentenceId, type BookMeta, type Chapter } from '../../../shared/book';
import { nameMatcher } from '../../../shared/names';
import { getChapterNames } from '../api';

const keyFor = (book: BookMeta, idx: number) => `reader.names.v1:${book.id}:${parserVersionOf(book)}:${idx}`;

function readSaved(key: string): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
    return Array.isArray(v) ? (v as string[]) : null;
  } catch {
    return null;
  }
}

export function useNameMarks(
  rootRef: RefObject<HTMLElement | null>,
  book: BookMeta,
  chapter: Chapter | null,
  chapterIdx: number | null,
  enabled: boolean,
  dep?: unknown,
  /** הסימון השתנה – ב-E-ink (small caps) רוחב השורות משתנה וצריך לעמד מחדש */
  onChange?: () => void,
) {
  const [loaded, setLoaded] = useState<{ key: string; names: string[] } | null>(null);
  const key = chapterIdx === null ? '' : keyFor(book, chapterIdx);

  useEffect(() => {
    if (!enabled || !chapter || chapterIdx === null) return;
    const saved = readSaved(key);
    if (saved) {
      setLoaded({ key, names: saved });
      return;
    }
    let stale = false;
    getChapterNames(book.id, chapterIdx)
      .then((res) => {
        if (res.available) {
          try {
            localStorage.setItem(key, JSON.stringify(res.names));
          } catch {
            /* אחסון מלא – נבקש שוב בפעם הבאה */
          }
        }
        if (!stale) setLoaded({ key, names: res.names });
      })
      .catch(() => {
        /* בלי סימון; הקריאה ממשיכה כרגיל */
      });
    return () => {
      stale = true;
    };
  }, [key, chapter, enabled]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const old = root.querySelectorAll('.w.pn');
    old.forEach((n) => n.classList.remove('pn'));
    let added = 0;
    if (enabled && chapter && loaded?.key === key && loaded.names.length) {
      const matcher = nameMatcher(loaded.names, chapter.paragraphs.flat().join(' '));
      root.querySelectorAll<HTMLElement>('[data-sid]').forEach((span) => {
        const pos = parseSentenceId(span.dataset.sid ?? '');
        const sentence = pos ? chapter.paragraphs[pos.p]?.[pos.s] : undefined;
        if (!sentence) return;
        const offsets = new Set(matcher.offsets(sentence));
        if (!offsets.size) return;
        span.querySelectorAll<HTMLElement>('.w').forEach((w) => {
          if (offsets.has(Number(w.dataset.o))) {
            w.classList.add('pn');
            added++;
          }
        });
      });
    }
    if (old.length || added) onChange?.();
  }, [rootRef, chapter, loaded, key, enabled, dep]);
}
