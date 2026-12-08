// לשונית של מאגר שהמשתמש הוסיף: עיון בתיקיות, חיפוש, ייבוא בלחיצה, שינוי שם ומחיקה.

import { useEffect, useMemo, useState } from 'preact/hooks';
import type { BookMeta } from '../../shared/book';
import type { Repo, RepoEntry, RepoListing } from '../../shared/repos';
import { gutenbergIdFromUrl } from '../../shared/links';
import { browseRepo, friendlyError } from './api';
import { idbGet, idbSet } from './idb';
import { importFromUrl } from './upload';

interface Props {
  repo: Repo;
  have: Set<string>;
  onUploaded: (b: BookMeta) => void;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
}

const cacheKey = (url: string) => `repo-listing:${url}`;

export function RepoView({ repo, have, onUploaded, onRename, onDelete }: Props) {
  // מסלול העיון: השורש, ואחריו התיקיות שנכנסנו אליהן
  const [path, setPath] = useState<{ url: string; title: string }[]>([{ url: repo.url, title: repo.name }]);
  const [listings, setListings] = useState<Record<string, RepoListing>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ id: string; stage: string } | null>(null);
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [newName, setNewName] = useState(repo.name);

  const here = path[path.length - 1];
  const listing = listings[here.url];

  // קודם מהזיכרון במכשיר (מיד), ואז רענון מהמקור
  const load = async (url: string) => {
    setError(null);
    setLoading(true);
    const cached = await idbGet<RepoListing>(cacheKey(url)).catch(() => undefined);
    if (cached) setListings((l) => ({ ...l, [url]: l[url] ?? cached }));
    try {
      const fresh = await browseRepo(url);
      setListings((l) => ({ ...l, [url]: fresh }));
      idbSet(cacheKey(url), fresh).catch(() => {});
    } catch (e) {
      setError(friendlyError(e, 'טעינת המאגר נכשלה'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(here.url);
    setQ('');
    setOpen(null);
  }, [here.url]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (listing?.entries ?? []).filter((e) => !term || `${e.title} ${e.author}`.toLowerCase().includes(term));
  }, [listing, q]);

  const source = `repo-${repo.id}`;

  const onImport = async (e: RepoEntry) => {
    setError(null);
    setBusy({ id: e.id, stage: 'מתחיל…' });
    try {
      const book = await importFromUrl(e.url, { source, id: e.id, title: e.title, author: e.author, url: e.url }, (stage) =>
        setBusy({ id: e.id, stage }),
      );
      onUploaded(book);
    } catch (err) {
      setError(friendlyError(err, 'הייבוא נכשל'));
    } finally {
      setBusy(null);
    }
  };

  const books = listing?.entries.filter((e) => e.kind === 'book').length ?? 0;

  return (
    <section class="repo-view">
      {mode === 'view' && (
        <div class="row repo-actions">
          <button class="secondary small-btn" onClick={() => load(here.url)} disabled={loading}>
            {loading ? 'טוען…' : 'רענון'}
          </button>
          <button class="secondary small-btn" onClick={() => setMode('rename')}>
            שינוי שם
          </button>
          <button class="secondary small-btn" onClick={() => setMode('delete')}>
            הסרת המאגר
          </button>
        </div>
      )}
      {mode === 'rename' && (
        <form
          class="row repo-actions"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!newName.trim()) return;
            await onRename(newName.trim().slice(0, 60)).catch((e) => setError(friendlyError(e)));
            setMode('view');
          }}
        >
          <input class="grow" type="text" maxLength={60} aria-label="שם חדש למאגר" value={newName} onInput={(e) => setNewName(e.currentTarget.value)} />
          <button type="submit" class="small-btn" disabled={!newName.trim()}>
            שמירה
          </button>
          <button type="button" class="secondary small-btn" onClick={() => setMode('view')}>
            ביטול
          </button>
        </form>
      )}
      {mode === 'delete' && (
        <div class="row repo-actions" role="group">
          <span class="small grow">להסיר את הלשונית "{repo.name}"? ספרים שכבר יובאו נשארים בספרייה.</span>
          <button class="danger small-btn" onClick={() => onDelete().catch((e) => setError(friendlyError(e)))}>
            הסרה
          </button>
          <button class="secondary small-btn" onClick={() => setMode('view')}>
            ביטול
          </button>
        </div>
      )}

      <p class="muted small en repo-url" dir="ltr">
        {repo.url}
      </p>

      {path.length > 1 && (
        <nav class="crumbs small" aria-label="מיקום במאגר">
          <button class="link-btn" onClick={() => setPath(path.slice(0, -1))}>
            → חזרה
          </button>
          <span class="muted">{[repo.name, ...path.slice(1).map((p) => p.title)].join(' / ')}</span>
        </nav>
      )}

      {(listing?.entries.length ?? 0) > 8 && (
        <div class="filters">
          <input type="search" class="en-input" dir="auto" placeholder="חיפוש לפי שם או מחבר" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        </div>
      )}

      {error && (
        <p class="msg bad" role="alert">
          {error}
        </p>
      )}
      {!listing && loading && <p class="muted">טוען…</p>}
      {listing && (
        <p class="muted small">
          {books} ספרים{listing.entries.length > books ? ` · ${listing.entries.length - books} תיקיות` : ''}
          {!listing.entries.length && ' – לא נמצאו כאן קובצי ספר'}
        </p>
      )}

      <ul class="catalog-list">
        {shown.map((e) => {
          if (e.kind === 'folder') {
            return (
              <li key={e.id} class="catalog-item">
                <button class="catalog-row" onClick={() => setPath([...path, { url: e.url, title: e.title }])}>
                  <span class="level folder-mark" aria-hidden="true">
                    📁
                  </span>
                  <span class="grow">
                    <span class="sug-title" dir="auto">
                      {e.title}
                    </span>
                    {e.author && (
                      <span class="muted small" dir="auto">
                        {e.author}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          }
          const gid = gutenbergIdFromUrl(e.url);
          const inLib = have.has(`${source}-${e.id}`) || (gid !== null && have.has(`gutenberg-${gid}`));
          const isOpen = open === e.id;
          return (
            <li key={e.id} class="catalog-item">
              <button class="catalog-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.id)}>
                <span class="level">{e.format ?? '?'}</span>
                <span class="grow">
                  <span class="sug-title" dir="auto">
                    {e.title}
                  </span>
                  {e.author && (
                    <span class="muted small" dir="auto">
                      {e.author}
                    </span>
                  )}
                </span>
                {inLib && <span class="small">בספרייה ✓</span>}
              </button>
              {isOpen && (
                <div class="catalog-detail">
                  {e.description && (
                    <p class="small" dir="auto">
                      {e.description}
                    </p>
                  )}
                  <button class="import-btn" disabled={!!busy} onClick={() => onImport(e)}>
                    {busy?.id === e.id ? busy.stage : inLib ? 'ייבוא מחדש לספרייה' : 'ייבוא לספרייה'}
                  </button>
                  <div class="row small-actions">
                    <a class="btn secondary" href={e.url} target="_blank" rel="noopener noreferrer">
                      פתיחה במקור
                    </a>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
