"""Met les crafts de l'atelier dans le mod.
usage : python3 appliquer.py <crafts.json> <src/main/resources/data/pluryte/recipe>
crafts.json : la liste des documents de la collection « crafts » (un tableau, ou une ligne JSON par document avec {id, data})."""
import json, os, sys
TYPES = {'four': 'minecraft:smelting', 'four_metaux': 'pluryte:metal_smelting', 'forge_pluryte': 'pluryte:forge_smelting'}
def lire(p):
    t = open(p, encoding='utf8').read().strip()
    l = json.loads(t) if t[0] == '[' else [json.loads(x) for x in t.splitlines() if x.strip()]
    return [x.get('data', x) for x in l]
def recette(c):
    g, t = c['g'], c['t']
    if t == 'libre': d = {'type': 'minecraft:crafting_shapeless', 'category': 'misc', 'ingredients': [x for x in g if x]}
    elif t == 'etabli':
        p = [i for i, x in enumerate(g) if x]; xs, ys = [i % 3 for i in p], [i // 3 for i in p]; cle = {}
        for i in p: cle.setdefault(g[i], 'abcdefghi'[len(cle)])
        d = {'type': 'minecraft:crafting_shaped', 'category': 'misc',
             'pattern': [''.join(cle.get(g[y * 3 + x], ' ') for x in range(min(xs), max(xs) + 1)) for y in range(min(ys), max(ys) + 1)],
             'key': {v: k for k, v in cle.items()}}
    else: d = {'type': TYPES[t], 'category': 'misc', 'cookingtime': round(c['s'] * 20), 'experience': c['xp'], 'ingredient': g[4]}
    return {**d, 'result': {'id': c['r'], 'count': c['q']}}
def main(src, dst):
    for c in sorted(lire(src), key=lambda c: c.get('maj', 0)):
        f = c.get('f')
        if c.get('sup'):
            if f and os.path.exists(f'{dst}/{f}.json'): os.remove(f'{dst}/{f}.json'); print('retiré ', f)
            continue
        if not f:
            base = 'craft_' + c['r'].split(':')[1]; f, n = base, 2
            while os.path.exists(f'{dst}/{f}.json'): f, n = f'{base}_{n}', n + 1
        with open(f'{dst}/{f}.json', 'w', encoding='utf8') as o: json.dump(recette(c), o, ensure_ascii=False, indent=2)
        print('écrit  ', f, '' if not c.get('note') else '| note : ' + c['note'])
main(*sys.argv[1:3])
