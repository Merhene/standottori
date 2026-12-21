import { Float32BufferAttribute, Vector3, type BufferAttribute, type BufferGeometry } from 'three'

// Left shoulder only. +X anatomical left, +Y up, +Z anterior.
// The connected surface between the Full Arm proximal ring and the torso/neck
// merge is an annulus, not a cylinder. A chart cut opens it into a disk.
const armV = 0.84
const neckY = 5.65
const medialX = 0.48

export const shoulderViews = [
  'Front', 'Front three-quarter', 'Side', 'Rear three-quarter', 'Back', 'Shoulder close-up',
]

export interface Landmark {
  name: string
  u: number
  v: number
  point: Vector3
}

export interface ChartVertex {
  i: number
  u: number
  v: number
}

function weld(body: BufferGeometry, extrasStart = body.getAttribute('position').count) {
  const p = body.getAttribute('position')
  const map = new Map<string, number>()
  return Array.from({ length: p.count }, (_, i) => {
    if (i >= extrasStart) return i
    const key = `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`
    if (!map.has(key)) map.set(key, i)
    return map.get(key)!
  })
}

function adjacency(body: BufferGeometry, ids: number[]) {
  const idx = body.index!
  const adj = new Map<number, Set<number>>()
  const link = (a: number, b: number) => {
    if (!adj.has(a)) adj.set(a, new Set())
    adj.get(a)!.add(b)
  }
  for (let i = 0; i < idx.count; i += 3) {
    const tri = [ids[idx.getX(i)], ids[idx.getX(i + 1)], ids[idx.getX(i + 2)]]
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      link(tri[a], tri[b])
      link(tri[b], tri[a])
    }
  }
  return adj
}

function allowed(body: BufferGeometry, i: number) {
  const p = body.getAttribute('position')
  const limb = body.getAttribute('hmLimb')
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
  if (x < medialX || y > neckY) return false
  if (limb.getW(i) > 0.5) return limb.getW(i) === 1 && limb.getZ(i) >= armV
  if (y < 4.12) return false
  if (x < 0.72 && y > 5.22) return false
  if (x < 0.62 && Math.abs(z) > 1.22) return false
  return true
}

function loopsOf(edges: [number, number][]) {
  const adj = new Map<number, number[]>()
  for (const [a, b] of edges) {
    if (!adj.has(a)) adj.set(a, [])
    if (!adj.has(b)) adj.set(b, [])
    adj.get(a)!.push(b)
    adj.get(b)!.push(a)
  }
  const used = new Set<string>()
  const loops: number[][] = []
  for (const start of adj.keys()) {
    for (const next of adj.get(start)!) {
      const first = `${Math.min(start, next)}:${Math.max(start, next)}`
      if (used.has(first)) continue
      const loop = [start]
      let prev = start, cur = next
      used.add(first)
      while (cur !== start) {
        loop.push(cur)
        const cand = (adj.get(cur) ?? []).find(j => {
          const key = `${Math.min(cur, j)}:${Math.max(cur, j)}`
          return j !== prev && !used.has(key)
        })
        if (cand == null) break
        used.add(`${Math.min(cur, cand)}:${Math.max(cur, cand)}`)
        prev = cur
        cur = cand
      }
      if (cur === start && loop.length >= 8) loops.push(loop)
    }
  }
  return loops
}

function rotateTo(loop: number[], start: number) {
  const i = loop.indexOf(start)
  return i < 0 ? loop : loop.slice(i).concat(loop.slice(0, i))
}

function shortestPath(adj: Map<number, Set<number>>, patch: Set<number>, start: number, goal: number, blocked: Set<number>) {
  const prev = new Map<number, number>([[start, start]])
  const queue = [start]
  while (queue.length) {
    const i = queue.shift()!
    if (i === goal) break
    for (const j of adj.get(i) ?? []) {
      if (!patch.has(j) || prev.has(j)) continue
      if (blocked.has(j) && j !== goal) continue
      prev.set(j, i)
      queue.push(j)
    }
  }
  if (!prev.has(goal)) throw new Error('Shoulder cut path missing')
  const path = [goal]
  while (path[0] !== start) path.unshift(prev.get(path[0])!)
  return path
}

