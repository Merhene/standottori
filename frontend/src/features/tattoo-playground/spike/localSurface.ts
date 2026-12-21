import { Float32BufferAttribute, Vector3, type BufferGeometry } from 'three'

// HM08: +X anatomical left, +Y up, +Z anterior.
// Local charts are measured in model units around a surface anchor.

export type LocalMethod = 'unfold' | 'plane'

export interface SurfaceAnchor {
  face: number
  bary: [number, number, number]
  point: Vector3
  normal: Vector3
  tangent: Vector3
  bitangent: Vector3
}

export interface LocalMesh {
  weld: Int32Array
  welded: number
  positions: Float32Array
  normals: Float32Array
  faces: { gpu: [number, number, number]; id: [number, number, number] }[]
  adj: number[][]
  faceAdj: number[][]
  vertFaces: number[][]
  prepMs: number
}

export interface ChartVertex {
  i: number
  weld: number
  u: number
  v: number
  geo: number
}

export interface LocalChart {
  method: LocalMethod
  anchor: SurfaceAnchor
  radius: number
  vertices: ChartVertex[]
  triangles: { face: number; ids: [number, number, number]; uv: [number, number][] }[]
  placed: Uint8Array
  uv: Float32Array
  geo: Float64Array
  inverted: number
  collapsed: number
  unplaced: number
  ms: number
}

export const localViews = [
  'Anchor normal', 'Oblique', 'Front', 'Side', 'Back', 'Close-up',
]

export const localRegions = {
  deltoid: new Vector3(2.093, 5.445, 0.074),
  pectoral: new Vector3(1.12, 4.86, 1.12),
  clavicle: new Vector3(1.32, 5.542, 0.724),
  shoulder: new Vector3(1.72, 5.28, 0.62),
  posterior: new Vector3(1.35, 5.12, -0.58),
  armJoin: new Vector3(2.22, 4.78, 0.02),
  chestJoin: new Vector3(1.48, 5.02, 0.78),
  upperArm: new Vector3(2.297, 4.35, -0.12),
  forearm: new Vector3(3.55, 3.05, 1.05),
  upperBack: new Vector3(-0.198, 5.034, -0.52),
  leftShoulder: new Vector3(1.879, 5.647, 0.088),
  rightShoulder: new Vector3(-1.879, 5.647, 0.088),
  upperChest: new Vector3(0.12, 4.92, 1.18),
  biceps: new Vector3(2.533, 4.661, -0.079),
  elbow: new Vector3(3.135, 3.594, -0.13),
  abdomen: new Vector3(-0.133, 3.198, 1.62),
  leftFlank: new Vector3(1.276, 3.522, 0.41),
  rightFlank: new Vector3(-1.276, 3.522, 0.41),
  thigh: new Vector3(0.529, 1.614, 1.363),
  knee: new Vector3(0.562, 0.488, 1.243),
  calf: new Vector3(0.822, -0.11, -0.872),
  ankle: new Vector3(0.969, -1.719, -0.425),
  neck: new Vector3(0.05, 5.95, 0.42),
} as const

export type LocalRegion = keyof typeof localRegions

const tmpA = new Vector3()
const tmpB = new Vector3()
const tmpC = new Vector3()
const tmpD = new Vector3()

function keyOf(x: number, y: number, z: number) {
  return `${x},${y},${z}`
}

function rotateAround(v: Vector3, axis: Vector3, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle)
  return v.clone().multiplyScalar(c)
    .addScaledVector(axis.clone().cross(v), s)
    .addScaledVector(axis, axis.dot(v) * (1 - c))
}

export function stableFrame(normal: Vector3) {
  const n = normal.clone().normalize()
  const ref = Math.abs(n.y) < 0.86 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)
  const bitangent = ref.projectOnPlane(n)
  if (bitangent.lengthSq() < 1e-8) bitangent.set(1, 0, 0).projectOnPlane(n)
  bitangent.normalize()
  const tangent = bitangent.clone().cross(n).normalize()
  bitangent.copy(n).cross(tangent).normalize()
  return { normal: n, tangent, bitangent }
}

export function transportFrame(previous: SurfaceAnchor, normal: Vector3) {
  const n = normal.clone().normalize()
  const axis = previous.normal.clone().cross(n)
  const sin = axis.length()
  const cos = previous.normal.dot(n)
  let tangent = previous.tangent.clone()
  if (sin > 1e-6) tangent = rotateAround(tangent, axis.normalize(), Math.atan2(sin, cos))
  tangent.projectOnPlane(n)
  if (tangent.lengthSq() < 1e-8) return stableFrame(n)
  tangent.normalize()
  const bitangent = n.clone().cross(tangent).normalize()
  tangent.copy(bitangent).cross(n).normalize()
  return { normal: n, tangent, bitangent }
}

