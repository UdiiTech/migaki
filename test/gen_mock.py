import csv, json, re, sys
sys.path.insert(0, '/home/claude/deck')
import io, contextlib
with contextlib.redirect_stdout(io.StringIO()):
    from data import D
rows = [r for r in csv.reader(open('/mnt/user-data/uploads/LN-20261216005456.txt', encoding='utf-8'), delimiter='\t') if r and not r[0].startswith('#')]
POS = {'noun':'Noun','5-dan':'Verb · Godan','1-dan':'Verb · Ichidan','adjective':'i-Adjective','na-adj':'na-Adjective','adverb':'Adverb','exp':'Expression','suffix':'Suffix','particle':'Particle','conjunction':'Conjunction','interjection':'Interjection','auxiliary':'Grammar','no-adj':'no-Adjective','to-adverb':'Adverb'}
orig = json.load(open('/home/claude/words.json'))
rev = {}
for l in open('/home/claude/deck/review.txt', encoding='utf-8'):
    w, s, c = l.rstrip('\n').split('\t'); rev[w] = s
def br(h):
    h = re.sub(r'<ruby>(.*?)<rt>(.*?)</rt></ruby>', r'\1[\2]', h)
    return h.replace('<b class="hl">', '**').replace('</b>', '**')
ai = {}
for oi, word, reading, meaning, sent, trans, emoji in D:
    pos = POS.get(orig[oi]['pos'][0], 'Expression') if orig[oi]['pos'] else 'Expression'
    ai.setdefault(reading, dict(word=word, reading=reading, pos=pos, meaning=meaning, sentence=br(rev[word]), translation=trans, emoji=emoji))
json.dump(ai, open('test/mock_ai.json', 'w'), ensure_ascii=False)
want = ['たいいく', 'しょうがくせい', 'きちんと', 'ばんぐみ', 'なっとくがいく', 'はず']
seed = []; nid = 1000
for r in rows:
    if r[4] in want and r[4] not in [s['k'] for s in seed]:
        seed.append(dict(k=r[4], noteId=nid, cards=[nid + 5000], modelName='yomitan sentence minned cards', deck='LN', tags=r[6].split(),
            fields={'SentenceLine': {'value': r[3], 'order': 0}, 'ReadingKana': {'value': r[4], 'order': 1}, 'DictBody': {'value': r[5], 'order': 2}}))
        nid += 1
json.dump(seed, open('test/seed.json', 'w'), ensure_ascii=False)
print(len(ai), 'ai entries;', len(seed), 'seed notes;', [len(json.dumps(s['fields'])) for s in seed])
