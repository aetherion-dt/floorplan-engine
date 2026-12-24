"""Geometry evidence for the pinned Schependomlaan export only."""
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

def probe_pair(sides):
    """Require central and lateral support at each of two depths per side."""
    if not isinstance(sides, list) or len(sides) != 2:
        return None
    pair = []
    for hits in sides:
        if not isinstance(hits, list) or len(hits) != 6:
            return None
        center = hits[0]
        if not isinstance(center, list) or len(center) != 1 or not center[0]:
            return None
        if any(h != [] and h != center for h in hits):
            return None
        for offset in (0, 3):
            if hits[offset] != center or center not in hits[offset+1:offset+3]:
                return None
        pair.append(center[0])
    return pair if pair[0] != pair[1] else None


if sys.argv[1:] == ['--check-probes']:
    proof = json.loads(Path('ifc-evidence.json').read_text())
    accepted = [row for row in proof['doors'] if row.get('pair')]
    assert len(accepted) == 69
    for row in accepted:
        assert probe_pair(row['hits']) == row['pair']
    a, b = ['A'], ['B']
    full = [a]*6
    other = [b]*6
    assert probe_pair([[a, a, [], a, [], a], other]) == ['A', 'B']
    for sparse in ([a,a,a,a,[],[]], [a,[],[],a,a,a], full[:-1],
                   [a,a,a,[],a,a], [a,a,None,a,a,a], [a,a,b,a,a,a]):
        assert probe_pair([sparse, other]) is None
        assert probe_pair([other, sparse]) is None
    assert probe_pair([full]) is None
    assert probe_pair([full,full]) is None
    print('69 stored pairs and 15 probe boundary cases passed')
    sys.exit(0)


base = json.loads(Path('ifc-graph.json').read_text())
raw = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(raw).hexdigest() != base['source']['sha256']:
    raise ValueError('Unexpected IFC revision')
data = {i: (t, v.replace('\n', '')) for i, t, v in
        re.findall(r'#(\d+)= IFC(\w+)\(([^;]*)\);', raw.decode('latin1'))}


def refs(i):
    return re.findall(r'#(\d+)', data[i][1])


def numbers(i):
    return tuple(map(float, data[i][1].strip('()').split(',')))


def pose(i):
    placement = data[i][1].split(',')[5][1:]
    parent, axis = refs(placement)
    origin, normal, direction = map(numbers, refs(axis))
    if normal != (0, 0, 1):
        raise ValueError('Tilted frame')
    return parent, origin, direction


def transform(origin, direction, u, v):
    x, y, _ = origin
    a, b, _ = direction
    return x+a*u-b*v, y+b*u+a*v


def footprint(i):
    shape = refs(i)[-1]
    geom = refs(refs(shape)[-1])[-1]
    if data[geom][0] == 'BOUNDINGBOX':
        # The box is not a room outline. Use its sibling swept profile.
        solid = refs(refs(shape)[0])[-1]
        profile, axis, _ = refs(solid)
        assert list(map(numbers, refs(axis))) == [(0,0,0), (0,0,1), (1,0,0)]
        poly = refs(profile)[-1]
    else:
        assert data[geom][0] == 'GEOMETRICCURVESET'
        poly, = refs(geom)
    assert data[poly][0] == 'POLYLINE'
    parent, origin, direction = pose(i)
    points = [transform(origin, direction, *numbers(j)) for j in refs(poly)]
    assert points[0] == points[-1]
    return parent, points


def inside(points, x, y):
    odd = False
    for (a,b), (c,d) in zip(points, points[1:]):
        if abs((x-a)*(d-b)-(y-b)*(c-a)) < 1e-6 and min(a,c)<=x<=max(a,c) and min(b,d)<=y<=max(b,d):
            return False
        if (b>y) != (d>y) and x < a+(c-a)*(y-b)/(d-b):
            odd = not odd
    return odd