function barycentric(point: Vector3, a: Vector3, b: Vector3, c: Vector3): [number, number, number] {
  const v0 = tmpA.subVectors(b, a)
  const v1 = tmpB.subVectors(c, a)
  const v2 = tmpC.subVectors(point, a)
  const d00 = v0.dot(v0), d01 = v0.dot(v1), d11 = v1.dot(v1)
  const d20 = v2.dot(v0), d21 = v2.dot(v1)
  const denom = d00 * d11 - d01 * d01
  const v = denom ? (d11 * d20 - d01 * d21) / denom : 0
  const w = denom ? (d00 * d21 - d01 * d20) / denom : 0
  const u = 1 - v - w
  return [u, v, w]
}

function closestOnTriangle(point: Vector3, a: Vector3, b: Vector3, c: Vector3) {
  const ab = tmpA.subVectors(b, a)
  const ac = tmpB.subVectors(c, a)
  const ap = tmpC.subVectors(point, a)
  const d1 = ab.dot(ap), d2 = ac.dot(ap)
  if (d1 <= 0 && d2 <= 0) return { point: a.clone(), bary: [1, 0, 0] as [number, number, number] }
  const bp = tmpD.subVectors(point, b)
  const d3 = ab.dot(bp), d4 = ac.dot(bp)
  if (d3 >= 0 && d4 <= d3) return { point: b.clone(), bary: [0, 1, 0] as [number, number, number] }
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3)
    return { point: a.clone().addScaledVector(ab, v), bary: [1 - v, v, 0] as [number, number, number] }
  }
  const cp = point.clone().sub(c)
  const d5 = ab.dot(cp), d6 = ac.dot(cp)
  if (d6 >= 0 && d5 <= d6) return { point: c.clone(), bary: [0, 0, 1] as [number, number, number] }
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6)
    return { point: a.clone().addScaledVector(ac, w), bary: [1 - w, 0, w] as [number, number, number] }
  }
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6))
    return { point: b.clone().addScaledVector(c.clone().sub(b), w), bary: [0, 1 - w, w] as [number, number, number] }
  }
  const denom = 1 / (va + vb + vc)
  const v = vb * denom, w = vc * denom
  return { point: a.clone().addScaledVector(ab, v).addScaledVector(ac, w), bary: [1 - v - w, v, w] as [number, number, number] }
}

function facePoints(geometry: BufferGeometry, face: number) {
  const p = geometry.getAttribute('position')
  const idx = geometry.index!
  const ids = [idx.getX(face * 3), idx.getX(face * 3 + 1), idx.getX(face * 3 + 2)] as [number, number, number]
  return {
    ids,
    a: new Vector3().fromBufferAttribute(p, ids[0]),
    b: new Vector3().fromBufferAttribute(p, ids[1]),
    c: new Vector3().fromBufferAttribute(p, ids[2]),
  }
}

function interpolatedNormal(geometry: BufferGeometry, ids: [number, number, number], bary: [number, number, number]) {
  const n = geometry.getAttribute('normal')
  return new Vector3()
    .fromBufferAttribute(n, ids[0]).multiplyScalar(bary[0])
    .addScaledVector(new Vector3().fromBufferAttribute(n, ids[1]), bary[1])
    .addScaledVector(new Vector3().fromBufferAttribute(n, ids[2]), bary[2])
    .normalize()
}

export function makeAnchor(geometry: BufferGeometry, face: number, point: Vector3, previous?: SurfaceAnchor): SurfaceAnchor {
  const { ids, a, b, c } = facePoints(geometry, face)
  const hit = closestOnTriangle(point, a, b, c)
  const bary = barycentric(hit.point, a, b, c)
  const normal = interpolatedNormal(geometry, ids, bary)
  const frame = previous && previous.point.distanceTo(hit.point) < 0.38
    ? transportFrame(previous, normal)
    : stableFrame(normal)
  return { face, bary, point: hit.point, ...frame }
}

export function anchorFromHit(geometry: BufferGeometry, face: number, point: Vector3, previous?: SurfaceAnchor) {
  return makeAnchor(geometry, face, point, previous)
}

