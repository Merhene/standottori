import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Vector3 } from 'three'
import fs from 'node:fs'
import { prepareTorso } from './torsoGeometry.ts'
import { prepareArms } from './armGeometry.ts'
import { prepareShoulder } from './shoulderGeometry.ts'

const body = (await new GLTFLoader().parseAsync(fs.readFileSync(new URL('./body.glb', import.meta.url)).buffer, '')).scene.getObjectByName('Body').geometry
prepareTorso(body)
prepareArms(body)
const beforeVerts = body.getAttribute('position').count
const beforeAttrs = Object.keys(body.attributes).length
const shoulder = prepareShoulder(body)
const p = body.getAttribute('position')
const nrm = body.getAttribute('normal')
const attr = body.getAttribute('hmBridge')
const limb = body.getAttribute('hmLimb')
const trunk = body.getAttribute('hmTrunk')
const idx = body.index
const wrap = d => d - Math.round(d)
const pct = (values, q) => {
  const s = [...values].sort((a, b) => a - b)
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))] : 0
}
const stats = values => {
  if (!values.length) return [0, 0, 0, 0]
  const s = [...values].sort((a, b) => a - b)
  return [0.5, 0.95, 0.99].map(q => +pct(s, q).toFixed(3)).concat(+s[s.length - 1].toFixed(3))
}

const lookup = new Map(shoulder.chart.map(c => [c.i, c]))
const posChart = new Map()
for (const c of shoulder.chart) {
  const key = `${p.getX(c.i)},${p.getY(c.i)},${p.getZ(c.i)}`
  const rec = posChart.get(key) ?? []
  rec.push(c)
  posChart.set(key, rec)
}
function chartOf(i) {
  if (lookup.has(i)) return { ...lookup.get(i), w: 1 }
  if (attr.getW(i) < 0.5) return { u: 0, v: 0, w: 0 }
  const key = `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`
  const rec = posChart.get(key) ?? []
  const u = (Math.atan2(attr.getY(i), attr.getX(i)) / (2 * Math.PI) + 1) % 1
  const match = rec.find(c => Math.abs(wrap(c.u - u)) < 0.03 || (u < 0.02 && c.u > 0.98)) ?? rec[0]
  return match ? { u: match.u, v: match.v, w: 1 } : { u, v: attr.getZ(i), w: 1 }
}

const rows = []
let inverted = 0, collapsed = 0, supported = 0, supportedArea = 0
const edges = new Map()
for (let t = 0; t < idx.count; t += 3) {
  const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
  const qs = ids.map(chartOf)
  if (qs.some(q => q.w < 0.5)) continue
  supported++
  const A = new Vector3().fromBufferAttribute(p, ids[0])
  const B = new Vector3().fromBufferAttribute(p, ids[1])
  const C = new Vector3().fromBufferAttribute(p, ids[2])
  const e1 = B.clone().sub(A), e2 = C.clone().sub(A)
  const geom = e1.clone().cross(e2)
  const area = geom.length() / 2
  supportedArea += area
  const signed = ((qs[1].u - qs[0].u) * (qs[2].v - qs[0].v) - (qs[2].u - qs[0].u) * (qs[1].v - qs[0].v)) / 2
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
  const stretches = []
  for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
    const geo = new Vector3().fromBufferAttribute(p, ids[i]).distanceTo(new Vector3().fromBufferAttribute(p, ids[j]))
    if (geo > 1e-5) stretches.push(Math.hypot(qs[j].u - qs[i].u, qs[j].v - qs[i].v) / geo)
    const key = [Math.min(ids[i], ids[j]), Math.max(ids[i], ids[j])].join(':')
    const sample = ids[i] < ids[j]
      ? { u: qs[i].u, v: qs[i].v, u2: qs[j].u, v2: qs[j].v }
      : { u: qs[j].u, v: qs[j].v, u2: qs[i].u, v2: qs[i].v }
    const prev = edges.get(key)
    if (prev) prev.gap = Math.max(Math.abs(prev.u - sample.u), Math.abs(prev.u2 - sample.u2), Math.abs(prev.v - sample.v), Math.abs(prev.v2 - sample.v2))
    else edges.set(key, { ...sample, gap: 0 })
  }
  const n = new Vector3().fromBufferAttribute(nrm, ids[0]).add(new Vector3().fromBufferAttribute(nrm, ids[1])).add(new Vector3().fromBufferAttribute(nrm, ids[2]))
  const winding = Math.sign(geom.dot(n)) || 1
  const areaRatio = Math.abs(signed) / Math.max(area, 1e-9)
  rows.push({
    signed, winding, areaRatio, aniso: s1 / Math.max(s2, 1e-6),
    s1, s2, areaStretch: s1 * s2, xyz: A.toArray().map(v => +v.toFixed(3)),
    minS: Math.min(...stretches), maxS: Math.max(...stretches),
  })
  if (Math.abs(signed) < 1e-6) collapsed++
}
const majority = rows.filter(r => Math.sign(r.signed) === r.winding).length >= rows.length / 2 ? 1 : -1
inverted = rows.filter(r => Math.sign(r.signed) !== majority * r.winding && Math.abs(r.signed) > 1e-6).length
const gaps = [...edges.values()].map(e => e.gap).filter(g => g > 1e-3)
const medianArea = pct(rows.map(r => r.areaRatio), 0.5)
const areaDist = rows.map(r => r.areaRatio / Math.max(medianArea, 1e-9))

