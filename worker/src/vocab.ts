// פרופיל המילים של ספר (רמת CEFR משוערת) – מחושב בשמירה, ולספרים ישנים פעם אחת בהשלמה.

import data from '../../shared/cefr-words.json';
import { buildLexicon, isVocabProfile, vocabProfile, type Lexicon } from '../../shared/cefr';
import type { BookMeta, Chapter } from '../../shared/book';
import { getChapter } from './store';

let lex: Lexicon | null = null;
const lexicon = () => (lex ??= buildLexicon(data));

export function withVocab(meta: BookMeta, chapters: Chapter[]): BookMeta {
  return { ...meta, vocab: vocabProfile(chapters, lexicon()) };
}

export function hasVocab(meta: BookMeta): boolean {
  return isVocabProfile(meta.vocab);
}

/** ספר בלי פרופיל (או בגרסה ישנה) – מחשבים מהפרקים ושומרים */
export async function ensureVocab(db: D1Database, meta: BookMeta): Promise<BookMeta> {
  if (hasVocab(meta)) return meta;
  const chapters: Chapter[] = [];
  for (let i = 0; i < meta.chapterCount; i++) {
    const ch = await getChapter(db, meta.id, i);
    if (ch) chapters.push(ch);
  }
  if (!chapters.length) return meta;
  const updated = withVocab(meta, chapters);
  await db.prepare('UPDATE books SET meta = ? WHERE id = ?').bind(JSON.stringify(updated), meta.id).run();
  return updated;
}