function growAttribute(body: BufferGeometry, name: string, extras: number[]) {
  const attr = body.getAttribute(name) as BufferAttribute
  const item = attr.itemSize
  const next = new Float32Array((attr.count + extras.length) * item)
  next.set(attr.array as Float32Array)
  extras.forEach((src, k) => {
    for (let c = 0; c < item; c++) next[(attr.count + k) * item + c] = Number(attr.array[src * item + c])
  })
  body.setAttribute(name, new Float32BufferAttribute(next, item))
}

function harmonic(nodes: number[], adj: Map<number, Set<number>>, pinned: Map<number, { u: number, v: number }>) {
  const uv = new Map(nodes.map(i => [i, { ...(pinned.get(i) ?? { u: 0.5, v: 0.5 }) }]))
  for (let iter = 0; iter < 1200; iter++) {
    for (const i of nodes) {
      if (pinned.has(i)) continue
      let u = 0, v = 0, n = 0
      for (const j of adj.get(i) ?? []) {
        const q = uv.get(j)
        if (!q) continue
        u += q.u
        v += q.v
        n++
      }
      if (n) uv.set(i, { u: u / n, v: v / n })
    }
  }
  return uv
}

function armU(limb: { getX: (i: number) => number, getY: (i: number) => number }, i: number) {
  return (Math.atan2(limb.getY(i), limb.getX(i)) / (2 * Math.PI) + 1) % 1
}

