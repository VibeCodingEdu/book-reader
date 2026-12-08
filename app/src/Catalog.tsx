import { useEffect, useMemo, useState } from 'preact/hooks';
import type { BookMeta } from '../../shared/book';
import { langName } from '../../shared/lang';
import type { Repo } from '../../shared/repos';
import { browseRepo, friendlyError, listRepos, saveRepos } from './api';
import { Icon } from './Icon';
import { FILTER_LEVELS, levelMatches, levelRank } from './levels';
import { RepoView } from './RepoView';
import { ACCEPT, audioUrlFor, directFileUrl, importFromCatalog, importFromUrl, uploadFile, type BuiltinSource, type CatalogLink } from './upload';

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

type SourceId = BuiltinSource;
/** לשונית: קטלוג מובנה, מאגר של המשתמש (repo:<id>) או טופס הוספה */
type Tab = SourceId | `repo:${string}` | 'add';

const REPOS_CACHE = 'reader.repos.v1';


const SOURCES: { id: SourceId; label: string; file: string; hint: string }[] = [
  {
    id: 'english-e-reader',
    label: 'English e-Reader',
    file: 'english-e-reader.json',
    hint: '"ייבוא לספרייה" מוריד את הספר בפורמט EPUB ומוסיף קישור להקראה (MP3) מהאתר.',
  },
  {
    id: 'learnenglishteam',
    label: 'Learn English Team',
    file: 'learnenglishteam.json',
    hint: 'הספרים באתר הם קובצי PDF. "ייבוא לספרייה" מוריד ומפענח אותם.',
  },
];

