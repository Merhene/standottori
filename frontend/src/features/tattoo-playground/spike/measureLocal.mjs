import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Vector3 } from 'three'
import fs from 'node:fs'
import {
  artworkRadius, buildChart, measureChart, nearestAnchor, prepareLocalMesh,
} from './localSurface.ts'

const body = (await new GLTFLoader().parseAsync(fs.readFileSync(new URL('./body.glb', import.meta.url)).buffer, '')).scene.getObjectByName('Body').geometry
const prepStart = performance.now()
const mesh = prepareLocalMesh(body)
const prepMs = performance.now() - prepStart

const regions = {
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
}

function run(region, size, method, height = size, angle = 0, adapted = true) {
  const anchor = nearestAnchor(body, regions[region])
  const radius = artworkRadius(size, height)
  const chart = buildChart(mesh, anchor, radius, method, adapted ? { width: size, height, angle } : undefined)
  const metrics = measureChart(body, chart, size, angle, height)
  return {
    region,
    size,
    height,
    method,
    adapted,
    anchor: anchor.point.toArray().map(n => +n.toFixed(3)),
    radius: metrics.radius,
    ms: metrics.ms,
    triangles: metrics.triangles,
    inverted: metrics.inverted,
    overlapping: metrics.overlapping,
    footprintOverlaps: metrics.footprintOverlaps,
    coverage: metrics.coverage,
    unusedArea: metrics.unusedArea,
    patchInv: metrics.patch.inverted,
    footInv: metrics.footprint.inverted,
    footAniso: metrics.footprint.aniso,
  }
}

const uncertainties = [
  run('upperArm', 0.4, 'unfold'),
  run('chestJoin', 1.05, 'unfold'),
  run('deltoid', 1.18, 'unfold'),
  run('deltoid', 1.5, 'unfold'),
]

const ratios = [
  { name: '1:1', w: 0.62, h: 0.62 },
  { name: '2:1', w: 0.84, h: 0.42 },
  { name: '4:1', w: 1.12, h: 0.28 },
  { name: '1:2', w: 0.48, h: 0.96 },
  { name: '1:4', w: 0.36, h: 1.44 },
  { name: 'botanical', w: 1.05, h: 1.05 / 3.4 },
].map(item => ({
  name: item.name,
  circular: run('deltoid', item.w, 'unfold', item.h, 0, false),
  adapted: run('deltoid', item.w, 'unfold', item.h, 0, true),
  clavicle: run('clavicle', item.w, 'unfold', item.h),
  chest: run('upperChest', item.w, 'unfold', item.h),
}))

const evalSizes = {
  leftShoulder: 0.5, rightShoulder: 0.5, clavicle: 0.46, upperChest: 0.52, upperBack: 0.5,
  biceps: 0.4, forearm: 0.34, elbow: 0.36, abdomen: 0.52, leftFlank: 0.46, rightFlank: 0.46,
  thigh: 0.5, knee: 0.38, calf: 0.4, ankle: 0.3, neck: 0.34,
}

const posed = nearestAnchor(body, regions.deltoid)
const base = buildChart(mesh, posed, artworkRadius(0.46), 'unfold', { width: 0.46, height: 0.46, angle: 0 })
const rotateStart = performance.now()
const rotated = measureChart(body, base, 0.46, 25, 0.46)
const rotationMs = performance.now() - rotateStart
const resizeStart = performance.now()
buildChart(mesh, posed, artworkRadius(0.9), 'unfold', { width: 0.9, height: 0.9, angle: 0 })
const resizeMs = performance.now() - resizeStart
const validateStart = performance.now()
measureChart(body, base, 0.46, 0, 0.46)
const validateMs = performance.now() - validateStart

console.log(JSON.stringify({
  prepMs: +prepMs.toFixed(2),
  meshPrepMs: +mesh.prepMs.toFixed(2),
  welded: mesh.welded,
  rotationMeasureMs: +rotationMs.toFixed(2),
  rotationCoverage: rotated.coverage,
  resizeMs: +resizeMs.toFixed(2),
  validateMs: +validateMs.toFixed(2),
  uncertainties,
  ratios,
  regions: Object.keys(evalSizes).map(region => run(region, evalSizes[region], 'unfold')),
  previousRegions: ['deltoid', 'pectoral', 'clavicle', 'shoulder', 'posterior', 'armJoin', 'chestJoin', 'upperArm', 'forearm', 'upperBack']
    .map(region => run(region, region === 'forearm' ? 0.34 : 0.5, 'unfold')),
}, null, 2))
