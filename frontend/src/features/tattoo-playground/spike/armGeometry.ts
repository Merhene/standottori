import { Float32BufferAttribute, Vector3, type BufferGeometry } from 'three'

// HM08 A-pose. +X is anatomical left. Wrist matches the forearm spike.
// Distal cuts flare into the palm below d≈-0.18; proximal cuts merge with
// the torso after the last isolated contour near Y=4.80.
const wrist = new Vector3(4.190, 2.491, 1.618)
const toElbow = new Vector3(3.236, 3.399, .390).sub(wrist).normalize()
const outerRef = new Vector3(.3005, .8003, .5189)
export const sleeveGuides = ['Wrist', 'Outer', 'Elbow', 'Inner', 'Biceps', 'Triceps', 'Upper']
const samples = 48

interface Section {
  center: Vector3
  tangent: Vector3
  outer: Vector3
  right: Vector3
  points: Vector3[]
  dist: number[]
  circumference: number
  s: number
}

function weld(body: BufferGeometry) {
  const p = body.getAttribute('position')
  const map = new Map<string, number>()
  return Array.from({ length: p.count }, (_, i) => {
    const key = `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`
    if (!map.has(key)) map.set(key, i)
    return map.get(key)!
  })
}

function cut(body: BufferGeometry, ids: number[], origin: Vector3, normal: Vector3) {
  const p = body.getAttribute('position')
  const idx = body.index!
  const nodes = new Map<number, Vector3>()
  const edges = new Map<number, number[]>()
  for (let i = 0; i < idx.count; i += 3) {
    const hits: number[] = []
    for (let j = 0; j < 3; j++) {
      const a = ids[idx.getX(i + j)], b = ids[idx.getX(i + (j + 1) % 3)]
      const A = new Vector3().fromBufferAttribute(p, a)
      const B = new Vector3().fromBufferAttribute(p, b)
      const da = A.clone().sub(origin).dot(normal), db = B.clone().sub(origin).dot(normal)
      if ((da > 0) === (db > 0)) continue
      const key = Math.min(a, b) * p.count + Math.max(a, b)
      if (!nodes.has(key)) {
        nodes.set(key, A.lerp(B, da / (da - db)))
        edges.set(key, [])
      }
      hits.push(key)
    }
    if (hits.length >= 2) {
      edges.get(hits[0])!.push(hits[1])
      edges.get(hits[1])!.push(hits[0])
    }
  }
  const loops: Vector3[][] = []
  for (const start of [...nodes.keys()]) {
    if (!nodes.has(start)) continue
    const loop: Vector3[] = []
    let current = start
    do {
      loop.push(nodes.get(current)!)
      nodes.delete(current)
      const next = (edges.get(current) ?? []).find(k => nodes.has(k))
      if (next == null) break
      current = next
    } while (current !== start)
    if (loop.length >= 8) loops.push(loop)
  }
  return loops
}

function isolated(loops: Vector3[][], left: boolean, hint: Vector3) {
  const side = left ? 1 : -1
  let best: { loop: Vector3[], center: Vector3, d: number } | undefined
  for (const loop of loops) {
    const xs = loop.map(q => q.x)
    if (left ? Math.min(...xs) < 1.45 : Math.max(...xs) > -1.45) continue
    const center = new Vector3()
    for (const q of loop) center.add(q)
    center.multiplyScalar(1 / loop.length)
    let circumference = 0
    for (let i = 0; i < loop.length; i++) circumference += loop[i].distanceTo(loop[(i + 1) % loop.length])
    if (circumference > 3.6 || circumference < .9) continue
    const d = center.distanceTo(hint)
    if (center.x * side > 1.6 && (!best || d < best.d)) best = { loop, center, d }
  }
  return best
}

function seed(left: boolean) {
  const m = left ? 1 : -1
  const points = [
    wrist.clone(),
    wrist.clone().addScaledVector(toElbow, .55),
    wrist.clone().addScaledVector(toElbow, 1.15),
    new Vector3(3.236, 3.399, .390),
    new Vector3(2.80, 3.81, .12),
    new Vector3(2.37, 4.27, .07),
    new Vector3(2.16, 4.54, .05),
    new Vector3(2.07, 4.68, .03),
  ]
  return points.map(p => p.clone().setX(p.x * m))
}

