import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Vector3 } from 'three'
import fs from 'node:fs'
import { prepareArms } from './armGeometry.ts'
import { prepareTorso } from './torsoGeometry.ts'

const body = (await new GLTFLoader().parseAsync(fs.readFileSync(new URL('./body.glb', import.meta.url)).buffer, '')).scene.getObjectByName('Body').geometry
prepareTorso(body)
const arms = prepareArms(body)
const p = body.getAttribute('position')
const limb = body.getAttribute('hmLimb')
const trunk = body.getAttribute('hmTrunk')
const idx = body.index
const areaOf = (a, b, c) => {
  const A = new Vector3().fromBufferAttribute(p, a)
  const B = new Vector3().fromBufferAttribute(p, b)
  const C = new Vector3().fromBufferAttribute(p, c)
  return B.sub(A).cross(C.sub(A)).length() / 2
}
const onArmBox = i => {
  const x = p.getX(i), y = p.getY(i)
  return Math.abs(x) > 1.55 && y > 2.15 && y < 5.2
}
const mapped = i => limb.getW(i) > 0.5
const bodyTris = idx.count / 3
const counts = {
  full: 0, mixed: 0, none: 0,
  armFull: 0, armMixed: 0, armNone: 0,
  otherFull: 0, otherMixed: 0, otherNone: 0,
}
const areas = {
  full: 0, mixed: 0, none: 0,
  armFull: 0, armMixed: 0, armNone: 0,
  leftFull: 0, rightFull: 0,
}
const mixedSides = { 1: 0, 2: 0 }
for (let t = 0; t < idx.count; t += 3) {
  const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
  const n = ids.filter(mapped).length
  const area = areaOf(...ids)
  const arm = ids.some(onArmBox)
  const kind = n === 3 && ids.every(i => limb.getW(i) === limb.getW(ids[0])) ? 'full' : n === 0 ? 'none' : 'mixed'
  counts[kind]++
  areas[kind] += area
  if (arm) {
    counts['arm' + kind[0].toUpperCase() + kind.slice(1)]++
    areas['arm' + kind[0].toUpperCase() + kind.slice(1)] += area
  } else {
    counts['other' + kind[0].toUpperCase() + kind.slice(1)]++
  }
  if (kind === 'full') {
    if (limb.getW(ids[0]) === 1) areas.leftFull += area
    else areas.rightFull += area
  }
  if (kind === 'mixed' && arm) mixedSides[limb.getW(ids.find(mapped))] = (mixedSides[limb.getW(ids.find(mapped))] || 0) + 1
}

// Interior holes: a fully unmapped triangle whose three vertices all have
// mapped neighbors, or a mapped component with unexpected interior gaps.
const neighbors = Array.from({ length: p.count }, () => [])
for (let t = 0; t < idx.count; t += 3) {
  const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
  for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
    neighbors[ids[i]].push(ids[j])
    neighbors[ids[j]].push(ids[i])
  }
}
let interiorNone = 0, interiorNoneArea = 0
const holeSamples = []
for (let t = 0; t < idx.count; t += 3) {
  const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
  if (ids.some(mapped) || !ids.some(onArmBox)) continue
  const surrounded = ids.every(i => neighbors[i].some(mapped))
  if (!surrounded) continue
  interiorNone++
  interiorNoneArea += areaOf(...ids)
  if (holeSamples.length < 8) holeSamples.push(ids.map(i => [p.getX(i), p.getY(i), p.getZ(i)].map(n => +n.toFixed(3))))
}

// Left shoulder candidate: unmapped verts near last arm ring / deltoid.
const last = { y: 4.699, x: 2.058 }
let shoulder = { verts: 0, mapped: 0, unmapped: 0, trunk: 0 }
const shoulderSamples = []
for (let i = 0; i < p.count; i++) {
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
  if (x < 0.85 || y < 4.15 || y > 5.55) continue
  shoulder.verts++
  if (mapped(i)) shoulder.mapped++
  else shoulder.unmapped++
  if (trunk.getW(i) > 0.5) shoulder.trunk++
  if (shoulderSamples.length < 1 && !mapped(i) && x > 1.6 && y > 4.7) {
    shoulderSamples.push({ x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), trunk: trunk.getW(i), limb: limb.getW(i) })
  }
}

const leftMappedY = []
for (let i = 0; i < p.count; i++) if (limb.getW(i) === 1) leftMappedY.push(p.getY(i))
leftMappedY.sort((a, b) => a - b)
const pct = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(q * (arr.length - 1)))]

console.log(JSON.stringify({
  bodyTris,
  counts,
  areas: Object.fromEntries(Object.entries(areas).map(([k, v]) => [k, +v.toFixed(4)])),
  mixedSides,
  interiorNone,
  interiorNoneArea: +interiorNoneArea.toFixed(4),
  holeSamples,
  shoulder,
  leftMappedY: { n: leftMappedY.length, min: +pct(leftMappedY, 0).toFixed(3), p50: +pct(leftMappedY, .5).toFixed(3), max: +pct(leftMappedY, 1).toFixed(3) },
  lastHint: last,
  calMs: +arms.ms.toFixed(1),
}, null, 2))
