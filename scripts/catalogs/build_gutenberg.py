#!/usr/bin/env python3
"""קטלוג של הספרים הפופולריים ביותר ב-Project Gutenberg (אנגלית, ללא זכויות יוצרים), לפי מספר הורדות.
המקור: Gutendex, הקטלוג הפתוח של Gutenberg. הקבצים עצמם לא יורדים כאן – הם מיובאים בלחיצה מהאפליקציה.
הרצה: python3 scripts/catalogs/build_gutenberg.py app/public/catalogs/gutenberg.json [כמות, ברירת מחדל 2000]
"""
import json, os, re, sys, time, urllib.request, datetime

UA = 'book-reader personal index (1 request per second)'
URL = 'https://gutendex.com/books/?languages=en&copyright=false&sort=popular'


def get(url):
    last = None
    for attempt in range(8):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except Exception as e:  # Gutendex לפעמים איטי
            last = e
            time.sleep(5 * (attempt + 1))
    raise last


def author(b):
    a = (b.get('authors') or [{}])[0].get('name', '')
    m = re.match(r'^([^,]+),\s*(.+)$', a)
    return f'{m.group(2)} {m.group(1)}' if m else a


def genre(b):
    for s in b.get('bookshelves') or []:
        if s.startswith('Category: '):
            return s[len('Category: '):]
    return ''


def short(text, n=260):
    text = re.sub(r'\s+', ' ', text or '').strip()
    text = re.sub(r'\s*\(This is an automatically generated summary\.?\)\s*', '', text)
    return text if len(text) <= n else text[: n - 1].rsplit(' ', 1)[0] + '…'


def main(out, limit):
    books, url = [], URL
    prog = out + '.progress'  # אחרי הפסקה באמצע ממשיכים מאותו מקום
    if os.path.exists(prog):
        books, url = json.load(open(prog))
    while url and len(books) < limit + 150:  # עודף, כי כפילויות יוסרו בסוף
        d = get(url)
        for b in d['results']:
            if b.get('copyright') is not False or 'en' not in b.get('languages', []):
                continue
            books.append({
                'id': str(b['id']),
                'title': b['title'],
                'author': author(b),
                'level': '',
                'genre': genre(b),
                'description': short((b.get('summaries') or [''])[0]),
                'url': f'https://www.gutenberg.org/ebooks/{b["id"]}',
            })
        url = d.get('next')
        print(len(books), file=sys.stderr)
        json.dump([books, url], open(prog, 'w'), ensure_ascii=False)
        time.sleep(1)
    # מהדורות כפולות של אותו ספר (אותו שם ומחבר): נשארת הפופולרית, שהופיעה ראשונה
    seen, uniq = set(), []
    for b in books:
        key = (re.sub(r'\W+', ' ', b['title']).strip().lower(), b['author'].lower())
        if key not in seen:
            seen.add(key)
            uniq.append(b)
    books = uniq[:limit]
    if os.path.exists(prog):
        os.remove(prog)
    with open(out, 'w') as f:
        json.dump({'source': 'gutenberg.org', 'updated': datetime.date.today().isoformat(), 'books': books}, f, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 2000)