export function prepareShoulder(body: BufferGeometry): Shoulder {
  const started = performance.now()
  if (body.userData.shoulder) return body.userData.shoulder as Shoulder
  if (!body.getAttribute('hmLimb')) throw new Error('Full Arm coordinates required')
  const ids = weld(body)
  const adj = adjacency(body, ids)
  const p = body.getAttribute('position')
  const nrm = body.getAttribute('normal')
  const limb = body.getAttribute('hmLimb')
  let seed = -1, bestY = -Infinity
  for (let i = 0; i < p.count; i++) {
    if (ids[i] !== i || !allowed(body, i)) continue
    if (p.getX(i) > 1.9 && p.getY(i) > 5.2 && p.getY(i) < 5.6 && p.getY(i) > bestY) {
      bestY = p.getY(i)
      seed = i
    }
  }
  if (seed < 0) throw new Error('Left shoulder seed missing')
  const patch = new Set<number>()
  const stack = [seed]
  patch.add(seed)
  while (stack.length) {
    const i = stack.pop()!
    for (const j of adj.get(i) ?? []) {
      if (patch.has(j) || !allowed(body, j)) continue
      patch.add(j)
      stack.push(j)
    }
  }
  const edgeCount = new Map<string, number>()
  const idx = body.index!
  let triangles = 0, area = 0
  for (let t = 0; t < idx.count; t += 3) {
    const tri = [ids[idx.getX(t)], ids[idx.getX(t + 1)], ids[idx.getX(t + 2)]]
    if (!tri.every(i => patch.has(i))) continue
    triangles++
    const A = new Vector3().fromBufferAttribute(p, tri[0])
    const B = new Vector3().fromBufferAttribute(p, tri[1])
    const C = new Vector3().fromBufferAttribute(p, tri[2])
    area += B.sub(A).cross(C.sub(A)).length() / 2
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const key = `${Math.min(tri[a], tri[b])}:${Math.max(tri[a], tri[b])}`
      edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1)
    }
  }
  const loops = loopsOf([...edgeCount.entries()].filter(([, n]) => n === 1).map(([key]) => key.split(':').map(Number) as [number, number]))
  if (loops.length !== 2) throw new Error(`Expected two shoulder loops, got ${loops.length}`)
  const armLoop = loops.find(loop => loop.filter(i => limb.getW(i) > 0.5).length > loop.length * 0.6)
  const torsoLoop = loops.find(loop => loop !== armLoop)
  if (!armLoop || !torsoLoop) throw new Error('Shoulder loops unclassified')

  const orderedArm = [...armLoop].sort((a, b) => armU(limb, a) - armU(limb, b))
  const seamArm = orderedArm[0]
  const loopBlocked = new Set([...armLoop, ...torsoLoop])
  const seamPoint = new Vector3().fromBufferAttribute(p, seamArm)
  const torsoCandidates = [...torsoLoop].sort((a, b) =>
    seamPoint.distanceTo(new Vector3().fromBufferAttribute(p, a)) - seamPoint.distanceTo(new Vector3().fromBufferAttribute(p, b)))
  let cut: number[] | undefined
  for (const goal of torsoCandidates) {
    try {
      cut = shortestPath(adj, patch, seamArm, goal, loopBlocked)
      break
    } catch { /* try the next torso vertex */ }
  }
  if (!cut) throw new Error('Shoulder cut path missing')
  const seamTorso = cut[cut.length - 1]
  const extrasStart = p.count
  const sources = cut.map(welded => welded)
  for (const name of Object.keys(body.attributes)) growAttribute(body, name, sources)
  const copyOf = new Map(cut.map((welded, k) => [welded, extrasStart + k]))
  const nextIndex = Array.from({ length: idx.count }, (_, i) => idx.getX(i))

  const armOrder = rotateTo(armLoop, seamArm)
  const nextArm = armOrder[1]
  const rising = armU(limb, nextArm) >= armU(limb, seamArm) || armU(limb, nextArm) < 0.2
  if (!rising) {
    armOrder.reverse()
    armOrder.unshift(armOrder.pop()!)
  }

  const cutDir = cut.map((_, k) => {
    const a = new Vector3().fromBufferAttribute(p, cut[Math.max(0, k - 1)])
    const b = new Vector3().fromBufferAttribute(p, cut[Math.min(cut.length - 1, k + 1)])
    return b.sub(a)
  })
  const copySide = (weldedTri: number[], gpuTri: number[]) => {
    const cutCorners = weldedTri.map((w, k) => cut.includes(w) ? k : -1).filter(k => k >= 0)
    if (!cutCorners.length) return false
    const third = weldedTri.find(w => !cut.includes(w))
    const anchor = cut[Math.min(...cutCorners.map(k => cut.indexOf(weldedTri[k])))]
    const k = cut.indexOf(anchor)
    const tangent = cutDir[k]
    const normal = new Vector3().fromBufferAttribute(nrm, gpuTri[0])
      .add(new Vector3().fromBufferAttribute(nrm, gpuTri[1]))
      .add(new Vector3().fromBufferAttribute(nrm, gpuTri[2]))
    const probe = third ?? weldedTri.find(w => w !== anchor)!
    const side = new Vector3().fromBufferAttribute(p, probe).sub(new Vector3().fromBufferAttribute(p, anchor))
    return normal.cross(tangent).dot(side) < 0
  }

  // Keep the increasing Full-Arm-u neighbour of the seam on the original side.
  const seamNeighborTri = (() => {
    for (let t = 0; t < nextIndex.length; t += 3) {
      const gpu = [nextIndex[t], nextIndex[t + 1], nextIndex[t + 2]]
      const welded = gpu.map(i => ids[i])
      if (!welded.every(i => patch.has(i))) continue
      if (welded.includes(seamArm) && welded.includes(armOrder[1])) return { gpu }
    }
    return undefined
  })()
  let flip = false
  if (seamNeighborTri && copySide(seamNeighborTri.gpu.map(i => ids[i]), seamNeighborTri.gpu)) flip = true

  for (let t = 0; t < nextIndex.length; t += 3) {
    const gpu = [nextIndex[t], nextIndex[t + 1], nextIndex[t + 2]]
    const welded = gpu.map(i => ids[i])
    if (!welded.every(i => patch.has(i))) continue
    const useCopy = copySide(welded, gpu) !== flip
    if (!useCopy) continue
    for (let k = 0; k < 3; k++) {
      const copy = copyOf.get(welded[k])
      if (copy != null) nextIndex[t + k] = copy
    }
  }
  body.setIndex(nextIndex)

  const liveIds = weld(body, extrasStart)
  const liveAdj = new Map<number, Set<number>>()
  const link = (a: number, b: number) => {
    if (!liveAdj.has(a)) liveAdj.set(a, new Set())
    liveAdj.get(a)!.add(b)
  }
  const liveIndex = body.index!
  const livePatch = new Set<number>()
  const faces: number[][] = []
  for (let t = 0; t < liveIndex.count; t += 3) {
    const gpu = [liveIndex.getX(t), liveIndex.getX(t + 1), liveIndex.getX(t + 2)]
    const welded = gpu.map(i => liveIds[i])
    const original = welded.map(i => i >= extrasStart ? cut[i - extrasStart] : i)
    if (!original.every(i => patch.has(i))) continue
    faces.push(gpu)
    welded.forEach(i => livePatch.add(i))
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      link(welded[a], welded[b])
      link(welded[b], welded[a])
    }
  }

  const livePos = body.getAttribute('position')
  const center = new Vector3()
  for (const i of armLoop) center.add(new Vector3().fromBufferAttribute(livePos, i))
  center.multiplyScalar(1 / armLoop.length)
  const axis = new Vector3()
  for (const i of torsoLoop) axis.add(new Vector3().fromBufferAttribute(livePos, i))
  axis.multiplyScalar(1 / torsoLoop.length).sub(center).normalize()
  const radial = new Vector3().fromBufferAttribute(livePos, seamArm).sub(center).projectOnPlane(axis).normalize()
  const binormal = axis.clone().cross(radial)
  const angleOf = (i: number) => {
    const q = new Vector3().fromBufferAttribute(livePos, i).sub(center)
    return Math.atan2(q.dot(binormal), q.dot(radial))
  }
  const torsoOrder = rotateTo(torsoLoop, seamTorso)
  const torsoStep = angleOf(torsoOrder[1]) - angleOf(seamTorso)
  const armStep = angleOf(armOrder[1]) - angleOf(seamArm)
  if (Math.sign(torsoStep || 1) !== Math.sign(armStep || 1)) {
    torsoOrder.reverse()
    torsoOrder.unshift(torsoOrder.pop()!)
  }
  const torsoTheta = new Map<number, number>()
  let arc = 0
  const dist = [0]
  for (let i = 0; i < torsoOrder.length; i++) {
    arc += new Vector3().fromBufferAttribute(livePos, torsoOrder[i])
      .distanceTo(new Vector3().fromBufferAttribute(livePos, torsoOrder[(i + 1) % torsoOrder.length]))
    dist.push(arc)
  }
  torsoOrder.forEach((i, k) => torsoTheta.set(i, dist[k] / arc))

  const pinned = new Map<number, { u: number, v: number }>()
  const pin = (i: number, u: number, v: number) => pinned.set(i, { u, v })
  for (const i of armLoop) pin(i, armU(limb, i), 0)
  pin(seamArm, 0, 0)
  for (const i of torsoLoop) {
    const theta = torsoTheta.get(i) ?? 0
    // Straight v=1 would collapse torso-loop ear triangles. A shallow outward
    // arc keeps the rectangle convex and those ears measurable.
    pin(i, theta, 1 + 0.11 * Math.sin(Math.PI * theta))
  }
  pin(seamTorso, 0, 1)
  cut.forEach((welded, k) => {
    const rho = cut.length === 1 ? 0 : k / (cut.length - 1)
    pin(welded, 0, rho)
    pin(copyOf.get(welded)!, 1, rho)
  })

  const solved = harmonic([...livePatch], liveAdj, pinned)
  return finish(body, started, patch, triangles, area, armLoop, torsoLoop, cut, livePatch, solved, extrasStart, faces, liveIds)
}

