import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { parseSentenceId, type BookMeta } from '../../shared/book';
import { deleteBook, friendlyError, getBook, importBook, listBooks, searchGutenberg, type SearchResult } from './api';
import { isVocabProfile } from '../../shared/cefr';
import { bookLevel, FILTER_LEVELS } from './levels';
import { learnedForms, unknownOf } from './difficulty';
import { idbGet } from './idb';
import type { SavedWord } from '../../shared/words';
import { EMPTY_FILTER, filterAndSort, isFiltering, type LengthBucket, type MySort, type ReadState, type ShelfFilter } from './shelfFilter';
import { langName } from '../../shared/lang';
import { Cover } from './Cover';
import { Icon } from './Icon';
import { PracticeBanner } from './practice/PracticeBanner';
import { Brand } from './Logo';
import { useSheetDrag } from './useSheetDrag';
import { currentWpm, timeLeftLabel } from './pace';
import { DONE_PERCENT } from './shelfFilter';
import { loadLocalPosition } from './position';
import { ACCEPT, uploadFile } from './upload';

const SORTS: { value: MySort; label: string }[] = [
  { value: 'recent', label: 'נוסף לאחרונה' },
  { value: 'opened', label: 'נפתח לאחרונה' },
  { value: 'title', label: 'שם (א-ב)' },
  { value: 'level', label: 'רמה' },
  { value: 'unknown', label: 'מילים לא מוכרות (מהמעט)' },
  { value: 'length', label: 'אורך (מהקצר)' },
];
const LENGTHS: { value: Exclude<LengthBucket, ''>; label: string }[] = [
  { value: 'short', label: 'קצר' },
  { value: 'medium', label: 'בינוני' },
  { value: 'long', label: 'ארוך' },
];
const STATES: { value: Exclude<ReadState, ''>; label: string }[] = [
  { value: 'unread', label: 'לא התחלתי' },
  { value: 'reading', label: 'באמצע' },
  { value: 'done', label: 'סיימתי' },
];
const FILTER_KEY = 'reader.libraryFilter';