export function nearestAnchor(geometry: BufferGeometry, target: Vector3, previous?: SurfaceAnchor) {
  const idx = geometry.index!
  const p = geometry.getAttribute('position')
  let best = Infinity, face = 0, point = target.clone()
  for (let t = 0; t < idx.count; t += 3) {
    const a = new Vector3().fromBufferAttribute(p, idx.getX(t))
    const b = new Vector3().fromBufferAttribute(p, idx.getX(t + 1))
    const c = new Vector3().fromBufferAttribute(p, idx.getX(t + 2))
    const hit = closestOnTriangle(target, a, b, c)
    const d = hit.point.distanceToSquared(target)
    if (d < best) {
      best = d
      face = t / 3
      point = hit.point
    }
  }
  return makeAnchor(geometry, face, point, previous)
}

export function prepareLocalMesh(geometry: BufferGeometry): LocalMesh {
  const cached = geometry.userData.localMesh as LocalMesh | undefined
  const count = geometry.getAttribute('position').count
  if (cached && cached.weld.length === count && cached.vertFaces) return cached
  const started = performance.now()
  const p = geometry.getAttribute('position')
  const n = geometry.getAttribute('normal')
  const idx = geometry.index!
  const map = new Map<string, number>()
  const weld = new Int32Array(count)
  const positions: number[] = []
  const normals: number[] = []
  for (let i = 0; i < count; i++) {
    const key = keyOf(p.getX(i), p.getY(i), p.getZ(i))
    let id = map.get(key)
    if (id === undefined) {
      id = map.size
      map.set(key, id)
      positions.push(p.getX(i), p.getY(i), p.getZ(i))
      normals.push(n.getX(i), n.getY(i), n.getZ(i))
    } else {
      normals[id * 3] += n.getX(i)
      normals[id * 3 + 1] += n.getY(i)
      normals[id * 3 + 2] += n.getZ(i)
    }
    weld[i] = id
  }
  const welded = map.size
  const adjSets = Array.from({ length: welded }, () => new Set<number>())
  const faces: LocalMesh['faces'] = []
  const edgeFaces = new Map<string, number[]>()
  for (let t = 0; t < idx.count; t += 3) {
    const gpu: [number, number, number] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
    const id: [number, number, number] = [weld[gpu[0]], weld[gpu[1]], weld[gpu[2]]]
    const face = faces.length
    faces.push({ gpu, id })
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const i = id[a], j = id[b]
      if (i === j) continue
      adjSets[i].add(j)
      adjSets[j].add(i)
      const edge = i < j ? `${i}:${j}` : `${j}:${i}`
      const list = edgeFaces.get(edge) ?? []
      list.push(face)
      edgeFaces.set(edge, list)
    }
  }
  const vertFaces = Array.from({ length: welded }, () => [] as number[])
  faces.forEach((face, i) => face.id.forEach(id => vertFaces[id].push(i)))
  const faceAdj = Array.from({ length: faces.length }, () => [] as number[])
  for (const list of edgeFaces.values()) {
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        faceAdj[list[i]].push(list[j])
        faceAdj[list[j]].push(list[i])
      }
  }
  const mesh: LocalMesh = {
    weld,
    welded,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    faces,
    adj: adjSets.map(set => [...set]),
    faceAdj,
    vertFaces,
    prepMs: performance.now() - started,
  }
  geometry.userData.localMesh = mesh
  return mesh
}

class Heap {
  data: { i: number; d: number }[] = []
  push(i: number, d: number) {
    const data = this.data
    data.push({ i, d })
    let k = data.length - 1
    while (k > 0) {
      const p = (k - 1) >> 1
      if (data[p].d <= data[k].d) break
      ;[data[p], data[k]] = [data[k], data[p]]
      k = p
    }
  }
  pop() {
    const data = this.data
    if (!data.length) return
    const top = data[0]
    const last = data.pop()!
    if (data.length) {
      data[0] = last
      let k = 0
      while (true) {
        const l = k * 2 + 1, r = l + 1
        let s = k
        if (l < data.length && data[l].d < data[s].d) s = l
        if (r < data.length && data[r].d < data[s].d) s = r
        if (s === k) break
        ;[data[s], data[k]] = [data[k], data[s]]
        k = s
      }
    }
    return top
  }
}

function posOf(mesh: LocalMesh, i: number) {
  return new Vector3(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2])
}

function geodesic(mesh: LocalMesh, seeds: { i: number; d: number }[], radius: number) {
  const dist = new Float64Array(mesh.welded).fill(Infinity)
  const parent = new Int32Array(mesh.welded).fill(-1)
  const heap = new Heap()
  for (const seed of seeds) {
    if (seed.d < dist[seed.i]) {
      dist[seed.i] = seed.d
      heap.push(seed.i, seed.d)
    }
  }
  while (heap.data.length) {
    const node = heap.pop()!
    if (node.d !== dist[node.i] || node.d > radius) continue
    const a = posOf(mesh, node.i)
    for (const j of mesh.adj[node.i]) {
      const next = node.d + a.distanceTo(posOf(mesh, j))
      if (next < dist[j] && next <= radius + 1e-6) {
        dist[j] = next
        parent[j] = node.i
        heap.push(j, next)
      }
    }
  }
  return { dist, parent }
}