type Sort = 'title' | 'level' | 'author';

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
  const source: SourceId = tab === 'english-e-reader' || tab === 'learnenglishteam' ? tab : 'english-e-reader';
  const isBuiltin = tab === 'english-e-reader' || tab === 'learnenglishteam';
  const [data, setData] = useState<Record<string, Entry[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [levels, setLevels] = useState<Set<string>>(new Set());
  const [genre, setGenre] = useState('');
  const [sort, setSort] = useState<Sort>('title');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ id: string; stage: string } | null>(null);

  const src = SOURCES.find((s) => s.id === source)!;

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
    if (b.lang && b.lang !== 'en') setNotice(b);
    else props.onUploaded(b);
  };

  useEffect(() => {
    if (!isBuiltin || data[source]) return;
    fetch(`${import.meta.env.BASE_URL}catalogs/${src.file}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { books: Entry[] }) => setData((d) => ({ ...d, [source]: j.books })))
      .catch(() => setError('לא ניתן לטעון את הקטלוג'));
  }, [source, isBuiltin]);

  const books = data[source];
  const genres = useMemo(
    () => [...new Set((books ?? []).map((b) => b.genre).filter(Boolean) as string[])].sort(),
    [books],
  );

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (books ?? []).filter(
      (b) =>
        levelMatches(b.level, levels) &&
        (!genre || b.genre === genre) &&
        (!term || `${b.title} ${b.author}`.toLowerCase().includes(term)),
    );
    const byTitle = (a: Entry, b: Entry) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
    return list.sort((a, b) =>
      sort === 'level'
        ? levelRank(a.level) - levelRank(b.level) || byTitle(a, b)
        : sort === 'author'
          ? (a.author || '~').localeCompare(b.author || '~', 'en') || byTitle(a, b)
          : byTitle(a, b),
    );
  }, [books, q, levels, genre, sort]);

  const switchTab = (t: Tab) => {
    setTab(t);
    setGenre('');
    setOpen(null);
    setError(null);
  };

  const toggleLevel = (l: string) =>
    setLevels((s) => {
      const n = new Set(s);
      if (n.has(l)) n.delete(l);
      else n.add(l);
      return n;
    });

  const linkFor = (e: Entry): CatalogLink => ({
    source,
    id: e.id,
    title: e.title,
    author: e.author,
    level: e.level,
    url: e.url,
    audioUrl: audioUrlFor(source, e.id),
  });

  const run = async (e: Entry, job: (onStage: (s: string) => void) => Promise<BookMeta>) => {
    setError(null);
    setBusy({ id: e.id, stage: 'מתחיל…' });
    try {
      done(await job((stage) => setBusy({ id: e.id, stage })));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'הייבוא נכשל');
    } finally {
      setBusy(null);
    }
  };

  const onImport = (e: Entry) => run(e, (st) => importFromCatalog(linkFor(e), st));
  const onFile = (e: Entry, file: File | undefined) => {
    if (file) run(e, (st) => uploadFile(file, linkFor(e), st));
  };

  return (
    <main class="page">
      <div class="row top-row">
        <button class="icon-btn" onClick={props.onBack} aria-label="חזרה לספרייה">
          <Icon name="back" />
        </button>
        <h1>קטלוגים</h1>
      </div>

      <LinkImport onDone={done} />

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

      <div class="tabs" role="tablist" aria-label="מאגרים">
        {SOURCES.map((s) => (
          <button key={s.id} role="tab" aria-selected={tab === s.id} onClick={() => switchTab(s.id)}>
            {s.label}
          </button>
        ))}
        {liveRepos.map((r) => (
          <button key={r.id} role="tab" aria-selected={tab === `repo:${r.id}`} onClick={() => switchTab(`repo:${r.id}`)}>
            {r.name}
          </button>
        ))}
        <button role="tab" class="tab-add" aria-selected={tab === 'add'} onClick={() => switchTab('add')}>
          <Icon name="plus" size={16} /> מאגר
        </button>
      </div>

      {tab === 'add' && (
        <AddRepo
          onAdd={async (r) => {
            await putRepo(r);
            setTab(`repo:${r.id}`);
          }}
        />
      )}

      {repo && (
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

      {isBuiltin && (
        <>
      <p class="muted small">{src.hint}</p>

      <div class="filters">
        <input
          type="search"
          class="en-input"
          dir="auto"
          placeholder="חיפוש לפי שם או מחבר"
          value={q}
          onInput={(e) => setQ(e.currentTarget.value)}
        />
        <div class="chips" role="group" aria-label="סינון לפי רמה">
          {FILTER_LEVELS.map((l) => (
            <button key={l} class="chip" aria-pressed={levels.has(l)} onClick={() => toggleLevel(l)}>
              {l}
            </button>
          ))}
        </div>
        <div class="row">
          {genres.length > 0 && (
            <select class="grow" aria-label="ז'אנר" value={genre} onChange={(e) => setGenre(e.currentTarget.value)}>
              <option value="">כל הז'אנרים</option>
              {genres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}
          <select class="grow" aria-label="מיון" value={sort} onChange={(e) => setSort(e.currentTarget.value as Sort)}>
            <option value="title">מיון: שם (א-ב)</option>
            <option value="level">מיון: רמה</option>
            <option value="author">מיון: מחבר</option>
          </select>
        </div>
      </div>

      {error && (
        <p class="msg bad" role="alert">
          {error}
        </p>
      )}
      {!books && !error && <p class="muted">טוען…</p>}
      {books && (
        <p class="muted small">
          {shown.length} מתוך {books.length} ספרים
        </p>
      )}

      <ul class="catalog-list">
        {shown.map((e) => {
          const inLib = props.have.has(`${source}-${e.id}`);
          const isOpen = open === e.id;
          return (
            <li key={e.id} class="catalog-item">
              <button class="catalog-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.id)}>
                <span class="level">{e.level || '?'}</span>
                <span class="grow">
                  <span class="en sug-title" lang="en">
                    {e.title}
                  </span>
                  <span class="muted small en" lang="en">
                    {[e.author, e.genre].filter(Boolean).join(' · ')}
                  </span>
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
                  {directFileUrl(source, e.id, e.url) && (
                    <button class="import-btn" disabled={!!busy} onClick={() => onImport(e)}>
                      {busy?.id === e.id ? busy.stage : inLib ? 'ייבוא מחדש לספרייה' : 'ייבוא לספרייה'}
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
        })}
      </ul>
        </>
      )}
    </main>
  );
}

/** שדה "ייבוא מקישור": קובץ ספר, דף אינטרנט או ספר ב-Gutenberg */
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
        ייבוא מקישור: קובץ EPUB / PDF / TXT, דף אינטרנט או ספר ב-Gutenberg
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
