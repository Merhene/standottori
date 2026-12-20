"""Build a body-only GLB. Python 3, standard library only."""
import hashlib
import json
import math
import struct
import sys
from collections import Counter
from pathlib import Path

source = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(source).hexdigest() != '8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c':
    raise ValueError('Unexpected HM08 source revision')

positions, texcoords, faces = [], [], []
group = None
for line in source.decode().splitlines():
    fields = line.split()
    if not fields:
        continue
    tag, *values = fields
    if tag == 'g':
        group = values[0]
    elif tag == 'v':
        positions.append(tuple(map(float, values[:3])))
    elif tag == 'vt':
        texcoords.append(tuple(map(float, values[:2])))
    elif tag == 'f' and group == 'body':
        faces.append([tuple(int(n)-1 for n in corner.split('/')[:2]) for corner in values])

assert len(faces) == 13378 and all(len(face) == 4 for face in faces)
assert {i for face in faces for i, _ in face} == set(range(13380))
edges = Counter()
pairs = {}
normals = [[0., 0., 0.] for _ in positions]
indices = []
for face in faces:
    for a, b in zip(face, face[1:] + face[:1]):
        edges[a[0], b[0]] += 1
    for tri in (face[:3], [face[0], face[2], face[3]]):
        a, b, c = [positions[i] for i, _ in tri]
        x, y, z = [p-q for p, q in zip(b, a)]
        u, v, w = [p-q for p, q in zip(c, a)]
        normal = (y*w-z*v, z*u-x*w, x*v-y*u)
        for pair in tri:
            indices.append(pairs.setdefault(pair, len(pairs)))
            # Accumulate by original position, not by split GPU index.
            for axis in range(3):
                normals[pair[0]][axis] += normal[axis]

assert all(n == 1 and edges[b, a] == 1 for (a, b), n in edges.items())
assert len(indices) == 26756 * 3
points = [positions[i] for i, _ in pairs]
smooth = [tuple(c/math.hypot(*normals[i]) for c in normals[i]) for i, _ in pairs]
# glTF's top-left origin represents OBJ (u,v) as (u,1-v).
uvs = [(texcoords[j][0], 1-texcoords[j][1]) for _, j in pairs]
data = bytearray()
views, accessors = [], []
for rows, fmt, kind in [(points, '<3f', 'VEC3'), (smooth, '<3f', 'VEC3'),
                        (uvs, '<2f', 'VEC2'), ([(i,) for i in indices], '<H', 'SCALAR')]:
    chunk = b''.join(struct.pack(fmt, *row) for row in rows)
    accessors.append(dict(bufferView=len(views), count=len(rows), type=kind,
                          componentType=5123 if kind == 'SCALAR' else 5126))
    views.append(dict(buffer=0, byteOffset=len(data), byteLength=len(chunk)))
    data.extend(chunk)
    data.extend(b'\0' * (-len(data) % 4))
accessors[0].update(min=list(map(min, zip(*points))), max=list(map(max, zip(*points))))
doc = dict(asset=dict(version='2.0', copyright='MakeHuman HM08 CC0'),
           scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name='Body')],
           meshes=[dict(primitives=[dict(attributes=dict(POSITION=0, NORMAL=1, TEXCOORD_0=2), indices=3)])],
           buffers=[dict(byteLength=len(data))], bufferViews=views, accessors=accessors)
meta = json.dumps(doc, separators=(',', ':')).encode()
meta += b' ' * (-len(meta) % 4)
output = Path(__file__).resolve().parents[1] / 'src/features/tattoo-playground/spike/body.glb'
output.parent.mkdir(parents=True, exist_ok=True)
output.write_bytes(struct.pack('<4sIIII', b'glTF', 2, 28+len(meta)+len(data), len(meta), 0x4E4F534A)
                   + meta + struct.pack('<I4s', len(data), b'BIN\0') + data)
print(len(points), 'GPU vertices;', len(indices)//3, 'triangles;', output.stat().st_size, 'bytes')