function project(anchor: SurfaceAnchor, point: Vector3) {
  const delta = point.clone().sub(anchor.point)
  return { u: delta.dot(anchor.tangent), v: delta.dot(anchor.bitangent) }
}

function signedArea(a: { u: number; v: number }, b: { u: number; v: number }, c: { u: number; v: number }) {
  return ((b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v)) / 2
}

function placeByEdges(
  a: { u: number; v: number },
  b: { u: number; v: number },
  dA: number,
  dB: number,
  sign: number,
) {
  const dx = b.u - a.u, dy = b.v - a.v
  const d = Math.hypot(dx, dy)
  if (d < 1e-8) return
  const x = (dA * dA - dB * dB + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, dA * dA - x * x))
  const mx = a.u + x * dx / d
  const my = a.v + x * dy / d
  const left = { u: mx - dy / d * h, v: my + dx / d * h }
  const right = { u: mx + dy / d * h, v: my - dx / d * h }
  const leftSign = Math.sign(signedArea(a, b, left)) || sign
  return leftSign === sign ? left : right
}

function placeInFace(
  mesh: LocalMesh,
  face: number,
  vertex: number,
  uv: Float32Array,
  placed: Uint8Array,
  sign: number,
) {
  const id = mesh.faces[face].id
  const slot = id.indexOf(vertex)
  if (slot < 0) return
  const i0 = id[slot], i1 = id[(slot + 1) % 3], i2 = id[(slot + 2) % 3]
  if (!placed[i1] || !placed[i2]) return
  return placeByEdges(
    { u: uv[i1 * 2], v: uv[i1 * 2 + 1] },
    { u: uv[i2 * 2], v: uv[i2 * 2 + 1] },
    posOf(mesh, i0).distanceTo(posOf(mesh, i1)),
    posOf(mesh, i0).distanceTo(posOf(mesh, i2)),
    sign,
  )
}

function unfold(
  mesh: LocalMesh,
  anchor: SurfaceAnchor,
  included: Uint8Array,
  dist: Float64Array,
  parent: Int32Array,
  seed: [number, number, number],
) {
  const uv = new Float32Array(mesh.welded * 2)
  const placed = new Uint8Array(mesh.welded)
  const order = [...seed, ...Array.from({ length: mesh.welded }, (_, i) => i)
    .filter(i => included[i] && !seed.includes(i))
    .sort((a, b) => dist[a] - dist[b])]
  for (const i of seed) {
    const q = project(anchor, posOf(mesh, i))
    uv[i * 2] = q.u
    uv[i * 2 + 1] = q.v
    placed[i] = 1
  }
  const seedUv = seed.map(i => ({ u: uv[i * 2], v: uv[i * 2 + 1] }))
  const seedSign = Math.sign(signedArea(seedUv[0], seedUv[1], seedUv[2])) || 1
  let unplaced = 0
  for (const i of order) {
    if (placed[i]) continue
    const neighbors = mesh.adj[i].filter(j => placed[j])
    const candidates: { u: number; v: number }[] = []
    for (const face of mesh.vertFaces[i]) {
      const hit = placeInFace(mesh, face, i, uv, placed, seedSign)
      if (hit) candidates.push(hit)
    }
    if (candidates.length) {
      uv[i * 2] = candidates.reduce((s, c) => s + c.u, 0) / candidates.length
      uv[i * 2 + 1] = candidates.reduce((s, c) => s + c.v, 0) / candidates.length
      placed[i] = 1
      continue
    }
    const p = parent[i] >= 0 && placed[parent[i]] ? parent[i] : neighbors[0]
    if (p === undefined) {
      unplaced++
      continue
    }
    const from = posOf(mesh, p)
    const to = posOf(mesh, i)
    const edge = to.clone().sub(from)
    const q = project(anchor, to)
    const origin = project(anchor, from)
    const dirU = q.u - origin.u, dirV = q.v - origin.v
    const planar = Math.hypot(dirU, dirV) || 1
    const length = edge.length()
    uv[i * 2] = uv[p * 2] + dirU / planar * length
    uv[i * 2 + 1] = uv[p * 2 + 1] + dirV / planar * length
    placed[i] = 1
  }
  relax(mesh, included, placed, uv, seed)
  return { uv, placed, unplaced, seedSign }
}

