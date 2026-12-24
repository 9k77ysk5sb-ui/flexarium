"""Fabrique icones.png et donnees.json pour l'atelier de crafts Flexarium.
usage : python3 gen.py <assets+data du client Minecraft> <src/main/resources du mod> <fr_fr.json de Minecraft> <dossier de sortie>"""
import json, sys, os, glob, re, math
import numpy as np
from PIL import Image
MC, MOD, LANG, OUT = sys.argv[1:5]
S, SS = 48, 2          # taille finale d'une icone, suréchantillonnage
COLS = 40

def path(ref, kind, ext):
    ns, p = ref.split(':') if ':' in ref else ('minecraft', ref)
    m = os.path.join(MOD, 'assets', ns, kind, p + ext)   # le mod peut remplacer une image de Minecraft
    return m if ns == 'pluryte' or os.path.exists(m) else os.path.join(MC, 'assets', ns, kind, p + ext)
def J(p):
    with open(p, encoding='utf8') as f: return json.load(f)
_tex = {}
def tex(ref):
    if isinstance(ref, dict): ref = ref.get('sprite') or ref.get('texture')
    if ref not in _tex:
        p = path(ref, 'textures', '.png'); im = Image.open(p).convert('RGBA')
        if os.path.exists(p + '.mcmeta') and im.height > im.width: im = im.crop((0, 0, im.width, im.width))
        _tex[ref] = np.asarray(im)
    return _tex[ref]
_mod = {}
def model(ref):
    if ref in _mod: return _mod[ref]
    if 'builtin' in ref: return {'textures': {}, 'gen': 'generated' in ref}
    d = J(path(ref, 'models', '.json')); out = {'textures': {}, 'display': {}}
    if 'parent' in d:
        p = model(d['parent']); out = {**p, 'textures': dict(p.get('textures', {})), 'display': dict(p.get('display', {}))}
    out['textures'].update(d.get('textures', {})); out['display'].update(d.get('display', {}))
    for k in ('elements', 'gui_light'):
        if k in d: out[k] = d[k]
    _mod[ref] = out; return out
def look(t, r):
    n = 0
    while isinstance(r, str) and r.startswith('#') and n < 20: r = t.get(r[1:]); n += 1
    return r

def rot(ax, a):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return np.array({'x': [[1,0,0],[0,c,-s],[0,s,c]], 'y': [[c,0,s],[0,1,0],[-s,0,c]], 'z': [[c,-s,0],[s,c,0],[0,0,1]]}[ax])
FACES = {'down': 'x0 y0 z1,x0 y0 z0,x1 y0 z0,x1 y0 z1', 'up': 'x0 y1 z0,x0 y1 z1,x1 y1 z1,x1 y1 z0', 'north': 'x1 y1 z0,x1 y0 z0,x0 y0 z0,x0 y1 z0',
         'south': 'x0 y1 z1,x0 y0 z1,x1 y0 z1,x1 y1 z1', 'west': 'x0 y1 z0,x0 y0 z0,x0 y0 z1,x0 y1 z1', 'east': 'x1 y1 z1,x1 y0 z1,x1 y0 z0,x1 y1 z0'}
SHADE = {'up': 1, 'down': .5, 'north': .8, 'south': .8, 'west': .6, 'east': .6}
def defuv(f, a, b):
    x0,y0,z0 = a; x1,y1,z1 = b
    return {'down': (x0,16-z1,x1,16-z0), 'up': (x0,z0,x1,z1), 'north': (16-x1,16-y1,16-x0,16-y0), 'south': (x0,16-y1,x1,16-y0), 'west': (z0,16-y1,z1,16-y0), 'east': (16-z1,16-y1,16-z0,16-y0)}[f]
