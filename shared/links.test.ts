import { describe, expect, it } from 'vitest';
import { directDownloadUrl, driveFileId, driveFolderId, fileKind, fileNameFromDisposition, gutenbergIdFromUrl, isPublicUrl, urlHash } from './links';

describe('isPublicUrl', () => {
  it('מאשר כתובות ציבוריות', () => {
    expect(isPublicUrl('https://example.com/book.epub')).toBe(true);
    expect(isPublicUrl('http://www.gutenberg.org/cache/epub/98/pg98.txt')).toBe(true);
    expect(isPublicUrl('https://8.8.8.8/x')).toBe(true);
  });
  it('דוחה כתובות פנימיות ופרוטוקולים אחרים', () => {
    for (const u of ['http://localhost/x', 'https://127.0.0.1/', 'http://10.0.0.5/', 'http://192.168.1.1/', 'http://172.20.0.1/',
      'http://169.254.169.254/latest', 'http://[::1]/', 'http://router.local/', 'file:///etc/passwd', 'ftp://example.com/a',
      'https://user:pw@example.com/', 'https://example.com:8080/', 'not a url']) {
      expect(isPublicUrl(u), u).toBe(false);
    }
  });
});

describe('קישורי דרייב ו-Gutenberg', () => {
  it('מזהה קובץ ותיקייה', () => {
    expect(driveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing')).toBe('1AbCdEfGhIjKlMn');
    expect(driveFileId('https://drive.google.com/uc?export=download&id=17WmVlRt3VQKYAb6')).toBe('17WmVlRt3VQKYAb6');
    expect(driveFileId('https://example.com/file/d/1AbCdEfGhIjKlMn/view')).toBeNull();
    expect(driveFolderId('https://drive.google.com/drive/folders/1XyZ0123456789ab?usp=sharing')).toBe('1XyZ0123456789ab');
    expect(driveFolderId('https://drive.google.com/drive/u/0/folders/1XyZ0123456789ab')).toBe('1XyZ0123456789ab');
  });
  it('הופך קישור שיתוף לקישור הורדה', () => {
    expect(directDownloadUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view')).toBe(
      'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMn&export=download&confirm=t',
    );
    expect(directDownloadUrl('https://example.com/a.pdf')).toBe('https://example.com/a.pdf');
  });
  it('מספר ספר ב-Gutenberg', () => {
    expect(gutenbergIdFromUrl('https://www.gutenberg.org/ebooks/1342')).toBe(1342);
    expect(gutenbergIdFromUrl('https://www.gutenberg.org/ebooks/1342.epub.noimages')).toBeNull();
    expect(gutenbergIdFromUrl('https://example.com/ebooks/1342')).toBeNull();
  });
});

describe('fileKind', () => {
  it('לפי סוג תוכן, שם, ובתים', () => {
    expect(fileKind('application/epub+zip', '')).toBe('epub');
    expect(fileKind('text/html; charset=utf-8', '')).toBe('html');
    expect(fileKind('application/octet-stream', 'My Book.PDF')).toBe('pdf');
    expect(fileKind('application/octet-stream', 'https://x.com/a.txt?dl=1')).toBe('txt');
    expect(fileKind('application/octet-stream', 'x', new Uint8Array([0x50, 0x4b, 3, 4]))).toBe('epub');
    expect(fileKind('', 'x', new TextEncoder().encode('  <!DOCTYPE html><html>'))).toBe('html');
    expect(fileKind('text/plain', 'x')).toBe('txt');
    expect(fileKind('image/png', 'x.png')).toBeNull();
  });
  it('שם קובץ מכותרת', () => {
    expect(fileNameFromDisposition('attachment; filename="Brown Eyes.pdf"')).toBe('Brown Eyes.pdf');
    expect(fileNameFromDisposition("attachment; filename*=UTF-8''Caf%C3%A9.epub")).toBe('Café.epub');
    expect(fileNameFromDisposition(null)).toBe('');
  });
  it('מזהה כתובת יציב וקצר', () => {
    expect(urlHash('https://a.com/x')).toBe(urlHash('https://a.com/x'));
    expect(urlHash('https://a.com/x')).not.toBe(urlHash('https://a.com/y'));
    expect(urlHash('https://a.com/x')).toMatch(/^[a-z0-9]{6,16}$/);
  });
});