function relax(
  mesh: LocalMesh,
  included: Uint8Array,
  placed: Uint8Array,
  uv: Float32Array,
  seed: [number, number, number],
) {
  const pinned = new Set(seed)
  for (let iter = 0; iter < 10; iter++) {
    for (let i = 0; i < mesh.welded; i++) {
      if (!included[i] || !placed[i] || pinned.has(i)) continue
      let u = 0, v = 0, w = 0
      const here = posOf(mesh, i)
      for (const j of mesh.adj[i]) {
        if (!placed[j]) continue
        const rest = here.distanceTo(posOf(mesh, j))
        const du = uv[i * 2] - uv[j * 2]
        const dv = uv[i * 2 + 1] - uv[j * 2 + 1]
        const len = Math.hypot(du, dv) || 1e-8
        u += uv[j * 2] + du / len * rest
        v += uv[j * 2 + 1] + dv / len * rest
        w++
      }
      if (!w) continue
      uv[i * 2] = uv[i * 2] * 0.35 + (u / w) * 0.65
      uv[i * 2 + 1] = uv[i * 2 + 1] * 0.35 + (v / w) * 0.65
    }
  }
}

function countDefects(mesh: LocalMesh, faces: number[], uv: Float32Array, placed: Uint8Array, seedSign: number) {
  let inverted = 0, collapsed = 0
  for (const face of faces) {
    const id = mesh.faces[face].id
    if (id.some(i => !placed[i])) continue
    const pts = id.map(i => ({ u: uv[i * 2], v: uv[i * 2 + 1] }))
    const area = signedArea(pts[0], pts[1], pts[2])
    if (Math.abs(area) < 1e-8) collapsed++
    else if (Math.sign(area) !== seedSign) inverted++
  }
  return { inverted, collapsed }
}

export interface ArtworkFootprint {
  width: number
  height: number
  angle: number
}

export function artworkRadius(width: number, height = width) {
  const halfDiag = 0.5 * Math.hypot(width, height)
  return halfDiag + 0.28 + 0.16 * Math.max(width, height)
}

function rotateLocal(u: number, v: number, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle)
  return { x: c * u + s * v, y: -s * u + c * v }
}

export function inArtworkRect(u: number, v: number, footprint: ArtworkFootprint, pad = 0) {
  const q = rotateLocal(u, v, footprint.angle * Math.PI / 180)
  return Math.abs(q.x) <= footprint.width / 2 + pad && Math.abs(q.y) <= footprint.height / 2 + pad
}

function orient2(a: [number, number], b: [number, number], c: [number, number]) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

function segmentsCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]) {
  const o1 = orient2(a, b, c), o2 = orient2(a, b, d), o3 = orient2(c, d, a), o4 = orient2(c, d, b)
  return o1 * o2 < 0 && o3 * o4 < 0
}

function pointInTri(point: [number, number], tri: [number, number][]) {
  const [a, b, c] = tri
  const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
  if (Math.abs(den) < 1e-12) return false
  const w1 = ((b[1] - c[1]) * (point[0] - c[0]) + (c[0] - b[0]) * (point[1] - c[1])) / den
  const w2 = ((c[1] - a[1]) * (point[0] - c[0]) + (a[0] - c[0]) * (point[1] - c[1])) / den
  const w3 = 1 - w1 - w2
  return w1 >= -1e-6 && w2 >= -1e-6 && w3 >= -1e-6
}

export function triangleHitsFootprint(uv: [number, number][], footprint: ArtworkFootprint, pad = 0.012) {
  const angle = footprint.angle * Math.PI / 180
  const local = uv.map(([u, v]) => {
    const q = rotateLocal(u, v, angle)
    return [q.x, q.y] as [number, number]
  })
  const hw = footprint.width / 2 + pad, hh = footprint.height / 2 + pad
  if (local.some(([x, y]) => Math.abs(x) <= hw && Math.abs(y) <= hh)) return true
  const corners: [number, number][] = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]
  if (corners.some(corner => pointInTri(corner, local))) return true
  for (let i = 0; i < 3; i++) {
    const a = local[i], b = local[(i + 1) % 3]
    for (let e = 0; e < 4; e++) {
      if (segmentsCross(a, b, corners[e], corners[(e + 1) % 4])) return true
    }
  }
  return false
}