N = S * SS
class Canvas:
    def __init__(s): s.c = np.zeros((N, N, 4), np.float32); s.z = np.full((N, N), -1e9, np.float32)
    def quad(s, P, uv, T, shade, tint):
        """P : 4 points écran (x,y,z en 0..16, y vers le bas) ; uv en 0..1"""
        P = np.array(P); k = N / 16
        A = np.column_stack([P[3] - P[0], P[1] - P[0]])   # axes u puis v
        M = A[:2] * k; det = np.linalg.det(M)
        if abs(det) < 1e-3: return
        lo = np.floor(P[:, :2].min(0) * k).astype(int).clip(0, N); hi = np.ceil(P[:, :2].max(0) * k).astype(int).clip(0, N)
        if (hi <= lo).any(): return
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5)
        I = np.linalg.inv(M); dx, dy = X - P[0][0] * k, Y - P[0][1] * k
        a, b = I[0,0]*dx + I[0,1]*dy, I[1,0]*dx + I[1,1]*dy
        ok = (a >= -1e-6) & (a < 1) & (b >= -1e-6) & (b < 1)
        z = P[0][2] + a * A[2,0] + b * A[2,1]
        uv = np.array(uv); U = uv[0] + a[..., None] * (uv[3] - uv[0]) + b[..., None] * (uv[1] - uv[0])
        h, w = T.shape[:2]
        px = T[(U[..., 1] * h - 1e-6).astype(int).clip(0, h-1), (U[..., 0] * w - 1e-6).astype(int).clip(0, w-1)].astype(np.float32)
        px[..., :3] *= shade * np.array(tint)
        sl = (slice(lo[1], hi[1]), slice(lo[0], hi[0])); C, Z = s.c[sl], s.z[sl]
        ok &= (px[..., 3] > 12) & (z > Z - 1e-4)
        al = px[ok][:, 3:] / 255; old = C[ok]
        C[ok] = np.concatenate([px[ok][:, :3] * al + old[:, :3] * (1 - al), np.maximum(px[ok][:, 3:], old[:, 3:])], 1); Z[ok] = z[ok]
    def img(s): return Image.fromarray(s.c.clip(0, 255).astype(np.uint8)).resize((S, S), Image.BOX)

def rgb(v):
    if isinstance(v, list): return [min(1, x) for x in v[:3]]
    v &= 0xffffff; return [(v >> 16) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]
def tints(l):
    o = []
    for t in l or []:
        k = t['type'].split(':')[-1]
        o.append(rgb(t['value']) if k == 'constant' else [.486, .741, .42] if k == 'grass' else rgb(t['default']) if 'default' in t else [1, 1, 1])
    return o
def draw(cv, m, tn=(), shift=(0, 0, 0)):
    T = m['textures']
    if m.get('elements'):
        g = m['display'].get('gui', {}); R = np.eye(3)
        for ax, a in zip('xyz', g.get('rotation', [0, 0, 0])): R = R @ rot(ax, a)
        sc = np.array(g.get('scale', [1, 1, 1])); tr = np.array(g.get('translation', [0, 0, 0]))
        def proj(p): q = R @ ((np.array(p, float) + shift - 8) * sc) + tr; return [q[0] + 8, 8 - q[1], q[2]]
        for e in m['elements']:
            a, b = e['from'], e['to']; v = dict(zip(('x0','y0','z0','x1','y1','z1'), [*a, *b])); r = e.get('rotation'); ER = np.eye(3); O = np.zeros(3); rs = 1
            if r:
                O = np.array(r['origin'], float)
                if 'axis' in r:
                    ER = rot(r['axis'], r['angle'])
                    if r.get('rescale'): rs = np.array([1 if x == r['axis'] else 1 / math.cos(math.radians(r['angle'])) for x in 'xyz'])
                else: ER = rot('z', r.get('z', 0)) @ rot('y', r.get('y', 0)) @ rot('x', r.get('x', 0))
            for f, fd in e['faces'].items():
                t = fd['texture']; t = look(T, t if t.startswith('#') or t not in T else '#' + t)
                if t is None: continue
                P = [[v[c] for c in q.split()] for q in FACES[f].split(',')]
                P = [proj(ER @ ((np.array(p, float) - O) * rs) + O if r else p) for p in P]
                if (P[1][0]-P[0][0])*(P[3][1]-P[0][1]) - (P[1][1]-P[0][1])*(P[3][0]-P[0][0]) > 0: continue
                u = [x / 16 for x in fd.get('uv') or defuv(f, a, b)]; uv = [(u[0],u[1]),(u[0],u[3]),(u[2],u[3]),(u[2],u[1])]
                k = fd.get('rotation', 0) // 90; uv = uv[k:] + uv[:k]
                ti = fd.get('tintindex', -1); tint = tn[ti] if 0 <= ti < len(tn) else [1, 1, 1]
                cv.quad(P, uv, tex(t), 1 if m.get('gui_light') == 'front' else SHADE[f], tint)
    else:
        i = 0
        while f'layer{i}' in T:
            cv.quad([(0,0,i),(0,16,i),(16,16,i),(16,0,i)], [(0,0),(0,1),(1,1),(1,0)], tex(look(T, f'#layer{i}')), 1, tn[i] if i < len(tn) else [1,1,1]); i += 1
        if not i: raise ValueError('modèle vide')