function refine(body: BufferGeometry, ids: number[], left: boolean) {
  const centers = seed(left)
  for (let iter = 0; iter < 5; iter++) {
    for (let i = 0; i < centers.length; i++) {
      const prev = centers[Math.max(0, i - 1)], next = centers[Math.min(centers.length - 1, i + 1)]
      const tangent = next.clone().sub(prev)
      if (tangent.lengthSq() < 1e-8) continue
      tangent.normalize()
      const hit = isolated(cut(body, ids, centers[i], tangent), left, centers[i])
      if (!hit) throw new Error('Unreliable HM08 arm section')
      centers[i].copy(hit.center)
    }
  }
  return centers
}

function resample(centers: Vector3[], count: number) {
  const dist = [0]
  for (let i = 1; i < centers.length; i++) dist.push(dist[i - 1] + centers[i].distanceTo(centers[i - 1]))
  const total = dist[dist.length - 1]
  return Array.from({ length: count + 1 }, (_, i) => {
    const s = total * i / count
    let k = 1
    while (k < dist.length - 1 && dist[k] < s) k++
    const t = (s - dist[k - 1]) / (dist[k] - dist[k - 1] || 1)
    return { point: centers[k - 1].clone().lerp(centers[k], t), s }
  })
}

function transport(prev: Vector3, from: Vector3, to: Vector3) {
  const axis = from.clone().cross(to)
  if (axis.lengthSq() < 1e-10) return prev.clone().projectOnPlane(to).normalize()
  const angle = Math.acos(Math.min(1, Math.max(-1, from.dot(to))))
  return prev.clone().applyAxisAngle(axis.normalize(), angle).projectOnPlane(to).normalize()
}

function section(body: BufferGeometry, ids: number[], left: boolean, center: Vector3, tangent: Vector3, outer: Vector3, s: number, previous?: Section): Section {
  const hit = isolated(cut(body, ids, center, tangent), left, center)
  if (!hit) throw new Error('Joined or missing HM08 arm contour')
  const right = tangent.clone().cross(outer).normalize()
  // Orient from the whole contour. The first edge after the outer vertex is too
  // noisy and was reversing some rings, so neighboring sections disagreed by ~0.5 u.
  let ordered = hit.loop.slice()
  let area = 0
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i].clone().sub(hit.center), b = ordered[(i + 1) % ordered.length].clone().sub(hit.center)
    area += a.dot(outer) * b.dot(right) - a.dot(right) * b.dot(outer)
  }
  if (area < 0) ordered.reverse()
  let start = 0
  if (previous) {
    let best = Infinity
    ordered.forEach((q, i) => {
      const d = q.distanceTo(previous.points[0])
      if (d < best) {
        best = d
        start = i
      }
    })
  } else {
    let best = -Infinity
    ordered.forEach((q, i) => {
      const score = q.clone().sub(hit.center).dot(outer)
      if (score > best) {
        best = score
        start = i
      }
    })
  }
  ordered = ordered.map((_, i) => ordered[(start + i) % ordered.length])
  const dist = [0]
  for (let i = 0; i < ordered.length; i++) dist.push(dist[i] + ordered[i].distanceTo(ordered[(i + 1) % ordered.length]))
  return { center: hit.center, tangent, outer, right, points: ordered, dist, circumference: dist[ordered.length], s }
}

function project(row: Section, point: Vector3) {
  const q = point.clone().sub(row.center)
  const x = q.dot(row.outer), y = q.dot(row.right)
  let error = Infinity, arc = 0
  for (let i = 0; i < row.points.length; i++) {
    const a = row.points[i].clone().sub(row.center), b = row.points[(i + 1) % row.points.length].clone().sub(row.center)
    const ax = a.dot(row.outer), ay = a.dot(row.right), bx = b.dot(row.outer), by = b.dot(row.right)
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    const d = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2
    if (d < error) {
      error = d
      arc = row.dist[i] + t * (row.dist[i + 1] - row.dist[i])
    }
  }
  return { u: (arc / row.circumference + .25) % 1, error }
}