function loadFilter(): ShelfFilter {
  try {
    return { ...EMPTY_FILTER, ...JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') };
  } catch {
    return EMPTY_FILTER;
  }
}

/** אחוז הקריאה שנשמר בפעם האחרונה שהספר היה פתוח */
function readPercent(bookId: string): number | null {
  try {
    const v = localStorage.getItem(`reader.progress.${bookId}`);
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}
const SORT_KEY = 'reader.librarySort';

const OPENED_KEY = (id: string) => `reader.lastOpened.${id}`;
function lastOpened(id: string): number {
  try {
    return Number(localStorage.getItem(OPENED_KEY(id))) || 0;
  } catch {
    return 0;
  }
}
function markOpened(id: string) {
  try {
    localStorage.setItem(OPENED_KEY(id), String(Date.now()));
  } catch {
    /* ignore */
  }
}

/** "פרק 3 מתוך 12" לפי המיקום השמור */
function chapterNote(b: BookMeta): string {
  const pos = loadLocalPosition(b.id);
  const ch = pos ? parseSentenceId(pos.sentenceId)?.c : undefined;
  return ch === undefined ? `${b.chapterCount} פרקים` : `פרק ${ch + 1} מתוך ${b.chapterCount}`;
}

// ספרים קלים יחסית ברשות הציבור, לפי רמה (הערכה גסה; אלה גרסאות מקוריות, לא מפושטות).
const SUGGESTIONS = [
  { id: 14838, title: 'The Tale of Peter Rabbit', author: 'Beatrix Potter', level: 'A2', note: 'קצר מאוד' },
  { id: 11757, title: 'The Velveteen Rabbit', author: 'Margery Williams', level: 'A2–B1', note: 'סיפור קצר' },
  { id: 11339, title: 'Aesop’s Fables', author: 'Aesop', level: 'A2–B1', note: 'משלים קצרים' },
  { id: 7256, title: 'The Gift of the Magi', author: 'O. Henry', level: 'B1', note: 'סיפור קצר' },
  { id: 55, title: 'The Wonderful Wizard of Oz', author: 'L. Frank Baum', level: 'B1', note: 'ספר מלא' },
  { id: 500, title: 'The Adventures of Pinocchio', author: 'Carlo Collodi', level: 'B1', note: 'ספר מלא' },
  { id: 501, title: 'The Story of Doctor Dolittle', author: 'Hugh Lofting', level: 'B1', note: 'ספר מלא' },
];

interface Props {
  onOpen: (b: BookMeta) => void;
  onOpenSettings: () => void;
  onOpenCatalog: (have: Set<string>) => void;
  onOpenWords: () => void;
  onPractice: () => void;
  newPerDay: number;
  /** עד איזו רמה המילים נחשבות מוכרות (מההגדרות) */
  knownLevel: number;
}

export function Library({ onOpen: openBook, onOpenSettings, onOpenCatalog, onOpenWords, onPractice, newPerDay, knownLevel }: Props) {
  const onOpen = (b: BookMeta) => {
    markOpened(b.id);
    openBook(b);
  };
  const [books, setBooks] = useState<BookMeta[] | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [mySort, setMySort] = useState<MySort>(() => {
    try {
      const v = localStorage.getItem(SORT_KEY) as MySort;
      return SORTS.some((s) => s.value === v) ? v : 'recent';
    } catch {
      return 'recent';
    }
  });
  const [filter, setFilterState] = useState<ShelfFilter>(loadFilter);
  const [filterOpen, setFilterOpen] = useState(() => isFiltering(loadFilter()));
  const setFilter = (f: ShelfFilter) => {
    setFilterState(f);
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(f));
    } catch {
      /* ignore */
    }
  };
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState<number | null>(null);
  const [byNumber, setByNumber] = useState('');
  // אזור ההוספה מקופל כשיש ספרים; תפריט מחיקה פתוח לספר אחד
  const [addOpen, setAddOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const addDrag = useSheetDrag(() => setAddOpen(false));

  const refresh = () =>
    listBooks()
      .then(setBooks)
      .catch((e: Error) => setError(friendlyError(e)));

  useEffect(() => {
    refresh();
  }, []);

  // ספרים ישנים בלי רמה משוערת: מבקשים כל אחד בנפרד (השרת מחשב ושומר), ברקע ובזה אחר זה.
  // ספר שנכשל פשוט נשאר בלי רמה עד הטעינה הבאה.
  const missingVocab = books?.filter((b) => !isVocabProfile(b.vocab)).map((b) => b.id).join(',') ?? '';
  // ספרים שכבר התבקשו (גם אם נכשלו) – כל ספר פעם אחת לכל פתיחה של הספרייה
  const vocabTried = useRef(new Set<string>());
  useEffect(() => {
    const ids = missingVocab.split(',').filter((id) => id && !vocabTried.current.has(id));
    ids.forEach((id) => vocabTried.current.add(id));
    (async () => {
      for (const id of ids) {
        try {
          const fresh = await getBook(id);
          if (isVocabProfile(fresh.vocab)) setBooks((list) => list && list.map((b) => (b.id === id ? fresh : b)));
        } catch {
          /* ממשיכים לספר הבא */
        }
      }
    })();
  }, [missingVocab]);

  // המילים שכבר נלמדו (מהמכשיר) – יורדות מאחוז המילים הלא מוכרות
  const [learned, setLearned] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    idbGet<{ items: SavedWord[] }>('words')
      .then((s) => s && setLearned(learnedForms(s.items)))
      .catch(() => {});
  }, []);
  const unknown = (b: BookMeta) => unknownOf(b, knownLevel, learned);

  const doImport = async (id: number, hint?: { title: string; author: string }) => {
    setImporting(id);
    setError(null);
    try {
      const book = await importBook(id, hint);
      await refresh();
      setResults(null);
      setQuery('');
      setByNumber('');
      onOpen(book);
    } catch (e) {
      setError(friendlyError(e, 'הייבוא נכשל'));
    } finally {
      setImporting(null);
    }
  };

  const doSearch = async (e: Event) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setError(null);
    try {
      setResults(await searchGutenberg(query.trim()));
    } catch (err) {
      setError(friendlyError(err, 'החיפוש נכשל'));
    } finally {
      setSearching(false);
    }
  };

  const have = new Set(books?.map((b) => b.id));
  // קצב הקריאה שלי (או ברירת מחדל עד שיש מדידות) – נקרא מחדש בכל טעינת ספרייה
  const pace = useMemo(currentWpm, [books]);
  const timeNote = (b: BookMeta, pct: number | null) =>
    pct && pct >= DONE_PERCENT
      ? 'נקרא'
      : pct
        ? `${pct}% · עוד ${timeLeftLabel(b.wordCount, pct, pace.wpm)}`
        : `${timeLeftLabel(b.wordCount, null, pace.wpm)} קריאה`;

  const sorted = useMemo(
    () =>
      books &&
      filterAndSort(books, filter, mySort, {
        percent: readPercent,
        lastOpened: (id) => Math.max(loadLocalPosition(id)?.updatedAt ?? 0, lastOpened(id)),
        unknown,
      }),
    [books, mySort, filter, knownLevel, learned],
  );

  const onUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploading('מתחיל…');
    try {
      const book = await uploadFile(file, undefined, setUploading);
      await refresh();
      onOpen(book);
    } catch (e) {
      setError(friendlyError(e, 'ההעלאה נכשלה'));
    } finally {
      setUploading(null);
    }
  };

  // הספר שנקרא לאחרונה (לפי המיקום השמור במכשיר) – בכרטיס "ממשיכים לקרוא"
  const current = useMemo(() => {
    if (!books?.length) return null;
    let best: { b: BookMeta; t: number } | null = null;
    for (const b of books) {
      const t = Math.max(loadLocalPosition(b.id)?.updatedAt ?? 0, lastOpened(b.id));
      if (t && (!best || t > best.t)) best = { b, t };
    }
    return best?.b ?? null;
  }, [books]);
  // בזמן סינון גם הספר הנוכחי מופיע במדף, כדי שהתוצאה תהיה שלמה
  const filtering = isFiltering(filter);
  const shelf = (filtering ? sorted : sorted?.filter((b) => b.id !== current?.id)) ?? null;
  const showControls = !!books && books.length > 2;

  const toDelete = books?.find((b) => b.id === menuFor);

  const removeBook = async (b: BookMeta) => {
    setMenuFor(null);
    await deleteBook(b.id).catch(() => {});
    refresh();
  };

  const addBlock = (
    <>
      <div class="add-row">
        <button class="secondary" onClick={() => onOpenCatalog(have)}>
          <Icon name="books" size={18} />
          קטלוגים: ספרים לפי רמה
        </button>
        <label class={`btn secondary ${uploading ? 'disabled' : ''}`}>
          <Icon name="upload" size={18} />
          {uploading ? <span class="busy">{uploading}</span> : 'העלאת קובץ: EPUB, PDF או TXT'}
          <input
            type="file"
            accept={ACCEPT}
            hidden
            disabled={!!uploading}
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              onUpload(f);
            }}
          />
        </label>
      </div>

      <section class="card" aria-labelledby="h-add">
        <h2 id="h-add">הוספת ספר מ-Project Gutenberg</h2>

        {SUGGESTIONS.some((s) => !have.has(`gutenberg-${s.id}`)) && (
          <>
            <h3 class="sub-h">מומלצים לרמה בינונית</h3>
            <ul class="suggestions">
              {SUGGESTIONS.filter((s) => !have.has(`gutenberg-${s.id}`)).map((s) => (
                <li key={s.id}>
                  <button
                    class="suggestion"
                    disabled={importing !== null}
                    onClick={() => doImport(s.id, { title: s.title, author: s.author })}
                  >
                    <span class="level">{s.level}</span>
                    <span class="grow">
                      <span class="en sug-title" lang="en">
                        {s.title}
                      </span>
                      <span class="muted small">
                        {importing === s.id ? <span class="busy">מייבא… זה לוקח כחצי דקה</span> : `${s.author} · ${s.note}`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <h3 class="sub-h">חיפוש ב-Gutenberg</h3>
          </>
        )}

        <form class="row" onSubmit={doSearch}>
          <input
            type="search"
            class="grow en-input"
            dir="auto"
            placeholder="שם ספר או סופר באנגלית"
            value={query}
            onInput={(e) => setQuery(e.currentTarget.value)}
          />
          <button type="submit" disabled={searching || !query.trim()}>
            {searching ? <span class="busy">מחפש…</span> : 'חיפוש'}
          </button>
        </form>

        {results && results.length === 0 && <p class="muted">לא נמצאו ספרים.</p>}
        {results && results.length > 0 && (
          <ul class="results">
            {results.map((r) => (
              <li key={r.gutenbergId}>
                <div class="grow">
                  <div class="en" lang="en">
                    {r.title}
                  </div>
                  <div class="muted en" lang="en">
                    {r.author}
                  </div>
                </div>
                <button
                  class="secondary"
                  disabled={importing !== null || have.has(`gutenberg-${r.gutenbergId}`)}
                  onClick={() => doImport(r.gutenbergId, { title: r.title, author: r.author })}
                >
                  {have.has(`gutenberg-${r.gutenbergId}`) ? 'קיים' : importing === r.gutenbergId ? <span class="busy">מייבא…</span> : 'ייבוא'}
                </button>
              </li>
            ))}
          </ul>
        )}

        <details class="by-number">
          <summary>ייבוא לפי מספר ספר ב-Gutenberg</summary>
          <form
            class="row"
            onSubmit={(e) => {
              e.preventDefault();
              const n = parseInt(byNumber, 10);
              if (n > 0) doImport(n);
            }}
          >
            <input
              type="text"
              inputMode="numeric"
              class="grow"
              placeholder="למשל 1513"
              value={byNumber}
              onInput={(e) => setByNumber(e.currentTarget.value.replace(/\D/g, ''))}
            />
            <button type="submit" disabled={importing !== null || !byNumber}>
              {importing !== null ? <span class="busy">מייבא…</span> : 'ייבוא'}
            </button>
          </form>
          <p class="muted small">המספר מופיע בכתובת הספר באתר: gutenberg.org/ebooks/1513</p>
        </details>
      </section>
    </>
  );

  return (
    <main class="page library">
      <div class="row top-row">
        <Brand />
        <span class="spacer" />
        <button class="icon-btn" onClick={() => setAddOpen(!addOpen)} aria-expanded={addOpen} aria-label="הוספת ספר">
          <Icon name="plus" />
        </button>
        <button class="icon-btn" onClick={onOpenWords} aria-label="המילים שלי">
          <Icon name="star" />
        </button>
        <button class="icon-btn" onClick={onOpenSettings} aria-label="הגדרות">
          <Icon name="settings" />
        </button>
      </div>

      {error && (
        <p class="msg bad" role="alert">
          {error}
        </p>
      )}

      {books === null && !error && <p class="muted">טוען…</p>}

      <PracticeBanner newPerDay={newPerDay} onPractice={onPractice} />

      {current && (
        <section class="continue" aria-label="ממשיכים לקרוא">
          <button class="continue-card" onClick={() => onOpen(current)}>
            <Cover book={current} size="lg" />
            <span class="continue-body">
              <span class="eyebrow">ממשיכים לקרוא</span>
              <span class="continue-title en" lang="en">
                {current.title}
              </span>
              {current.author && (
                <span class="continue-author en" lang="en">
                  {current.author}
                </span>
              )}
              <span class="continue-progress">
                <span class="pbar">
                  <span style={{ width: `${readPercent(current.id) ?? 0}%` }} />
                </span>
                <span class="muted small">
                  {readPercent(current.id) ?? 0}% · {chapterNote(current)}
                  {(readPercent(current.id) ?? 0) < DONE_PERCENT &&
                    ` · נשארו ${timeLeftLabel(current.wordCount, readPercent(current.id), pace.wpm)}`}
                </span>
              </span>
              <span class="btn continue-cta">המשך קריאה</span>
            </span>
          </button>
        </section>
      )}

      {current && (
        <p class="current-actions">
          <button class="link-btn" onClick={() => setMenuFor(current.id)}>
            <Icon name="trash" size={16} />
            מחיקת הספר הנוכחי
          </button>
        </p>
      )}

      {shelf && (shelf.length > 0 || filtering) && (
        <section aria-labelledby="h-books">
          <div class="row shelf-head">
            <h2 id="h-books">{filtering ? 'תוצאות הסינון' : current ? 'עוד בספרייה' : 'הספרים שלי'}</h2>
            <span class="spacer" />
            {showControls && (
              <button
                class={`icon-btn filter-btn ${filtering ? 'active' : ''}`}
                aria-label="סינון"
                aria-expanded={filterOpen}
                onClick={() => setFilterOpen(!filterOpen)}
              >
                <Icon name="filter" size={18} />
              </button>
            )}
            {showControls && (
              <select
                class="sort-select"
                aria-label="מיון הספרים שלי"
                value={mySort}
                onChange={(e) => {
                  const v = e.currentTarget.value as MySort;
                  setMySort(v);
                  try {
                    localStorage.setItem(SORT_KEY, v);
                  } catch {
                    /* ignore */
                  }
                }}
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          {showControls && filterOpen && (
            <div class="filters shelf-filters">
              <FilterChips
                label="רמה"
                options={FILTER_LEVELS.map((l) => ({ value: l, label: l }))}
                value={filter.level}
                onChange={(level) => setFilter({ ...filter, level })}
              />
              <FilterChips label="אורך" options={LENGTHS} value={filter.length} onChange={(length) => setFilter({ ...filter, length })} />
              <FilterChips label="התקדמות" options={STATES} value={filter.state} onChange={(state) => setFilter({ ...filter, state })} />
              {filtering && (
                <button class="link-btn" onClick={() => setFilter(EMPTY_FILTER)}>
                  ניקוי הסינון
                </button>
              )}
            </div>
          )}
          {shelf.length === 0 && <p class="muted">אין ספרים שמתאימים לסינון.</p>}
          <ul class="shelf">
            {shelf.map((b) => {
              const pct = readPercent(b.id);
              const lv = bookLevel(b);
              const unk = unknown(b);
              return (
                <li key={b.id} class="shelf-item">
                  <button class="shelf-open" onClick={() => onOpen(b)}>
                    <Cover book={b} />
                    {lv.level && (
                      <span
                        class={`level cover-level ${lv.estimated ? 'estimated' : ''}`}
                        title={lv.estimated ? 'רמה משוערת לפי רשימות המילים' : undefined}
                      >
                        {/* bdi: בלי זה הכיוון מימין לשמאל מציג "B1~" */}
                        <bdi>{lv.estimated ? `~${lv.level}` : lv.level}</bdi>
                      </span>
                    )}
                    <span class="shelf-title en" lang="en">
                      {b.title}
                    </span>
                    <span class="shelf-meta" title={`${Math.max(1, Math.round(b.wordCount / 1000))} אלף מילים`}>
                      {timeNote(b, pct)}
                    </span>
                    {unk !== null && (
                      <span class="shelf-meta">{unk}% מילים לא מוכרות</span>
                    )}
                    {b.lang && b.lang !== 'en' && (
                      <span class="lang-badge" title="הטקסט לא באנגלית">
                        {langName(b.lang)} · לא באנגלית
                      </span>
                    )}
                  </button>
                  <button
                    class="icon-btn shelf-more"
                    aria-label={`אפשרויות עבור ${b.title}`}
                    aria-haspopup="dialog"
                    onClick={() => setMenuFor(b.id)}
                  >
                    <Icon name="more" size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {books?.length === 0 && (
        <section class="empty">
          <h2>הספרייה שלך מחכה לספר הראשון</h2>
          <p class="muted">אפשר לבחור ספר לפי רמה מהקטלוגים, לייבא מ-Gutenberg, או להעלות קובץ EPUB, PDF או TXT.</p>
        </section>
      )}

      {books?.length === 0 && addBlock}
      {toDelete && <ConfirmDelete book={toDelete} onDelete={() => removeBook(toDelete)} onClose={() => setMenuFor(null)} />}

      {addOpen && books && books.length > 0 && (
        <div class="overlay" onClick={() => setAddOpen(false)}>
          <div ref={addDrag.sheetRef} class="sheet add-sheet" role="dialog" aria-label="הוספת ספר" onClick={(e) => e.stopPropagation()}>
            <div class="sheet-grabber" aria-hidden="true" {...addDrag.handleProps} />
            <div class="sheet-head" {...addDrag.handleProps}>
              <h2>הוספת ספר</h2>
              <span class="spacer" />
              <button class="icon-btn" aria-label="סגירה" onClick={() => setAddOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            {addBlock}
          </div>
        </div>
      )}
    </main>
  );
}

/** קבוצת כפתורי סינון; לחיצה על הכפתור הפעיל מבטלת אותו */
function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | '';
  onChange: (v: T | '') => void;
}) {
  return (
    <div class="chips" role="group" aria-label={label}>
      <span class="chips-label muted small">{label}</span>
      {options.map((o) => (
        <button key={o.value} class="chip" aria-pressed={value === o.value} onClick={() => onChange(value === o.value ? '' : o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** אישור מחיקה בגיליון תחתון – שם ארוך לא דוחס את הכפתורים */
function ConfirmDelete({ book, onDelete, onClose }: { book: BookMeta; onDelete: () => void; onClose: () => void }) {
  const drag = useSheetDrag(onClose);
  return (
    <div class="overlay" onClick={onClose}>
      <div ref={drag.sheetRef} class="sheet" role="alertdialog" aria-label="מחיקה מהספרייה" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-grabber" aria-hidden="true" {...drag.handleProps} />
        <p class="muted small" style={{ textAlign: 'center' }}>
          למחוק מהספרייה?
        </p>
        <p class="confirm-title" dir="auto">
          {book.title}
        </p>
        <div class="confirm-actions">
          <button class="danger" onClick={onDelete}>
            מחיקה
          </button>
          <button class="secondary" onClick={onClose}>
            ביטול
          </button>
        </div>
      </div>
    </div>
  );
}