# --- objets « spéciaux » (coffres, têtes...) : boîtes de texture d'entité
def box(a, b, u, v, t, W=64, H=64, flip=False):
    dx, dy, dz = (b[i] - a[i] for i in range(3)); q = lambda x0, y0, x1, y1: [x0*16/W, y0*16/H, x1*16/W, y1*16/H]
    F = {'up': q(u+dz, v, u+dz+dx, v+dz), 'down': q(u+dz+dx, v, u+dz+2*dx, v+dz), 'west': q(u, v+dz, u+dz, v+dz+dy), 'north': q(u+dz, v+dz, u+dz+dx, v+dz+dy),
         'east': q(u+dz+dx, v+dz, u+2*dz+dx, v+dz+dy), 'south': q(u+2*dz+dx, v+dz, u+2*dz+2*dx, v+dz+dy)}
    if flip: F = {k: [x[0], x[3], x[2], x[1]] for k, x in F.items()}; F['up'], F['down'] = F['down'], F['up']
    return {'from': a, 'to': b, 'faces': {k: {'uv': x, 'texture': t} for k, x in F.items()}}
BLK = {'gui': {'rotation': [30, 45, 0], 'scale': [.625] * 3}}
DYE = dict(white=0xF9FFFE, orange=0xF9801D, magenta=0xC74EBD, light_blue=0x3AB3DA, yellow=0xFED83D, lime=0x80C71F, pink=0xF38BAA, gray=0x474F52, light_gray=0x9D9D97, cyan=0x169C9C, purple=0x8932B8, blue=0x3C44AA, brown=0x835432, green=0x5E7C16, red=0xB02E26, black=0x1D1D21)
def special(cv, s, iid):
    k = s['type'].split(':')[-1]; ent = lambda p: 'minecraft:entity/' + p
    M = lambda els, disp=BLK: {'textures': {}, 'display': disp, 'elements': els}
    if k == 'chest':
        t = ent('chest/' + s['texture'].split(':')[-1])
        draw(cv, M([box([1,0,1],[15,10,15],0,19,t,flip=True), box([1,9,1],[15,14,15],0,0,t,flip=True), box([7,7,0],[9,11,1],0,0,t,flip=True)]))
    elif k == 'shulker_box':
        t = ent('shulker/' + s['texture'].split(':')[-1]); draw(cv, M([box([0,0,0],[16,8,16],0,28,t), box([0,4,0],[16,16,16],0,0,t)]))
    elif k in ('head', 'player_head'):
        t, h = {'dragon': ('enderdragon/dragon', 0), 'piglin': ('piglin/piglin', 64), 'creeper': ('creeper/creeper', 32), 'skeleton': ('skeleton/skeleton', 32), 'wither_skeleton': ('skeleton/wither_skeleton', 32), 'zombie': ('zombie/zombie', 64), None: ('player/wide/steve', 64)}[s.get('kind', '').split(':')[-1] or None]
        if h: draw(cv, M([box([4,4,4],[12,12,12],0,0,ent(t),64,h)], {'gui': {'rotation': [30, 45, 0], 'scale': [1] * 3}}))
        else: draw(cv, M([box([0,0,0],[16,16,16],112,30,ent(t),256,256)]))
    elif k == 'banner':
        c = Image.new('RGBA', (16, 16)); d = c.load(); col = tuple(int(x * 255) for x in rgb(DYE[s['color']])); 
        for y in range(1, 15):
            for x in range(4, 12):
                if y == 1: d[x, y] = (120, 85, 50, 255)
                elif y < 13: d[x, y] = tuple(int(q * (.82 if x in (4, 11) else 1)) for q in col) + (255,)
        cv.quad([(0,0,0),(0,16,0),(16,16,0),(16,0,0)], [(0,0),(0,1),(1,1),(1,0)], np.asarray(c), 1, [1,1,1])
    elif k == 'shield':
        draw(cv, M([box([2,-3,7],[14,19,8],0,0,ent('shield/shield_base_nopattern'))], {'gui': {'rotation': [15, 25, 5], 'scale': [.65] * 3}}))
    elif k == 'conduit': draw(cv, M([box([5,5,5],[11,11,11],0,0,ent('conduit/base'),32,16)], {'gui': {'rotation': [30, 45, 0], 'scale': [1.2] * 3}}))
    elif k == 'decorated_pot':
        t = ent('decorated_pot/decorated_pot_side'); full = {'uv': [1,0,15,16], 'texture': t}; b = {'uv': [0,0,16,16], 'texture': 'minecraft:block/terracotta'}
        draw(cv, M([{'from': [1,0,1], 'to': [15,16,15], 'faces': {'north': full, 'south': full, 'east': full, 'west': full, 'up': b}}, {'from': [5,16,5], 'to': [11,20,11], 'faces': dict.fromkeys(('north','south','east','west','up'), b)}], {'gui': {'rotation': [30, 45, 0], 'translation': [0,-1,0], 'scale': [.55] * 3}}))
    elif k == 'copper_golem_statue':
        t = s['texture'].split('textures/')[-1].replace('.png', ''); draw(cv, M([box([4,8,4],[12,13,12],0,0,'minecraft:' + t), box([5,1,5],[11,8,11],0,15,'minecraft:' + t)], {'gui': {'rotation': [30, 45, 0], 'scale': [.9] * 3}}))
    else: raise ValueError(k)