function anisotropicKeep(
  mesh: LocalMesh,
  anchor: SurfaceAnchor,
  dist: Float64Array,
  radius: number,
  footprint?: ArtworkFootprint,
) {
  const included = new Uint8Array(mesh.welded)
  const halfDiag = footprint ? 0.5 * Math.hypot(footprint.width, footprint.height) : radius
  const core = footprint ? halfDiag + 0.2 : radius
  const pad = footprint ? 0.38 + 0.12 * Math.max(footprint.width, footprint.height) : 0
  for (let i = 0; i < mesh.welded; i++) {
    if (dist[i] > radius) continue
    if (!footprint) {
      included[i] = 1
      continue
    }
    const q = project(anchor, posOf(mesh, i))
    if (dist[i] <= core || inArtworkRect(q.u, q.v, footprint, pad)) included[i] = 1
  }
  return included
}

export function buildChart(
  mesh: LocalMesh,
  anchor: SurfaceAnchor,
  radius: number,
  method: LocalMethod,
  footprint?: ArtworkFootprint,
): LocalChart {
  const started = performance.now()
  const seedFace = mesh.faces[anchor.face]
  const seed = seedFace.id
  const seeds = seed.map((i, k) => ({
    i,
    d: posOf(mesh, i).distanceTo(anchor.point) * (anchor.bary[k] >= 0 ? 1 : 1),
  }))
  const { dist, parent } = geodesic(mesh, seeds, radius + 0.55)
  const included = anisotropicKeep(mesh, anchor, dist, radius, footprint)
  const faces: number[] = []
  const seen = new Uint8Array(mesh.faces.length)
  const stack = [anchor.face]
  seen[anchor.face] = 1
  while (stack.length) {
    const face = stack.pop()!
    const ids = mesh.faces[face].id
    const centroid = (dist[ids[0]] + dist[ids[1]] + dist[ids[2]]) / 3
    if (face === anchor.face || ids.every(i => included[i]) || (!footprint && centroid <= radius)) {
      faces.push(face)
      for (const i of ids) included[i] = 1
    }
    for (const next of mesh.faceAdj[face]) {
      if (seen[next]) continue
      const nids = mesh.faces[next].id
      if (nids.some(i => included[i] || dist[i] <= radius + 0.2)) {
        seen[next] = 1
        stack.push(next)
      }
    }
  }
  let uv: Float32Array
  let placed: Uint8Array
  let unplaced = 0
  let seedSign = 1
  if (method === 'plane') {
    uv = new Float32Array(mesh.welded * 2)
    placed = new Uint8Array(mesh.welded)
    for (let i = 0; i < mesh.welded; i++) {
      if (!included[i]) continue
      const q = project(anchor, posOf(mesh, i))
      uv[i * 2] = q.u
      uv[i * 2 + 1] = q.v
      placed[i] = 1
    }
    const seedUv = seed.map(i => ({ u: uv[i * 2], v: uv[i * 2 + 1] }))
    seedSign = Math.sign(signedArea(seedUv[0], seedUv[1], seedUv[2])) || 1
  } else {
    const unfolded = unfold(mesh, anchor, included, dist, parent, seed)
    uv = unfolded.uv
    placed = unfolded.placed
    unplaced = unfolded.unplaced
    seedSign = unfolded.seedSign
  }
  const triangles: LocalChart['triangles'] = []
  const vertices: ChartVertex[] = []
  const used = new Set<number>()
  for (const face of faces) {
    const { gpu, id } = mesh.faces[face]
    if (id.some(i => !placed[i])) continue
    triangles.push({
      face,
      ids: gpu,
      uv: id.map(i => [uv[i * 2], uv[i * 2 + 1]] as [number, number]),
    })
    id.forEach((weld, k) => {
      if (used.has(gpu[k])) return
      used.add(gpu[k])
      vertices.push({ i: gpu[k], weld, u: uv[weld * 2], v: uv[weld * 2 + 1], geo: dist[weld] })
    })
  }
  const defects = countDefects(mesh, faces, uv, placed, seedSign)
  return {
    method, anchor, radius, vertices, triangles, placed, uv, geo: dist,
    inverted: defects.inverted, collapsed: defects.collapsed, unplaced,
    ms: performance.now() - started,
  }
}

export function ensureLocalAttribute(geometry: BufferGeometry) {
  const count = geometry.getAttribute('position').count
  const attr = geometry.getAttribute('hmLocal')
  if (attr && attr.count === count) return
  geometry.setAttribute('hmLocal', new Float32BufferAttribute(new Float32Array(count * 4), 4))
}

export function applyChart(geometry: BufferGeometry, mesh: LocalMesh, chart: LocalChart) {
  ensureLocalAttribute(geometry)
  const attr = geometry.getAttribute('hmLocal')
  const count = geometry.getAttribute('position').count
  for (let i = 0; i < count; i++) {
    const weld = mesh.weld[i]
    if (chart.placed[weld]) attr.setXYZW(i, chart.uv[weld * 2], chart.uv[weld * 2 + 1], 1, chart.geo[weld])
    else attr.setXYZW(i, 0, 0, 0, 0)
  }
  attr.needsUpdate = true
}