# Spatial relationships are independent of the placement used for XY probes.
storeys = {i: refs(i)[1] for i,(kind,_) in data.items() if kind == 'BUILDINGSTOREY'}
membership = {}
for rel, (kind, _) in data.items():
    if kind == 'RELAGGREGATES':
        _, storey, *members = refs(rel)
        expected = 'SPACE'
    elif kind == 'RELCONTAINEDINSPATIALSTRUCTURE':
        _, *members, storey = refs(rel)
        expected = 'DOOR'
    else:
        continue
    if storey in storeys:
        for member in members:
            if data[member][0] == expected:
                membership.setdefault(member, set()).add(storey)


def floor_issue(levels, frames, heights):
    if any(len(ids) != 1 for ids in levels):
        return 'missing or ambiguous storey'
    if len(set().union(*levels)) != 1:
        return 'different storeys'
    storey = levels[0][0]
    if any(frame != storeys[storey] for frame in frames):
        return 'placement disagrees with storey'
    if any(abs(z-heights[0]) > 150 for z in heights[1:]):
        return 'relative elevation mismatch'
    return None


rooms = {node['id']: footprint(node['id']) for node in base['nodes']}
frames = {p for p, _ in rooms.values()}
offsets = [(u,v) for v in (150,250) for u in (0,-60,60)]


def inspect(door):
    try:
        frame, origin, direction = pose(door['id'])
    except ValueError:
        return dict(id=door['id'],reason='unsupported orientation')
    record = dict(id=door['id'], frame=frame, origin=origin, axis=direction)
    if frame not in frames or not door['widthMm'] or abs(origin[2]) > 150:
        return record
    record['hits'] = []
    for sign in (-1,1):
        hits = []
        for u,v in offsets:
            pt = transform(origin, direction, u, sign*v)
            hits.append([i for i,(parent,poly) in rooms.items() if frame==parent and inside(poly,*pt)])
        record['hits'].append(hits)
    pair = probe_pair(record['hits'])
    if pair:
        ids = [door['id'], *pair]
        levels = [sorted(membership.get(i, ())) for i in ids]
        frames_used = [pose(i)[0] for i in ids]
        heights = [pose(i)[1][2] for i in ids]
        record['floorCheck'] = dict(ids=ids, storeys=levels, frames=frames_used, localZmm=heights)
        reason = floor_issue(levels, frames_used, heights)
        if reason:
            record['reason'] = reason
        else:
            record['pair'] = pair
    return record


if '--test' in sys.argv:
    # Hold horizontal geometry constant, vary only spatial metadata.
    first, second = list(storeys)[:2]
    levels = [[first]]*3
    same = [storeys[first]]*3
    for k in range(3):
        for bad in ([], [first,second], [second]):
            changed = levels.copy()
            changed[k] = bad
            assert floor_issue(changed, same, [0]*3)
        frames_test = same.copy()
        frames_test[k] = storeys[second]
        assert floor_issue(levels, frames_test, [0]*3)
    for sign in (-1,1):
        assert floor_issue(levels, same, [0,0,sign*150]) is None
        assert floor_issue(levels, same, [0,0,sign*151])
    print('16 storey guard cases passed')

audit, inferred, remaining = [], [], []
for door in base['edges']+base['unresolved']:
    item = inspect(door)
    pair = item.get('pair')
    if 'a' in door:
        item['status'] = 'abstain' if not pair else ('match' if set(pair)=={door['a'],door['b']} else 'conflict')
    elif pair and set(door['rooms']).issubset(pair):
        item['status'] = 'inferred'
        inferred.append(dict(id=door['id'],a=pair[0],b=pair[1],widthMm=door['widthMm'],status='inferred'))
    else:
        item['status'] = 'unresolved'
        remaining.append(door)
    audit.append(item)

counts = Counter(row['status'] for row in audit)
assert len({d['id'] for d in audit}) == len(audit) == 205
assert not counts['conflict']
assert len(base['edges']) == 21 and len(inferred)+len(remaining)==184
result = {**base,'inferred':inferred,'unresolved':remaining}
proof = dict(storeyFrames=storeys,source=base['source'],offsetsMm=offsets,counts=counts,doors=audit)
for name, obj in [('augmented',result),('evidence',proof)]:
    Path('ifc-'+name+'.json').write_text(json.dumps(obj,indent=2,ensure_ascii=False)+'\n')
print(counts)