def resolve(cv, m, iid):
    k = m['type'].split(':')[-1]
    if k == 'model': draw(cv, model(m['model']), tints(m.get('tints')))
    elif k == 'composite': [resolve(cv, x, iid) for x in m['models']]
    elif k == 'condition': resolve(cv, m['on_false'], iid)
    elif k == 'select':
        c = [c for c in m['cases'] if 'gui' in (c['when'] if isinstance(c['when'], list) else [c['when']])]
        if c: resolve(cv, c[0]['model'], iid)
        else: resolve(cv, m.get('fallback') or m['cases'][0]['model'], iid)
    elif k == 'range_dispatch': resolve(cv, m.get('fallback') or m['entries'][0]['model'], iid)
    elif k == 'special': special(cv, m['model'], iid)
    elif k != 'empty' and k != 'bundle/selected_item': raise ValueError(k)

L = {**J(LANG), **J(f'{MOD}/assets/pluryte/lang/fr_fr.json')}
def name(ns, i): 
    n = L.get(f'item.{ns}.{i}') or L.get(f'block.{ns}.{i}'); return n and re.sub('§.', '', n)
ARMES = r'_(epee_courte|epee_longue|dague|hallebarde|masse|katana|faux|fleau|trident|hache_de_guerre|hache_deux_mains|marteau_de_guerre|lance|lance_de_cavalerie|pique)$|^(gtr|lance_du_pouvoir|onirium_hache_arme|hache_de_guerre_du_pouvoir)$|_epee$|^epee_'
DIST = r'_(arc_long|arc_court|arbalete|arbalete_repetition|lance_pierre|sarbacane|canon|javelot|hache_de_jet|shuriken|arquebuse|fusil|carabine|pistolet)$'
def cat(i):
    if i.endswith('_spawn_egg') or i.startswith('oeuf_'): return 'oeufs'
    if i.endswith('_trophee'): return 'trophees'
    if re.search(DIST, i): return 'distance'
    if re.search(ARMES, i): return 'melee'
    if '_armor_' in i or re.search(r'_(ecu|rondache|pavois|bouclier_a_pointes|egide)$', i): return 'armures'
    if re.search(r'^(balle|bille|boulet|fleche|flechette)_', i): return 'munitions'
    if re.search(r'pioche|pelle|houe|hache|hammer|flexatools', i): return 'outils'
    if re.search(r'^coffre_|^four_|forge|_table$', i): return 'machines'
    if re.search(r'minerai|^flexarium_minerai|geode_mauve', i): return 'minerais'
    if re.search(r'bloc', i): return 'blocs'
    if re.search(r'apple|pomme|adminkey|flexa_coins|cristal|crate', i): return 'divers'
    return 'matieres'

items, icons, rate = [], [], []
def add(ns, i, c, f):
    n = name(ns, i)
    if not n: print('sans nom, ignoré :', ns, i); return
    cv = Canvas()
    try: resolve(cv, J(f)['model'], i)
    except Exception as e: rate.append((i, repr(e)))
    im = cv.img(); a = np.asarray(im)[..., 3]
    if not a.any(): rate.append((i, 'vide'))
    items.append({'k': 'objet', 'id': f'{ns}:{i}', 'n': n, 'c': c}); icons.append(im)