function areaWeightStats(rows: { area: number; value: number }[]) {
  if (!rows.length) return [0, 0, 0, 0]
  const sorted = [...rows].sort((a, b) => a.value - b.value)
  const total = sorted.reduce((s, r) => s + r.area, 0)
  const pick = (q: number) => {
    let acc = 0
    for (const row of sorted) {
      acc += row.area
      if (acc >= total * q) return row.value
    }
    return sorted[sorted.length - 1].value
  }
  return [0.5, 0.95, 0.99].map(q => +pick(q).toFixed(3)).concat(+sorted[sorted.length - 1].value.toFixed(3))
}

function orient(a: [number, number], b: [number, number], c: [number, number]) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

function crosses(a: [number, number], b: [number, number], c: [number, number], d: [number, number]) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b)
  return o1 * o2 < 0 && o3 * o4 < 0
}

function inside(point: [number, number], tri: [number, number][]) {
  const [a, b, c] = tri
  const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
  if (Math.abs(den) < 1e-12) return false
  const w1 = ((b[1] - c[1]) * (point[0] - c[0]) + (c[0] - b[0]) * (point[1] - c[1])) / den
  const w2 = ((c[1] - a[1]) * (point[0] - c[0]) + (a[0] - c[0]) * (point[1] - c[1])) / den
  const w3 = 1 - w1 - w2
  return w1 > 1e-5 && w2 > 1e-5 && w3 > 1e-5
}

function overlaps(a: [number, number][], b: [number, number][]) {
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      if (crosses(a[i], a[(i + 1) % 3], b[j], b[(j + 1) % 3])) return true
  return a.some(p => inside(p, b)) || b.some(p => inside(p, a))
}

