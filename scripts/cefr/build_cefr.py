"""בונה את shared/cefr-words.json מרשימות המילים של CEFR-J ו-Octanove.

מקורות (בתיקייה data, הורדו מ-https://github.com/openlanguageprofiles/olp-en-cefrj):
  * The CEFR-J Wordlist Version 1.5, Yukio Tono, Tokyo University of Foreign Studies
    (שימוש חופשי בציון המקור).
  * Octanove Vocabulary Profile C1/C2 1.0, Octanove Labs – CC BY-SA 4.0.
הקובץ שנוצר נגזר מהם ולכן גם הוא תחת CC BY-SA 4.0.

הפעלה: python3 scripts/cefr/build_cefr.py
"""

import csv
import json
import re
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE.parent.parent / 'shared' / 'cefr-words.json'
BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']


def read(name: str):
    with open(HERE / 'data' / name, newline='', encoding='utf-8') as f:
        for row in csv.DictReader(f):
            yield row['headword'], row['CEFR'].strip().upper()


def main():
    best: dict[str, int] = {}
    for name in ['cefrj-vocabulary-profile-1.5.csv', 'octanove-vocabulary-profile-c1c2-1.0.csv']:
        for head, level in read(name):
            if level not in BANDS:
                continue
            # "a.m./A.M./am/AM" – כמה כתיבים לאותה מילה
            for w in head.split('/'):
                w = w.strip().lower().replace('’', "'")
                # רק מילה אחת באותיות (ביטויים של כמה מילים לא נספרים בטקסט)
                if not re.fullmatch(r"[a-z][a-z'-]*", w):
                    continue
                band = BANDS.index(level)
                if w not in best or band < best[w]:
                    best[w] = band
    bands = {b: ' '.join(sorted(w for w, i in best.items() if i == n)) for n, b in enumerate(BANDS)}
    OUT.write_text(json.dumps({'version': 1, 'bands': bands}, ensure_ascii=False, indent=0) + '\n', encoding='utf-8')
    print(OUT, {b: len(v.split()) for b, v in bands.items()}, OUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
