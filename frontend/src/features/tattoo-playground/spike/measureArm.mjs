import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Vector3 } from 'three'
import fs from 'node:fs'
import { prepareArms } from './armGeometry.ts'

const body = (await new GLTFLoader().parseAsync(fs.readFileSync(new URL('./body.glb', import.meta.url)).buffer, '')).scene.getObjectByName('Body').geometry
const arms = prepareArms(body)
const p = body.getAttribute('position')
const nrm = body.getAttribute('normal')
const attr = body.getAttribute('hmLimb')
const idx = body.index
const wrap = d => d - Math.round(d)
const uv = i => ({
  u: (Math.atan2(attr.getY(i), attr.getX(i)) / (2 * Math.PI) + 1) % 1,
  v: attr.getZ(i),
  w: attr.getW(i),
})
const region = (v, u) => {
  if (v < 0.08) return 'wrist'
  if (v < 0.42) return 'forearm'
  if (v < 0.58) return u > 0.62 && u < 0.88 ? 'innerElbow' : 'outerElbow'
  if (v < 0.72) return 'lowerUpper'
  if (v < 0.92) return u > 0.12 && u < 0.38 ? 'biceps' : u > 0.62 && u < 0.88 ? 'triceps' : 'lowerUpper'
  return 'upper'
}
const pct = (values, q) => {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]
}
const onArm = point => Math.abs(point.x) > 1.55 && point.y > 2.15 && point.y < 5.2
const buckets = {}
const rows = []
let supported = 0, mixed = 0, excluded = 0, inverted = 0, collapsed = 0
let armTriangles = 0, armExcluded = 0
const edges = new Map()

for (let t = 0; t < idx.count; t += 3) {
  const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
  const qs = ids.map(uv)
  const A = new Vector3().fromBufferAttribute(p, ids[0])
  const arm = ids.some(i => onArm(new Vector3().fromBufferAttribute(p, i)))
  if (arm) armTriangles++
  const mapped = qs.filter(q => q.w > 0.5).length
  if (mapped < 3 || qs.some(q => q.w !== qs[0].w)) {
    if (arm) mixed++
    else excluded++
    if (arm && mapped === 0) armExcluded++
    continue
  }
  supported++
  const limb = qs[0].w === 1 ? arms.left : arms.right
  const us = [qs[0].u, qs[0].u + wrap(qs[1].u - qs[0].u), qs[0].u + wrap(qs[2].u - qs[0].u)]
  const vs = qs.map(q => q.v)
  const v = (vs[0] + vs[1] + vs[2]) / 3
  let u = us.reduce((s, x) => s + x, 0) / 3
  u = (u % 1 + 1) % 1
  const C = limb.perimeter(v)
  const signed = ((us[1] - us[0]) * C * (vs[2] - vs[0]) * limb.length - (us[2] - us[0]) * C * (vs[1] - vs[0]) * limb.length) / 2
  const B = new Vector3().fromBufferAttribute(p, ids[1])
  const D = new Vector3().fromBufferAttribute(p, ids[2])
  const geom = B.clone().sub(A).cross(D.clone().sub(A))
  const normal = new Vector3().fromBufferAttribute(nrm, ids[0])
    .add(new Vector3().fromBufferAttribute(nrm, ids[1]))
    .add(new Vector3().fromBufferAttribute(nrm, ids[2]))
  const area = geom.length() / 2
  const winding = Math.sign(geom.dot(normal)) || 1
  const stretches = []
  let jumpU = 0, jumpV = 0, reverse = 0
  for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
    const geo = new Vector3().fromBufferAttribute(p, ids[i]).distanceTo(new Vector3().fromBufferAttribute(p, ids[j]))
    const du = wrap(qs[j].u - qs[i].u)
    const dv = qs[j].v - qs[i].v
    const mappedLen = Math.hypot(du * limb.perimeter((qs[i].v + qs[j].v) / 2), dv * limb.length)
    if (geo > 1e-5) stretches.push(mappedLen / geo)
    jumpU = Math.max(jumpU, Math.abs(du))
    jumpV = Math.max(jumpV, Math.abs(dv))
    const along = new Vector3().fromBufferAttribute(p, ids[j]).sub(new Vector3().fromBufferAttribute(p, ids[i])).dot(limb.axis(v))
    if (along > 0.04 && dv < -0.02) reverse++
    const key = [Math.min(ids[i], ids[j]), Math.max(ids[i], ids[j])].join(':')
    const sample = ids[i] < ids[j]
      ? { u: qs[i].u, v: qs[i].v, u2: qs[j].u, v2: qs[j].v }
      : { u: qs[j].u, v: qs[j].v, u2: qs[i].u, v2: qs[i].v }
    const prev = edges.get(key)
    if (prev) {
      prev.gap = Math.max(Math.abs(wrap(prev.u - sample.u)), Math.abs(wrap(prev.u2 - sample.u2)), Math.abs(prev.v - sample.v), Math.abs(prev.v2 - sample.v2))
    } else edges.set(key, { ...sample, gap: 0 })
  }
  const ratio = Math.abs(signed) / Math.max(area, 1e-9)
  const aniso = Math.max(...stretches) / Math.max(Math.min(...stretches), 1e-6)
  const name = region(v, u)
  const row = {
    name, side: qs[0].w, v, u, ratio, aniso,
    minS: Math.min(...stretches), maxS: Math.max(...stretches),
    jumpU, jumpV, reverse, signed, area, winding,
    xyz: A.toArray().map(n => +n.toFixed(3)),
  }
  ;(buckets[name] ??= []).push(row)
  rows.push(row)
  if (Math.abs(signed) < 1e-5 || ratio < 0.05) collapsed++
}