export function measureChart(
  geometry: BufferGeometry,
  chart: LocalChart,
  size: number,
  angle = 0,
  height = size,
) {
  const footprintSpec = { width: size, height, angle }
  const p = geometry.getAttribute('position')
  const rows: {
    area: number
    areaRatio: number
    aniso: number
    s1: number
    s2: number
    footprint: boolean
    inverted: boolean
    collapsed: boolean
    xyz: number[]
  }[] = []
  let inverted = 0, collapsed = 0, supportedArea = 0, footprintArea = 0
  const majority = chart.triangles.length
    ? Math.sign(((chart.triangles[0].uv[1][0] - chart.triangles[0].uv[0][0]) * (chart.triangles[0].uv[2][1] - chart.triangles[0].uv[0][1])
      - (chart.triangles[0].uv[2][0] - chart.triangles[0].uv[0][0]) * (chart.triangles[0].uv[1][1] - chart.triangles[0].uv[0][1])))
    : 1
  const edges = new Map<string, number>()
  for (const tri of chart.triangles) {
    const A = new Vector3().fromBufferAttribute(p, tri.ids[0])
    const B = new Vector3().fromBufferAttribute(p, tri.ids[1])
    const C = new Vector3().fromBufferAttribute(p, tri.ids[2])
    const e1 = B.clone().sub(A), e2 = C.clone().sub(A)
    const geom = e1.clone().cross(e2)
    const area = geom.length() / 2
    supportedArea += area
    const qs = tri.uv.map(([u, v]) => ({ u, v }))
    const signed = signedArea(qs[0], qs[1], qs[2])
    if (Math.abs(signed) < 1e-8) collapsed++
    else if (Math.sign(signed) !== (majority || 1)) inverted++
    const xAxis = e1.clone().normalize()
    const normal = geom.clone().normalize()
    const yAxis = normal.clone().cross(xAxis).normalize()
    const p1 = [e1.dot(xAxis), e1.dot(yAxis)]
    const p2 = [e2.dot(xAxis), e2.dot(yAxis)]
    const det = p1[0] * p2[1] - p2[0] * p1[1]
    const du1 = qs[1].u - qs[0].u, dv1 = qs[1].v - qs[0].v
    const du2 = qs[2].u - qs[0].u, dv2 = qs[2].v - qs[0].v
    const j00 = det ? (du1 * p2[1] - du2 * p1[1]) / det : 0
    const j01 = det ? (du2 * p1[0] - du1 * p2[0]) / det : 0
    const j10 = det ? (dv1 * p2[1] - dv2 * p1[1]) / det : 0
    const j11 = det ? (dv2 * p1[0] - dv1 * p2[0]) / det : 0
    const a = j00 * j00 + j10 * j10
    const b = j00 * j01 + j10 * j11
    const c = j01 * j01 + j11 * j11
    const disc = Math.sqrt(Math.max(0, (a - c) * (a - c) + 4 * b * b))
    const s1 = Math.sqrt(Math.max(0, (a + c + disc) / 2))
    const s2 = Math.sqrt(Math.max(0, (a + c - disc) / 2))
    const footprint = triangleHitsFootprint(tri.uv as [number, number][], footprintSpec)
    if (footprint) footprintArea += area
    rows.push({
      area, areaRatio: Math.abs(signed) / Math.max(area, 1e-9),
      aniso: s1 / Math.max(s2, 1e-6), s1, s2, footprint,
      inverted: Math.abs(signed) >= 1e-8 && Math.sign(signed) !== (majority || 1),
      collapsed: Math.abs(signed) < 1e-8,
      xyz: A.toArray().map(v => +v.toFixed(3)),
    })
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) {
      const key = [Math.min(tri.ids[i], tri.ids[j]), Math.max(tri.ids[i], tri.ids[j])].join(':')
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  }
  let overlapping = 0, footprintOverlaps = 0
  const footprintFlags = rows.map(r => r.footprint)
  for (let i = 0; i < chart.triangles.length; i++)
    for (let j = i + 1; j < chart.triangles.length; j++) {
      const a = chart.triangles[i], b = chart.triangles[j]
      const aw = a.ids.map(id => geometry.userData.localMesh ? (geometry.userData.localMesh as LocalMesh).weld[id] : id)
      const bw = b.ids.map(id => geometry.userData.localMesh ? (geometry.userData.localMesh as LocalMesh).weld[id] : id)
      if (aw.some(id => bw.includes(id)) || a.ids.some(id => b.ids.includes(id))) continue
      if (!overlaps(a.uv as [number, number][], b.uv as [number, number][])) continue
      overlapping++
      if (footprintFlags[i] || footprintFlags[j]) footprintOverlaps++
    }
  const pack = (list: typeof rows) => ({
    triangles: list.length,
    area: +list.reduce((s, r) => s + r.area, 0).toFixed(4),
    inverted: list.filter(r => r.inverted).length,
    collapsed: list.filter(r => r.collapsed).length,
    areaDist: areaWeightStats(list.map(r => ({ area: r.area, value: r.areaRatio }))),
    aniso: areaWeightStats(list.map(r => ({ area: r.area, value: r.aniso }))),
    stretchMax: areaWeightStats(list.map(r => ({ area: r.area, value: r.s1 }))),
    stretchMin: areaWeightStats(list.map(r => ({ area: r.area, value: r.s2 }))),
  })
  const footprint = rows.filter(r => r.footprint)
  let samples = 0, hits = 0
  const n = 28
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = ((x + 0.5) / n - 0.5) * size
      const v = ((y + 0.5) / n - 0.5) * height
      const c = Math.cos(-angle), s = Math.sin(-angle)
      const qu = c * u + s * v
      const qv = -s * u + c * v
      samples++
      if (chart.triangles.some(tri => {
        const [a, b, c3] = tri.uv
        const den = (b[1] - c3[1]) * (a[0] - c3[0]) + (c3[0] - b[0]) * (a[1] - c3[1])
        if (Math.abs(den) < 1e-12) return false
        const w1 = ((b[1] - c3[1]) * (qu - c3[0]) + (c3[0] - b[0]) * (qv - c3[1])) / den
        const w2 = ((c3[1] - a[1]) * (qu - c3[0]) + (a[0] - c3[0]) * (qv - c3[1])) / den
        const w3 = 1 - w1 - w2
        return w1 >= -1e-4 && w2 >= -1e-4 && w3 >= -1e-4
      })) hits++
    }
  return {
    method: chart.method,
    radius: +chart.radius.toFixed(3),
    ms: +chart.ms.toFixed(2),
    vertices: chart.vertices.length,
    triangles: chart.triangles.length,
    inverted,
    collapsed,
    overlapping,
    footprintOverlaps,
    unplaced: chart.unplaced,
    sharedEdgeDiscontinuities: 0,
    patchArea: +supportedArea.toFixed(4),
    footprintArea: +footprintArea.toFixed(4),
    unusedArea: +Math.max(0, supportedArea - footprintArea).toFixed(4),
    coverage: +(hits / samples).toFixed(4),
    patch: pack(rows),
    footprint: pack(footprint),
    worst: [...rows].sort((a, b) => b.aniso - a.aniso).slice(0, 3).map(r => ({ aniso: +r.aniso.toFixed(2), xyz: r.xyz })),
  }
}
