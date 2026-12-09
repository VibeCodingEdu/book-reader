import { useState } from 'preact/hooks';
import type { BookMeta } from '../../shared/book';
import { friendlyError, importBook, searchGutenberg, type SearchResult } from './api';
import { useSheetDrag } from './useSheetDrag';

/** חלון חיפוש בכל Project Gutenberg (מעבר לקטלוג הפופולריים), וייבוא לפי מספר ספר */
export function GutenbergSheet(props: { have: Set<string>; initialQuery?: string; onClose: () => void; onDone: (b: BookMeta) => void }) {
  const drag = useSheetDrag(props.onClose);
  const [query, setQuery] = useState(props.initialQuery ?? '');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState<number | null>(null);
  const [byNumber, setByNumber] = useState('');
  const [error, setError] = useState<string | null>(null);

  const doImport = async (id: number, hint?: { title: string; author: string }) => {
    setImporting(id);
    setError(null);
    try {
      props.onDone(await importBook(id, hint));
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

  return (
    <div class="overlay" onClick={props.onClose}>
      <div ref={drag.sheetRef} class="sheet settings" role="dialog" aria-label="חיפוש ב-Project Gutenberg" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-grabber" aria-hidden="true" {...drag.handleProps} />
        <h2>חיפוש ב-Project Gutenberg</h2>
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

        {error && (
          <p class="msg bad" role="alert">
            {error}
          </p>
        )}
        {results && results.length === 0 && <p class="muted">לא נמצאו ספרים.</p>}
        {results && results.length > 0 && (
          <ul class="results">
            {results.map((r) => {
              const inLib = props.have.has(`gutenberg-${r.gutenbergId}`);
              return (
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
                    disabled={importing !== null || inLib}
                    onClick={() => doImport(r.gutenbergId, { title: r.title, author: r.author })}
                  >
                    {inLib ? 'בספרייה ✓' : importing === r.gutenbergId ? <span class="busy">מייבא…</span> : 'ייבוא'}
                  </button>
                </li>
              );
            })}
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
      </div>
    </div>
  );
}
