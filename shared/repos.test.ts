import { describe, expect, it } from 'vitest';
import { decodeEntities, looksLikeOpds, parseDriveFolder, parseLinkPage, parseOpds, validateRepo } from './repos';

const drive = `<html><head><title>English Readers</title></head><body><div class="flip-entries">
<div class="flip-entry" id="entry-1AAAAAAAAAAAA" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://drive.google.com/file/d/1AAAAAAAAAAAA/view?usp=drive_web" target="_blank"><div class="flip-entry-thumb"><img src="x"></div><div class="flip-entry-visual"><div class="flip-entry-title">Brown_Eyes.pdf</div></div></a></div></div>
<div class="flip-entry" id="entry-1BBBBBBBBBBBB" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://drive.google.com/drive/folders/1BBBBBBBBBBBB" target="_blank"><div class="flip-entry-title">Level 2</div></a></div></div>
<div class="flip-entry" id="entry-1CCCCCCCCCCCC" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://drive.google.com/file/d/1CCCCCCCCCCCC/view?usp=drive_web"><div class="flip-entry-title">cover.jpg</div></a></div></div>
<div class="flip-entry" id="entry-1DDDDDDDDDDDD" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://drive.google.com/file/d/1DDDDDDDDDDDD/view?usp=drive_web"><div class="flip-entry-title">Tom &amp; Jerry.epub</div></a></div></div>
</div></body></html>`;

const opds = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:opds="http://opds-spec.org/2010/catalog">
<title>Books: dickens</title>
<link rel="next" type="application/atom+xml;profile=opds-catalog" href="/ebooks/search.opds/?query=dickens&amp;start_index=26"/>
<entry><title>Authors</title><content type="text">5 author names match your search.</content>
<link type="application/atom+xml;profile=opds-catalog" rel="subsection" href="/ebooks/authors/search.opds/?query=dickens"/></entry>
<entry><title>Oliver Twist</title><content type="text">Charles Dickens</content>
<link type="application/atom+xml;profile=opds-catalog" rel="subsection" href="/ebooks/730.opds"/></entry>
<entry><title>A Tale of Two Cities</title><author><name>Dickens, Charles</name></author><summary>A novel.</summary>
<link type="application/epub+zip" rel="http://opds-spec.org/acquisition" href="/ebooks/98.epub3.images"/>
<link type="application/epub+zip" rel="http://opds-spec.org/acquisition" href="/ebooks/98.epub.noimages"/>
<link type="text/plain; charset=utf-8" rel="http://opds-spec.org/acquisition" href="/ebooks/98.txt.utf-8"/>
<link type="image/jpeg" rel="http://opds-spec.org/image" href="/cover.jpg"/></entry>
</feed>`;

describe('parseDriveFolder', () => {
  it('קובצי ספר ותתי-תיקיות, בלי תמונות', () => {
    const l = parseDriveFolder(drive);
    expect(l.title).toBe('English Readers');
    expect(l.entries.map((e) => [e.kind, e.title, e.format])).toEqual([
      ['book', 'Brown Eyes', 'PDF'],
      ['folder', 'Level 2', undefined],
      ['book', 'Tom & Jerry', 'EPUB'],
    ]);
    expect(l.entries[0].url).toBe('https://drive.google.com/file/d/1AAAAAAAAAAAA/view');
    expect(l.entries[1].url).toBe('https://drive.google.com/drive/folders/1BBBBBBBBBBBB');
  });
});

describe('parseOpds', () => {
  it('ספרים עם קישור הורדה, תתי-קטלוגים ועמוד הבא', () => {
    expect(looksLikeOpds(opds)).toBe(true);
    const l = parseOpds(opds, 'https://www.gutenberg.org/ebooks/search.opds/?query=dickens');
    expect(l.title).toBe('Books: dickens');
    const [folder, pg, book, next] = l.entries;
    expect(pg).toMatchObject({ kind: 'book', title: 'Oliver Twist', author: 'Charles Dickens', url: 'https://www.gutenberg.org/ebooks/730', format: 'PG' });
    expect(folder).toMatchObject({ kind: 'folder', title: 'Authors', url: 'https://www.gutenberg.org/ebooks/authors/search.opds/?query=dickens' });
    expect(book).toMatchObject({ kind: 'book', title: 'A Tale of Two Cities', author: 'Dickens, Charles', format: 'EPUB',
      url: 'https://www.gutenberg.org/ebooks/98.epub.noimages', description: 'A novel.' });
    expect(next).toMatchObject({ kind: 'folder', url: 'https://www.gutenberg.org/ebooks/search.opds/?query=dickens&start_index=26' });
  });
});

describe('parseLinkPage', () => {
  it('רק קישורים לקובצי ספר ולקבצים בדרייב, בלי כפילויות', () => {
    const html = `<title>My list</title><a href="/books/Brown_Eyes.pdf">Brown Eyes</a> <a href="/books/Brown_Eyes.pdf">again</a>
      <a href="https://cdn.x.com/The%20Lake.epub">Download</a> <a href="/about">About</a>
      <a href='https://drive.google.com/file/d/1AAAAAAAAAAAA/view'>Moby Dick</a> <a href="mailto:a@b.c">mail</a>`;
    const l = parseLinkPage(html, 'https://site.com/list/');
    expect(l.title).toBe('My list');
    expect(l.entries.map((e) => [e.title, e.url, e.format])).toEqual([
      ['Brown Eyes', 'https://site.com/books/Brown_Eyes.pdf', 'PDF'],
      ['The Lake', 'https://cdn.x.com/The%20Lake.epub', 'EPUB'],
      ['Moby Dick', 'https://drive.google.com/file/d/1AAAAAAAAAAAA/view', undefined],
    ]);
  });
});

describe('עזרים', () => {
  it('ישויות HTML', () => expect(decodeEntities('Tom &amp; Jerry &#8217;s &#x41;')).toBe('Tom & Jerry ’s A'));
  it('בדיקת רשומת מאגר', () => {
    const r = { id: 'k3x9q2', name: 'דרייב', url: 'https://drive.google.com/drive/folders/1X', createdAt: 1, updatedAt: 1, deleted: false };
    expect(validateRepo(r)).toBeNull();
    expect(validateRepo({ ...r, id: 'A!' })).not.toBeNull();
    expect(validateRepo({ ...r, url: 'javascript:alert(1)' })).not.toBeNull();
    expect(validateRepo({ ...r, name: ' ' })).not.toBeNull();
  });
});