function finish(
  body: BufferGeometry,
  started: number,
  patch: Set<number>,
  triangles: number,
  area: number,
  armLoop: number[],
  torsoLoop: number[],
  cut: number[],
  livePatch: Set<number>,
  solved: Map<number, { u: number, v: number }>,
  extrasStart: number,
  faces: number[][],
  liveIds: number[],
) {
  const live = body.getAttribute('position')
  const limb = body.getAttribute('hmLimb')
  const attr = new Float32BufferAttribute(new Float32Array(live.count * 4), 4)
  const uvOf = (gpu: number) => {
    const welded = liveIds[gpu]
    return solved.get(welded)
  }
  for (let i = 0; i < live.count; i++) {
    const q = uvOf(i)
    if (!q) {
      attr.setXYZW(i, 0, 0, 0, 0)
      continue
    }
    const u = Math.max(0, Math.min(1, q.u))
    const angle = 2 * Math.PI * u
    attr.setXYZW(i, Math.cos(angle), Math.sin(angle), q.v, 1)
  }
  body.setAttribute('hmBridge', attr)
  const pick = (name: string, score: (i: number) => number) => {
    let best = [...patch][0], bestS = -Infinity
    for (const i of patch) {
      const s = score(i)
      if (s > bestS) {
        bestS = s
        best = i
      }
    }
    const q = solved.get(best) ?? { u: 0.5, v: 0.5 }
    return { name, u: Math.max(0, Math.min(1, q.u)), v: q.v, point: new Vector3(live.getX(best), live.getY(best), live.getZ(best)) }
  }
  const landmarks: Landmark[] = [
    pick('Upper chest', i => live.getZ(i) * 2.2 - Math.abs(live.getX(i) - 1.12) - Math.abs(live.getY(i) - 4.92)),
    pick('Clavicle', i => live.getY(i) + live.getZ(i) - Math.abs(live.getX(i) - 1.45)),
    pick('Shoulder cap', i => live.getX(i) > 1.9 && live.getY(i) > 5.35 && live.getY(i) < 5.55 ? live.getY(i) + live.getX(i) : -1),
    pick('Upper arm', i => (limb.getW(i) > 0.5 ? 2 : 0) + live.getX(i) - live.getY(i)),
    pick('Upper back', i => -live.getZ(i) * 2 - Math.abs(live.getX(i) - 1.2)),
  ]
  const chart: ChartVertex[] = [...livePatch].map(i => {
    const q = solved.get(i)!
    return { i, u: Math.max(0, Math.min(1, q.u)), v: q.v }
  })
  const lookup = new Map(chart.map(c => [c.i, c]))
  const mesh = faces.map(gpu => gpu.map(i => {
    const welded = liveIds[i]
    const q = lookup.get(welded) ?? { u: 0, v: 0 }
    return { u: q.u, v: q.v }
  }))
  const result = {
    ms: performance.now() - started,
    vertices: patch.size,
    triangles,
    area,
    loops: { arm: armLoop.length, torso: torsoLoop.length },
    cut: cut.length,
    landmarks,
    chart,
    mesh,
    extras: live.count - extrasStart,
    armLoop,
    torsoLoop,
  }
  body.userData.shoulder = result
  return result
}

export interface Shoulder {
  ms: number
  vertices: number
  triangles: number
  area: number
  loops: { arm: number, torso: number }
  cut: number
  landmarks: Landmark[]
  chart: ChartVertex[]
  mesh: { u: number, v: number }[][]
  extras: number
  armLoop: number[]
  torsoLoop: number[]
}