for f in sorted(glob.glob(f'{MOD}/assets/pluryte/items/*.json')): i = os.path.basename(f)[:-5]; add('pluryte', i, cat(i), f)
SKIP = r'^(air|cave_air|void_air|barrier|light|jigsaw|structure_.*|command_block.*|.*_command_block|debug_stick|knowledge_book|test_.*|petrified_oak_slab)$'
van = [os.path.basename(f)[:-5] for f in glob.glob(f'{MC}/assets/minecraft/items/*.json')]
for i in sorted((i for i in van if not re.match(SKIP, i)), key=lambda i: name('minecraft', i) or ''): add('minecraft', i, 'minecraft', path(i, 'items', '.json'))
ids = {o['id'] for o in items}
sheet = Image.new('RGBA', (COLS * S, math.ceil(len(icons) / COLS) * S))
for n, im in enumerate(icons): sheet.paste(im, (n % COLS * S, n // COLS * S))
sheet.save(f'{OUT}/icones.webp', lossless=True, quality=60, method=4)

def members(t, seen=()):
    ns, p = t.split(':'); f = f'{MOD if ns == "pluryte" else MC}/data/{ns}/tags/item/{p}.json'; o = []
    for v in J(f)['values']:
        v = v['id'] if isinstance(v, dict) else v
        o += members(v[1:]) if v[0] == '#' else [v]
    return list(dict.fromkeys(o))
TAGS = {'minecraft:planks': 'Planches (toutes)', 'minecraft:logs': 'Bûches (toutes)', 'minecraft:wooden_slabs': 'Dalles en bois (toutes)', 'minecraft:wool': 'Laine (toutes couleurs)', 'minecraft:stone_crafting_materials': 'Pierres (toutes)', 'minecraft:coals': 'Charbon (les deux)', 'minecraft:leaves': 'Feuilles (toutes)', 'minecraft:saplings': 'Pousses (toutes)', 'minecraft:small_flowers': 'Petites fleurs (toutes)', 'minecraft:sand': 'Sable (tous)', 'minecraft:beds': 'Lits (tous)', 'minecraft:fishes': 'Poissons (tous)', 'minecraft:eggs': 'Œufs (tous)'}
tags = {}
for t, n in TAGS.items():
    try: tags['#' + t] = {'k': 'groupe', 'id': '#' + t, 'n': n, 'm': [x for x in members(t) if x in ids]}
    except FileNotFoundError: print('pas de tag', t)
def ing(x):
    """ingrédient -> un id, un #groupe ou une liste d'ids"""
    if isinstance(x, list): return x if len(x) > 1 else x[0]
    if x[0] == '#' and x not in tags: return members(x[1:])
    return x
TYPES = {'minecraft:crafting_shaped': 'etabli', 'minecraft:crafting_shapeless': 'libre', 'minecraft:smelting': 'four', 'pluryte:metal_smelting': 'four_metaux', 'pluryte:forge_smelting': 'forge_pluryte'}
def recette(f):
    d = J(f); t = TYPES.get(d['type'])
    if not t: return
    g = [None] * 9
    if t == 'etabli':
        P = d['pattern']; ox = 1 if max(map(len, P)) == 1 else 0; oy = 1 if len(P) == 1 else 0
        for y, r in enumerate(P):
            for x, ch in enumerate(r):
                if ch != ' ': g[(y + oy) * 3 + x + ox] = ing(d['key'][ch])
    elif t == 'libre':
        for n, x in enumerate(d['ingredients']): g[n] = ing(x)
    else: g[4] = ing(d['ingredient'])
    o = {'f': os.path.basename(f)[:-5], 't': t, 'g': g, 'r': d['result']['id'], 'q': d['result'].get('count', 1)}
    if t not in ('etabli', 'libre'): o.update(xp=d.get('experience', 0), s=d.get('cookingtime', 200) / 20)
    return o
rows = items + list(tags.values()); n = 0
for ns, base in (('pluryte', MOD), ('minecraft', MC)):
    for f in sorted(glob.glob(f'{base}/data/{ns}/recipe/*.json')):
        r = recette(f)
        if r and (ns == 'pluryte' or r['t'] in ('etabli', 'libre', 'four')): rows.append({'k': 'craft' if ns == 'pluryte' else 'vanilla', **r}); n += 1
with open(f'{OUT}/donnees.json', 'w', encoding='utf8') as f: f.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
bad = {x for r in rows if r['k'] in ('craft', 'vanilla') for g in [*r['g'], r['r']] if g for x in (g if isinstance(g, list) else [g]) if x not in ids and x not in tags}
print(len(items), 'objets', n, 'recettes ; icônes ratées', rate, '; inconnus', bad)