const majority = side => {
  const group = rows.filter(r => r.side === side)
  const pos = group.filter(r => Math.sign(r.signed) === r.winding).length
  return pos >= group.length - pos ? 1 : -1
}
for (const row of rows) {
  const expected = majority(row.side) * row.winding
  if (Math.sign(row.signed) !== expected && Math.abs(row.signed) > 1e-5) inverted++
}
const gaps = [...edges.values()].map(e => e.gap).filter(g => g > 1e-4)

console.log(JSON.stringify({
  ms: +arms.ms.toFixed(1),
  supported,
  mixed,
  excluded,
  armTriangles,
  armExcluded,
  inverted,
  collapsed,
  edgeGaps: gaps.length,
  maxEdgeGap: gaps.length ? +Math.max(...gaps).toFixed(4) : 0,
}, null, 0))

for (const name of ['wrist', 'forearm', 'innerElbow', 'outerElbow', 'lowerUpper', 'biceps', 'triceps', 'upper']) {
  const group = buckets[name] ?? []
  if (!group.length) {
    console.log(name, 'empty')
    continue
  }
  const ratios = group.map(r => r.ratio)
  const aniso = group.map(r => r.aniso)
  const jumps = group.map(r => r.jumpU)
  const inv = group.filter(r => Math.sign(r.signed) !== majority(r.side) * r.winding && Math.abs(r.signed) > 1e-5).length
  console.log([
    name,
    'n=' + group.length,
    'area p50/p90/p95/p99/max',
    [0.5, 0.9, 0.95, 0.99, 1].map(q => pct(ratios, q === 1 ? 0.999999 : q).toFixed(3)).join('/'),
    'aniso',
    [0.5, 0.9, 0.95, 0.99, 1].map(q => pct(aniso, q === 1 ? 0.999999 : q).toFixed(2)).join('/'),
    'jumpU p99/max',
    pct(jumps, 0.99).toFixed(3) + '/' + Math.max(...jumps).toFixed(3),
    'inv', inv,
    'flat', group.filter(r => r.ratio < 0.05).length,
    'rev', group.reduce((s, r) => s + r.reverse, 0),
  ].join(' | '))
}
const worst = [...rows].sort((a, b) => b.aniso - a.aniso).slice(0, 5)
console.log('worst aniso', worst.map(r => ({ name: r.name, side: r.side, v: +r.v.toFixed(3), u: +r.u.toFixed(3), aniso: +r.aniso.toFixed(2), xyz: r.xyz })))
const worstJump = [...rows].sort((a, b) => b.jumpU - a.jumpU).slice(0, 5)
console.log('worst jumpU', worstJump.map(r => ({ name: r.name, side: r.side, v: +r.v.toFixed(3), jumpU: +r.jumpU.toFixed(3), xyz: r.xyz })))
