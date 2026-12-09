import { useEffect, useMemo, useState } from 'preact/hooks';
import type { BookMeta } from '../../shared/book';
import { langName } from '../../shared/lang';
import type { Repo } from '../../shared/repos';
import { browseRepo, friendlyError, listRepos, saveRepos } from './api';
import { GutenbergSheet } from './GutenbergSheet';
import { Icon } from './Icon';
import { FILTER_LEVELS, levelMatches, levelRank } from './levels';
import { RepoView } from './RepoView';
import { useSheetDrag } from './useSheetDrag';
import { ACCEPT, audioUrlFor, canImport, importFromCatalog, importFromUrl, libraryIdFor, uploadFile, type BuiltinSource, type CatalogLink } from './upload';

interface Entry {
  id: string;
  title: string;
  author: string;
  level: string;
  levelLabel?: string;
  genre?: string;
  description?: string;
  format?: string;
  url: string;
}
/** רשומה אחרי הטעינה: יודעת מאיזה קטלוג באה (בחיפוש משותף מערבבים כמה קטלוגים) */
type Item = Entry & { source: SourceId };

type SourceId = BuiltinSource;
/** לשונית: קטלוג מובנה, מאגר של המשתמש (repo:<id>) או טופס הוספה */
type Tab = SourceId | `repo:${string}` | 'add';

const REPOS_CACHE = 'reader.repos.v1';

const SOURCES: { id: SourceId; label: string; file: string; hint: string; hasLevels: boolean }[] = [
  {
    id: 'english-e-reader',
    label: 'English e-Reader',
    file: 'english-e-reader.json',
    hint: '"ייבוא לספרייה" מוריד את הספר בפורמט EPUB ומוסיף קישור להקראה (MP3) מהאתר.',
    hasLevels: true,
  },
  {
    id: 'gutenberg',
    label: 'Gutenberg',
    file: 'gutenberg.json',
    hint: 'כ-2,000 הספרים הפופולריים ביותר ב-Project Gutenberg (ברשות הציבור). הרמה תופיע בספרייה אחרי הייבוא. לא מצאת? "חיפוש ב-Gutenberg" מחפש בכל האתר.',
    hasLevels: false,
  },
  {
    id: 'standard-ebooks',
    label: 'Standard Ebooks',
    file: 'standard-ebooks.json',
    hint: 'מהדורות מוקפדות של ספרים ברשות הציבור. הרמה תופיע בספרייה אחרי הייבוא.',
    hasLevels: false,
  },
];
const BUILTIN_IDS = SOURCES.map((s) => s.id) as string[];
const isBuiltinTab = (t: Tab): t is SourceId => BUILTIN_IDS.includes(t);

type Sort = 'popular' | 'title' | 'level' | 'author';
const PAGE = 150;

type Sheet = 'link' | 'gutenberg' | null;

