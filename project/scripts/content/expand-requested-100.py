"""Build the reviewed question expansion and its additive D1 migration.

Run from project/. Editorial inputs are in content/requested-100/.
Existing question IDs and owner-created database records stay intact.
"""
import json
import random
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BANK = ROOT / 'src/questions.json'
FIRST_ID = 362000
TARGETS = [98, *range(135, 150)]

def normalize(text):
    return re.sub(r'[\u064b-\u065f\u0670ـ\s؟?.,،]', '', text).casefold()

def sql(value):
    return "'" + str(value).replace("'", "''") + "'"

def create():
    categories = {c['id']: c for c in json.loads((ROOT / 'src/categories.json').read_text())}
    original = json.loads(BANK.read_text())
    prior = [q for q in original if not FIRST_ID <= q['id'] < FIRST_ID + 1285]
    additions = []
    for number in TARGETS:
        cid = f'c{number}'
        data = json.loads((ROOT / f'content/requested-100/{cid}.json').read_text())
        rows = data['rows']
        if data['kind'] == 'scramble':
            rows = sorted(rows, key=lambda row: (len(row[1]), row[1]))
        existing = [q for q in prior if q['categoryId'] == cid]
        assert len(existing) + len(rows) == 100, (cid, len(existing), len(rows))
        used = Counter(q['points'] for q in existing)
        levels = [level for level, count in [(200, 34), (400, 33), (600, 33)] for _ in range(count - used[level])]
        assert len(levels) == len(rows)
        answers = [row[0] if data['kind'] == 'identity' else row[2] if data['kind'] == 'acronym' else row[1] for row in rows]
        for index, (row, points) in enumerate(zip(rows, levels)):
            rng = random.Random(FIRST_ID + len(additions))
            question, answer = row[:2]
            extra = {}
            if data['kind'] == 'acronym':
                question = f'ما معنى {row[0]} في مجال {row[1]}؟'
                answer = row[2]
            elif data['kind'] == 'scramble':
                letters = list(answer)
                rng.shuffle(letters)
                if ''.join(letters) == answer:
                    letters = letters[1:] + letters[:1]
                question = f'المجال {row[0]}. رتّب الحروف «{" ".join(letters)}» لتكوّن كلمة.'
                extra['scrambleDomain'] = row[0]
            elif data['kind'] == 'opposite':
                question = f'ما ضد «{row[0]}»؟'
            elif data['kind'] == 'plural':
                if index % 2 and 'بمعنى' not in row[0] and 'من الأسنان' not in row[0]:
                    question = f'ما مفرد كلمة «{row[1]}»؟'
                    answer = row[0]
                else:
                    question = f'ما جمع كلمة «{row[0]}»؟'
            elif data['kind'] == 'identity':
                answer, question = row[:2]
                extra['identityClues'] = row[2:]
                assert len(extra['identityClues']) == 3
            candidates = list(dict.fromkeys(answers + [q['answer'] for q in existing]))
            if data['kind'] == 'plural':
                candidates = [r[0] for r in rows] if index % 2 and answer == row[0] else [r[1] for r in rows]
            rng.shuffle(candidates)
            options = [answer]
            for candidate in candidates:
                if normalize(candidate) not in {normalize(option) for option in options}:
                    options.append(candidate)
                if len(options) == 4:
                    break
            assert len(options) == 4
            rng.shuffle(options)
            q = dict(id=FIRST_ID + len(additions), categoryId=cid, category=categories[cid]['name'],
                     question=question, answer=answer, options=options, points=points,
                     difficulty={200: 'سهل', 400: 'متوسط', 600: 'صعب'}[points], hint='', **extra)
            additions.append(q)
    assert len(additions) == 1285
    result = prior + additions
    assert len({q['id'] for q in result}) == len(result)
    for number in TARGETS:
        rows = [q for q in result if q['categoryId'] == f'c{number}']
        assert len(rows) == 100
        assert len({normalize(q['question']) for q in rows}) == 100, f'duplicate prompt in c{number}'
    BANK.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')))
    statements = ['-- Expand the requested categories to 100 questions each without replacing existing questions.']
    for q in additions:
        values = [q['id'], q['categoryId'], q['category'], q['points'], json.dumps(q, ensure_ascii=False), 'legacy', 'bank', 0, 0]
        statements.append('INSERT OR IGNORE INTO questions(id,category_id,category,points,payload,status,source,created_at,updated_at) VALUES(' + ','.join(map(sql, values)) + ');')
    (ROOT / 'migrations/0072_requested_categories_100.sql').write_text('\n'.join(statements) + '\n')
    print('Built 1285 additions. All 16 target categories have exactly 100 questions.')

if __name__ == '__main__':
    create()