const armErr = shoulder.armLoop.map(i => {
  const q = lookup.get(i)
  return Math.abs(wrap((q?.u ?? 0) - ((Math.atan2(limb.getY(i), limb.getX(i)) / (2 * Math.PI) + 1) % 1)))
})
const torsoSamples = []
for (const i of shoulder.torsoLoop) {
  if (trunk.getW(i) < 0.5) continue
  const q = lookup.get(i)
  if (!q) continue
  torsoSamples.push({
    chart: q.u,
    trunk: (Math.atan2(trunk.getY(i), trunk.getX(i)) / (2 * Math.PI) + 1) % 1,
  })
}
const torsoDelta = torsoSamples.map(s => s.chart - s.trunk)
const torsoShift = torsoDelta.length ? pct(torsoDelta.map(d => wrap(d)), 0.5) : 0
const torsoErr = torsoSamples.map(s => Math.abs(wrap(s.chart - s.trunk - torsoShift)))

const midErr = []
for (let k = 0; k < shoulder.armLoop.length; k++) {
  const a = shoulder.armLoop[k], b = shoulder.armLoop[(k + 1) % shoulder.armLoop.length]
  const qa = lookup.get(a), qb = lookup.get(b)
  if (!qa || !qb) continue
  const arm = (((Math.atan2(limb.getY(a), limb.getX(a)) / (2 * Math.PI) + 1) % 1)
    + wrap(((Math.atan2(limb.getY(b), limb.getX(b)) / (2 * Math.PI) + 1) % 1) - ((Math.atan2(limb.getY(a), limb.getX(a)) / (2 * Math.PI) + 1) % 1)) / 2 + 1) % 1
  const chart = (qa.u + wrap(qb.u - qa.u) / 2 + 1) % 1
  midErr.push(Math.abs(wrap(chart - arm)))
}

let bytes = 0
for (const name of Object.keys(body.attributes)) bytes += body.getAttribute(name).array.byteLength
bytes += idx.array.byteLength

console.log(JSON.stringify({
  ms: +shoulder.ms.toFixed(1),
  vertices: shoulder.vertices,
  triangles: shoulder.triangles,
  area: +shoulder.area.toFixed(3),
  supported,
  supportedArea: +supportedArea.toFixed(3),
  loops: shoulder.loops,
  cut: shoulder.cut,
  extras: shoulder.extras,
  inverted,
  collapsed,
  windingMatch: rows.filter(r => Math.sign(r.signed) === r.winding).length,
  edgeGaps: gaps.length,
  maxEdgeGap: gaps.length ? +Math.max(...gaps).toFixed(4) : 0,
  areaDist: stats(areaDist),
  aniso: stats(rows.map(r => r.aniso)),
  stretchMax: stats(rows.map(r => r.s1)),
  stretchMin: stats(rows.map(r => r.s2)),
  armBoundary: { n: armErr.length, p50: +pct(armErr, 0.5).toFixed(4), p95: +pct(armErr, 0.95).toFixed(4), max: +Math.max(...armErr).toFixed(4) },
  armMidEdge: { n: midErr.length, p50: +pct(midErr, 0.5).toFixed(4), p95: +pct(midErr, 0.95).toFixed(4), max: +Math.max(...midErr).toFixed(4) },
  torsoTrunk: { n: torsoErr.length, of: shoulder.torsoLoop.length, p50: +pct(torsoErr, 0.5).toFixed(4), p95: +pct(torsoErr, 0.95).toFixed(4), max: torsoErr.length ? +Math.max(...torsoErr).toFixed(4) : null },
  landmarks: shoulder.landmarks.map(l => ({ name: l.name, u: +l.u.toFixed(3), v: +l.v.toFixed(3), xyz: l.point.toArray().map(n => +n.toFixed(3)) })),
  worst: [...rows].sort((a, b) => b.aniso - a.aniso).slice(0, 4).map(r => ({ aniso: +r.aniso.toFixed(2), xyz: r.xyz })),
  memory: {
    vertsBefore: beforeVerts,
    vertsAfter: p.count,
    attrsBefore: beforeAttrs,
    attrsAfter: Object.keys(body.attributes).length,
    bytes,
  },
}, null, 2))
