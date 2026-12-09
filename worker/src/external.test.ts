import { describe, expect, it } from 'vitest';
import { standardEbooksTokenUrl } from '../../shared/links';
import { fetchExternal, fetchExternalFollowingGate, limitStream } from './external';

const ok = (body = 'x', headers: Record<string, string> = {}) => new Response(body, { status: 200, headers });
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });
const fake = (fn: (u: string) => Response) => (async (u: string) => fn(u)) as unknown as typeof fetch;

describe('fetchExternal', () => {
  it('מוריד כתובת ציבורית ומחזיר את הכתובת הסופית אחרי הפניות', async () => {
    const calls: string[] = [];
    const f = fake((u) => {
      calls.push(u);
      return u.endsWith('/a') ? redirect('/b') : ok('book');
    });
    const { res, finalUrl } = await fetchExternal('https://example.com/a', f);
    expect(await res.text()).toBe('book');
    expect(finalUrl).toBe('https://example.com/b');
    expect(calls).toEqual(['https://example.com/a', 'https://example.com/b']);
  });

  it('דוחה כתובת פנימית, גם כשהיא מגיעה מהפניה', async () => {
    await expect(fetchExternal('http://localhost/x', fake(() => ok()))).rejects.toThrow('לא מורשית');
    await expect(fetchExternal('https://example.com/a', fake(() => redirect('http://169.254.169.254/latest')))).rejects.toThrow('לא מורשית');
  });

  it('דוחה קובץ שהוצהר כגדול מדי ושגיאות מהאתר', async () => {
    await expect(fetchExternal('https://example.com/a', fake(() => ok('x', { 'content-length': String(100 * 1024 * 1024) })))).rejects.toThrow('גדול');
    await expect(fetchExternal('https://example.com/a', fake(() => new Response('', { status: 404 })))).rejects.toThrow('404');
  });

  it('עוצר לולאת הפניות', async () => {
    await expect(fetchExternal('https://example.com/a', fake(() => redirect('/a')))).rejects.toThrow('הפניות');
  });
});

describe('limitStream', () => {
  it('עוצר זרם שעובר את הגודל', async () => {
    await expect(new Response(limitStream(new Response('a'.repeat(100)).body!, 10)).text()).rejects.toThrow();
    expect(await new Response(limitStream(new Response('abc').body!, 10)).text()).toBe('abc');
  });
});

describe('Standard Ebooks: דף "ההורדה התחילה"', () => {
  const page = (t: string) =>
    `<html><head><meta http-equiv="refresh" content="0; url=/ebooks/a/b/downloads/a_b.epub?download-token=${t}" /></head></html>`;
  it('מוצא את כתובת הקובץ עם הטוקן, ורק אצלם', () => {
    const base = 'https://standardebooks.org/ebooks/a/b/downloads/a_b.epub';
    expect(standardEbooksTokenUrl(page('123.abc'), base)).toBe(`${base}?download-token=123.abc`);
    expect(standardEbooksTokenUrl(page('1').replace('/ebooks', 'https://evil.com/ebooks'), base)).toBeNull();
    expect(standardEbooksTokenUrl('<html></html>', base)).toBeNull();
  });
  it('עוקב אחרי ההפניה פעם אחת ומחזיר את הקובץ', async () => {
    const calls: string[] = [];
    const f = fake((u) => {
      calls.push(u);
      return u.includes('download-token') ? ok('EPUB', { 'content-type': 'application/epub+zip' }) : ok(page('9.z'), { 'content-type': 'application/xhtml+xml' });
    });
    const { res } = await fetchExternalFollowingGate('https://standardebooks.org/ebooks/a/b/downloads/a_b.epub', f);
    expect(await res.text()).toBe('EPUB');
    expect(calls).toHaveLength(2);
  });
  it('אתרים אחרים לא נוגעים בהם', async () => {
    const f = fake(() => ok(page('1'), { 'content-type': 'text/html' }));
    const { res } = await fetchExternalFollowingGate('https://example.com/x', f);
    expect(await res.text()).toContain('refresh');
  });
});