export function Catalog(props: { have: Set<string>; onBack: () => void; onUploaded: (b: BookMeta) => void }) {
  const [tab, setTab] = useState<Tab>('english-e-reader');
  const [repos, setRepos] = useState<Repo[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(REPOS_CACHE) ?? '[]') as Repo[];
    } catch {
      return [];
    }
  });
  const [notice, setNotice] = useState<BookMeta | null>(null);
  const isBuiltin = isBuiltinTab(tab);
  const source: SourceId = isBuiltinTab(tab) ? tab : 'english-e-reader';
  const [data, setData] = useState<Partial<Record<SourceId, Item[]>>>({});
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [levels, setLevels] = useState<Set<string>>(new Set());
  const [genre, setGenre] = useState('');
  const [sort, setSort] = useState<Sort>('title');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ id: string; stage: string } | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const src = SOURCES.find((s) => s.id === source)!;
  const term = q.trim().toLowerCase();
  const searching = term.length > 0;

  useEffect(() => {
    listRepos()
      .then((items) => {
        setRepos(items);
        localStorage.setItem(REPOS_CACHE, JSON.stringify(items));
      })
      .catch(() => {});
  }, []);

  /** שמירת מאגר (חדש / שינוי שם / מחיקה) – קודם במסך, ואז בשרת */
  const putRepo = async (r: Repo) => {
    const next = [...repos.filter((x) => x.id !== r.id), r].sort((a, b) => a.createdAt - b.createdAt);
    setRepos(next);
    localStorage.setItem(REPOS_CACHE, JSON.stringify(next));
    await saveRepos([r]);
  };
  const liveRepos = repos.filter((r) => !r.deleted);
  const repo = tab.startsWith('repo:') ? liveRepos.find((r) => `repo:${r.id}` === tab) : undefined;

  /** ספר שיובא: לא באנגלית – קודם מראים הודעה; אחרת פותחים מיד */
  const done = (b: BookMeta) => {
    setSheet(null);
    if (b.lang && b.lang !== 'en') setNotice(b);
    else props.onUploaded(b);
  };

  // קטלוג נטען כשצריך: הלשונית הפתוחה, או כולם כשמחפשים
  const wanted = searching ? SOURCES : isBuiltin ? [src] : [];
  useEffect(() => {
    for (const s of wanted) {
      if (data[s.id]) continue;
      fetch(`${import.meta.env.BASE_URL}catalogs/${s.file}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j: { books: Entry[] }) => setData((d) => ({ ...d, [s.id]: j.books.map((b) => ({ ...b, source: s.id })) })))
        .catch(() => setError('לא ניתן לטעון את הקטלוג'));
    }
  }, [source, isBuiltin, searching]);

  const books = data[source];
  const genres = useMemo(
    () => [...new Set((books ?? []).map((b) => b.genre).filter(Boolean) as string[])].sort(),
    [books],
  );

  const byTitle = (a: Entry, b: Entry) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
  const matches = (b: Entry) => `${b.title} ${b.author}`.toLowerCase().includes(term);

  // תצוגת קטלוג בודד: סינון לפי רמה וז'אנר, ומיון
  const shown = useMemo(() => {
    const list = (books ?? []).filter((b) => (!src.hasLevels || levelMatches(b.level, levels)) && (!genre || b.genre === genre));
    if (sort === 'popular') return list;
    return [...list].sort((a, b) =>
      sort === 'level'
        ? levelRank(a.level) - levelRank(b.level) || byTitle(a, b)
        : sort === 'author'
          ? (a.author || '~').localeCompare(b.author || '~', 'en') || byTitle(a, b)
          : byTitle(a, b),
    );
  }, [books, levels, genre, sort, src]);

  // חיפוש משותף: כל הקטלוגים המובנים יחד
  const found = useMemo(() => {
    if (!searching) return [];
    return SOURCES.flatMap((s) => (data[s.id] ?? []).filter(matches)).sort(byTitle);
  }, [searching, term, data]);
  const searchLoading = searching && SOURCES.some((s) => !data[s.id]) && !error;

  const switchTab = (t: Tab) => {
    setTab(t);
    setQ('');
    setGenre('');
    setLevels(new Set());
    setSort(t === 'gutenberg' ? 'popular' : 'title');
    setOpen(null);
    setError(null);
    setLimit(PAGE);
  };

  const toggleLevel = (l: string) =>
    setLevels((s) => {
      const n = new Set(s);
      if (n.has(l)) n.delete(l);
      else n.add(l);
      return n;
    });

  const linkFor = (e: Item): CatalogLink => ({
    source: e.source,
    id: e.id,
    title: e.title,
    author: e.author,
    level: e.level || undefined,
    url: e.url,
    audioUrl: audioUrlFor(e.source, e.id),
  });

  const run = async (e: Item, job: (onStage: (s: string) => void) => Promise<BookMeta>) => {
    setError(null);
    setBusy({ id: `${e.source}:${e.id}`, stage: 'מתחיל…' });
    try {
      done(await job((stage) => setBusy({ id: `${e.source}:${e.id}`, stage })));
    } catch (err) {
      setError(friendlyError(err, 'הייבוא נכשל'));
    } finally {
      setBusy(null);
    }
  };

  const onImport = (e: Item) => run(e, (st) => importFromCatalog(linkFor(e), st));
  const onFile = (e: Item, file: File | undefined) => {
    if (file) run(e, (st) => uploadFile(file, linkFor(e), st));
  };

  const onUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploading('מתחיל…');
    try {
      done(await uploadFile(file, undefined, setUploading));
    } catch (e) {
      setError(friendlyError(e, 'ההעלאה נכשלה'));
    } finally {
      setUploading(null);
    }
  };

  const row = (e: Item, showSource: boolean) => {
    const key = `${e.source}:${e.id}`;
    const inLib = props.have.has(libraryIdFor(e.source, e.id));
    const isOpen = open === key;
    return (
      <li key={key} class="catalog-item">
        <button class="catalog-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
          {e.level && <span class="level">{e.level}</span>}
          <span class="grow">
            <span class="en sug-title" lang="en">
              {e.title}
            </span>
            <span class="muted small en" lang="en">
              {[e.author, e.genre].filter(Boolean).join(' · ')}
            </span>
            {showSource && <span class="muted small">{SOURCES.find((s) => s.id === e.source)?.label}</span>}
          </span>
          {inLib && <span class="small">בספרייה ✓</span>}
        </button>
        {isOpen && (
          <div class="catalog-detail">
            {e.description && (
              <p class="en small" lang="en">
                {e.description}
              </p>
            )}
            {canImport(e.source, e.id, e.url) && (
              <button class="import-btn" disabled={!!busy} onClick={() => onImport(e)}>
                {busy?.id === key ? busy.stage : inLib ? 'ייבוא מחדש לספרייה' : 'ייבוא לספרייה'}
              </button>
            )}
            <div class="row small-actions">
              <a class="btn secondary" href={e.url} target="_blank" rel="noopener noreferrer">
                פתיחה באתר
              </a>
              <label class={`btn secondary ${busy ? 'disabled' : ''}`}>
                העלאה ידנית של קובץ
                <input
                  type="file"
                  accept={ACCEPT}
                  hidden
                  disabled={!!busy}
                  onChange={(ev) => {
                    const f = ev.currentTarget.files?.[0];
                    ev.currentTarget.value = '';
                    onFile(e, f);
                  }}
                />
              </label>
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <main class="page">
      <div class="row top-row">
        <button class="icon-btn" onClick={props.onBack} aria-label="חזרה לספרייה">
          <Icon name="back" />
        </button>
        <h1>הוספת ספר</h1>
      </div>

      <div class="add-actions">
        <button class="secondary" onClick={() => setSheet('link')}>
          <Icon name="plus" size={16} /> הדבקת קישור
        </button>
        <button class="secondary" onClick={() => setSheet('gutenberg')}>
          <Icon name="books" size={16} /> חיפוש ב-Gutenberg
        </button>
        <label class={`btn secondary ${uploading ? 'disabled' : ''}`}>
          <Icon name="upload" size={16} />
          {uploading ? <span class="busy">{uploading}</span> : 'העלאת קובץ'}
          <input
            type="file"
            accept={ACCEPT}
            hidden
            disabled={!!uploading}
            onChange={(ev) => {
              const f = ev.currentTarget.files?.[0];
              ev.currentTarget.value = '';
              onUpload(f);
            }}
          />
        </label>
      </div>

      {notice && (
        <div class="msg-card" role="alert">
          <p>
            <b>"{notice.title}"</b> יובא לספרייה, אבל הטקסט נראה ב{langName(notice.lang)} ולא באנגלית.
          </p>
          <div class="row">
            <button onClick={() => props.onUploaded(notice)}>פתיחת הספר</button>
            <button class="secondary" onClick={() => setNotice(null)}>
              סגירה
            </button>
          </div>
        </div>
      )}

      <input
        type="search"
        class="en-input catalog-search"
        dir="auto"
        aria-label="חיפוש בכל הקטלוגים"
        placeholder="חיפוש בכל הקטלוגים: שם או מחבר"
        value={q}
        onInput={(e) => {
          setQ(e.currentTarget.value);
          setOpen(null);
          setLimit(PAGE);
        }}
      />

      <div class="tabs" role="tablist" aria-label="מאגרים">
        {SOURCES.map((s) => (
          <button key={s.id} role="tab" aria-selected={!searching && tab === s.id} onClick={() => switchTab(s.id)}>
            {s.label}
          </button>
        ))}
        {liveRepos.map((r) => (
          <button key={r.id} role="tab" aria-selected={!searching && tab === `repo:${r.id}`} onClick={() => switchTab(`repo:${r.id}`)}>
            {r.name}
          </button>
        ))}
        <button role="tab" class="tab-add" aria-selected={!searching && tab === 'add'} onClick={() => switchTab('add')}>
          <Icon name="plus" size={16} /> מאגר
        </button>
      </div>

      {error && (
        <p class="msg bad" role="alert">
          {error}
        </p>
      )}

      {searching && (
        <>
          <p class="muted small">
            {searchLoading ? 'טוען…' : `${found.length} תוצאות בקטלוגים המובנים`}
            {' · '}
            <button class="link-btn" onClick={() => setSheet('gutenberg')}>
              לא מצאת? חיפוש בכל Gutenberg
            </button>
          </p>
          <ul class="catalog-list">{found.slice(0, limit).map((e) => row(e, true))}</ul>
          {found.length > limit && (
            <button class="secondary" onClick={() => setLimit(limit + PAGE)}>
              עוד תוצאות
            </button>
          )}
        </>
      )}

      {!searching && tab === 'add' && (
        <AddRepo
          onAdd={async (r) => {
            await putRepo(r);
            setTab(`repo:${r.id}`);
          }}
        />
      )}

      {!searching && repo && (
        <RepoView
          key={repo.id}
          repo={repo}
          have={props.have}
          onUploaded={done}
          onRename={(name) => putRepo({ ...repo, name, updatedAt: Date.now() })}
          onDelete={async () => {
            await putRepo({ ...repo, deleted: true, updatedAt: Date.now() });
            setTab('english-e-reader');
          }}
        />
      )}

      {!searching && isBuiltin && (
        <>
          <p class="muted small">{src.hint}</p>

          <div class="filters">
            {src.hasLevels && (
              <div class="chips" role="group" aria-label="סינון לפי רמה">
                {FILTER_LEVELS.map((l) => (
                  <button key={l} class="chip" aria-pressed={levels.has(l)} onClick={() => toggleLevel(l)}>
                    {l}
                  </button>
                ))}
              </div>
            )}
            <div class="row">
              {genres.length > 0 && (
                <select
                  class="grow"
                  aria-label="ז'אנר"
                  value={genre}
                  onChange={(e) => {
                    setGenre(e.currentTarget.value);
                    setLimit(PAGE);
                  }}
                >
                  <option value="">כל הז'אנרים</option>
                  {genres.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              )}
              <select class="grow" aria-label="מיון" value={sort} onChange={(e) => setSort(e.currentTarget.value as Sort)}>
                {source === 'gutenberg' && <option value="popular">מיון: פופולריות</option>}
                <option value="title">מיון: שם (א-ב)</option>
                {src.hasLevels && <option value="level">מיון: רמה</option>}
                <option value="author">מיון: מחבר</option>
              </select>
            </div>
          </div>

          {!books && !error && <p class="muted">טוען…</p>}
          {books && (
            <p class="muted small">
              {shown.length} מתוך {books.length} ספרים
            </p>
          )}

          <ul class="catalog-list">{shown.slice(0, limit).map((e) => row(e, false))}</ul>
          {shown.length > limit && (
            <button class="secondary" onClick={() => setLimit(limit + PAGE)}>
              עוד ספרים
            </button>
          )}
        </>
      )}

      {sheet === 'link' && <LinkSheet onClose={() => setSheet(null)} onDone={done} />}
      {sheet === 'gutenberg' && <GutenbergSheet have={props.have} initialQuery={q.trim()} onClose={() => setSheet(null)} onDone={done} />}
    </main>
  );
}

/** חלון "הדבקת קישור": קובץ EPUB / PDF / TXT או דף אינטרנט, מכל מקום */
function LinkSheet(props: { onClose: () => void; onDone: (b: BookMeta) => void }) {
  const drag = useSheetDrag(props.onClose);
  return (
    <div class="overlay" onClick={props.onClose}>
      <div ref={drag.sheetRef} class="sheet settings" role="dialog" aria-label="הדבקת קישור" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-grabber" aria-hidden="true" {...drag.handleProps} />
        <h2>הדבקת קישור</h2>
        <LinkImport onDone={props.onDone} />
      </div>
    </div>
  );
}

/** שדה "ייבוא מקישור": קובץ ספר או דף אינטרנט (ספר ב-Gutenberg מזוהה אוטומטית) */
function LinkImport(props: { onDone: (b: BookMeta) => void }) {
  const [url, setUrl] = useState('');
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (ev: Event) => {
    ev.preventDefault();
    if (!url.trim() || stage) return;
    setError(null);
    setStage('מתחיל…');
    try {
      const book = await importFromUrl(url, undefined, setStage);
      setUrl('');
      props.onDone(book);
    } catch (e) {
      setError(friendlyError(e, 'הייבוא נכשל'));
    } finally {
      setStage(null);
    }
  };

  return (
    <form class="link-import" onSubmit={go}>
      <label class="small muted" for="link-import-url">
        קישור לקובץ EPUB / PDF / TXT או לדף אינטרנט, מכל מקום
      </label>
      <div class="row">
        <input
          id="link-import-url"
          type="url"
          class="en-input grow"
          dir="ltr"
          inputMode="url"
          placeholder="https://"
          value={url}
          disabled={!!stage}
          onInput={(e) => setUrl(e.currentTarget.value)}
        />
        <button type="submit" disabled={!url.trim() || !!stage}>
          {stage ?? 'ייבוא'}
        </button>
      </div>
      {error && (
        <p class="msg bad" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

const newRepoId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

/** הוספת מאגר: בודקים שהכתובת נטענת, ומציעים את שם המאגר מהמקור */
function AddRepo(props: { onAdd: (r: Repo) => Promise<void> }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (ev: Event) => {
    ev.preventDefault();
    const u = url.trim();
    if (!u || busy) return;
    setBusy(true);
    setError(null);
    try {
      const listing = await browseRepo(u);
      if (!listing.entries.length) throw new Error('לא נמצאו בכתובת הזו ספרים או תיקיות.');
      const now = Date.now();
      await props.onAdd({ id: newRepoId(), name: (name.trim() || listing.title).slice(0, 60), url: u, createdAt: now, updatedAt: now, deleted: false });
    } catch (e) {
      setError(friendlyError(e, 'לא הצלחתי לטעון את המאגר'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="add-repo" onSubmit={add}>
      <p class="muted small">
        אפשר להוסיף תיקיית Google Drive ציבורית, קטלוג OPDS (למשל של Gutenberg או של ספרייה דיגיטלית), או כל דף שיש בו קישורים לקובצי
        EPUB / PDF / TXT. המאגר יופיע כלשונית, בכל המכשירים.
      </p>
      <label class="small" for="repo-url">
        כתובת המאגר
      </label>
      <input id="repo-url" type="url" class="en-input" dir="ltr" placeholder="https://" value={url} onInput={(e) => setUrl(e.currentTarget.value)} />
      <label class="small" for="repo-name">
        שם הלשונית (לא חובה)
      </label>
      <input id="repo-name" type="text" maxLength={60} value={name} onInput={(e) => setName(e.currentTarget.value)} />
      <button type="submit" disabled={!url.trim() || busy}>
        {busy ? 'בודק את המאגר…' : 'הוספת המאגר'}
      </button>
      {error && (
        <p class="msg bad" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