// Station by the cross-section plane, not Euclidean nearest point.
// Closest-point assignment clamps anything past either endpoint onto that
// endpoint, which collapses wrist and upper-arm triangles onto one ring.
function station(rows: Section[], point: Vector3) {
  const plane = (center: Vector3, tangent: Vector3) => point.clone().sub(center).dot(tangent)
  let best: { i: number, t: number, radial: number } | undefined
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1]
    let t0 = 0, t1 = 1
    let f0 = plane(a.center, a.tangent)
    let f1 = plane(b.center, b.tangent)
    if (f0 * f1 > 0) continue
    for (let step = 0; step < 12; step++) {
      const t = (t0 + t1) / 2
      const center = a.center.clone().lerp(b.center, t)
      const tangent = a.tangent.clone().lerp(b.tangent, t).normalize()
      const f = plane(center, tangent)
      if (f0 * f <= 0) {
        t1 = t
        f1 = f
      } else {
        t0 = t
        f0 = f
      }
    }
    const t = (t0 + t1) / 2
    const center = a.center.clone().lerp(b.center, t)
    const radial = point.distanceTo(center)
    if (!best || radial < best.radial) best = { i, t, radial }
  }
  return best
}

function calibrate(body: BufferGeometry, ids: number[], left: boolean) {
  const centers = refine(body, ids, left)
  const spine = resample(centers, samples)
  const rows: Section[] = []
  let outer = outerRef.clone().setX(outerRef.x * (left ? 1 : -1))
  for (let i = 0; i < spine.length; i++) {
    const prev = spine[Math.max(0, i - 1)].point, next = spine[Math.min(spine.length - 1, i + 1)].point
    const tangent = next.clone().sub(prev).normalize()
    if (i) outer = transport(outer, rows[i - 1].tangent, tangent)
    else outer = outer.projectOnPlane(tangent).normalize()
    rows.push(section(body, ids, left, spine[i].point, tangent, outer, spine[i].s, rows[i - 1]))
  }
  const length = rows[rows.length - 1].s
  const elbow = rows.reduce((best, row) => Math.abs(row.center.distanceTo(centers[3]) ) < Math.abs(best.center.distanceTo(centers[3])) ? row : best)
  return { rows, length, elbow: elbow.s / length, centers }
}

export function prepareArms(body: BufferGeometry) {
  const started = performance.now()
  const ids = weld(body)
  const left = calibrate(body, ids, true)
  const right = calibrate(body, ids, false)
  const attr = body.getAttribute('hmLimb') as Float32BufferAttribute | undefined
    ?? new Float32BufferAttribute(new Float32Array(body.getAttribute('position').count * 4), 4)
  const positions = body.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    const point = new Vector3().fromBufferAttribute(positions, i)
    const side = point.x >= 0 ? left : right
    const hit = station(side.rows, point)
    if (!hit || hit.radial > .62) {
      attr.setXYZW(i, 0, 0, 0, 0)
      continue
    }
    const a = side.rows[hit.i], b = side.rows[hit.i + 1]
    const start = project(a, point), end = project(b, point)
    if (Math.min(start.error, end.error) > .32 ** 2) {
      attr.setXYZW(i, 0, 0, 0, 0)
      continue
    }
    const delta = end.u - start.u
    const u = start.u + hit.t * (delta - Math.round(delta))
    const angle = 2 * Math.PI * u
    const v = (a.s + hit.t * (b.s - a.s)) / side.length
    attr.setXYZW(i, Math.cos(angle), Math.sin(angle), v, point.x >= 0 ? 1 : 2)
  }
  body.setAttribute('hmLimb', attr)
  function sideOf(isLeft: boolean) {
    const side = isLeft ? left : right
    function sample(v: number) {
      const f = Math.max(0, Math.min(1, v)) * samples
      const i = Math.min(samples - 1, Math.floor(f))
      return { a: side.rows[i], b: side.rows[i + 1], t: f - i }
    }
    return {
      length: side.length,
      elbow: side.elbow,
      perimeter(v: number) {
        const { a, b, t } = sample(v)
        return a.circumference * (1 - t) + b.circumference * t
      },
      point(v: number) {
        const { a, b, t } = sample(v)
        return a.center.clone().lerp(b.center, t)
      },
      axis(v: number) {
        const { a, b, t } = sample(v)
        return a.tangent.clone().lerp(b.tangent, t).normalize()
      },
      outward(v: number) {
        const { a, b, t } = sample(v)
        return a.outer.clone().lerp(b.outer, t).normalize()
      },
    }
  }
  return { left: sideOf(true), right: sideOf(false), ms: performance.now() - started }
}

export type Arms = ReturnType<typeof prepareArms>
export type Limb = Arms['left']
export const sleeveSheet = 4.4
