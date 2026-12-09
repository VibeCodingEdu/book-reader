#!/usr/bin/env python3
"""קטלוג של Standard Ebooks: שם, מחבר וכתובת הספר, מתוך דפי הרשימה הציבוריים של האתר (/ebooks).
ה-OPDS שלהם סגור למנויים, ולכן קוראים את דף הרשימה. הקבצים עצמם לא יורדים כאן – הם מיובאים בלחיצה מהאפליקציה.
הרצה: python3 scripts/catalogs/build_standard_ebooks.py app/public/catalogs/standard-ebooks.json
"""
import datetime, html, json, re, sys, time, urllib.request

UA = 'Mozilla/5.0 (book-reader personal index; 1 request per second)'
ITEM = re.compile(
    r'<li typeof="schema:Book" about="(/ebooks/[^"]+)">.*?<span property="schema:name">(.*?)</span></a></p>\s*'
    r'<p class="author"[^>]*>.*?<span property="schema:name">(.*?)</span>', re.S)


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode('utf-8', 'ignore')


def main(out):
    books, seen, page = [], set(), 1
    while True:
        items = ITEM.findall(get(f'https://standardebooks.org/ebooks?per-page=48&page={page}'))
        new = [i for i in items if i[0] not in seen]
        if not new:
            break
        for path, title, auth in new:
            seen.add(path)
            slug = path[len('/ebooks/'):]
            books.append({
                'id': slug.replace('/', '_'),
                'title': html.unescape(title),
                'author': html.unescape(auth),
                'level': '',
                'url': f'https://standardebooks.org{path}',
            })
        print(page, len(books), file=sys.stderr)
        page += 1
        time.sleep(1)
    with open(out, 'w') as f:
        json.dump({'source': 'standardebooks.org', 'updated': datetime.date.today().isoformat(), 'books': books}, f, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1])
