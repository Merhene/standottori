import type { BufferGeometry, CanvasTexture } from 'three'
import { artHeight, type Artwork } from './atlas'
import {
  measureChart,
  triangleHitsFootprint,
  type ArtworkFootprint,
  type LocalChart,
} from './localSurface'

export type Validity = 'VALID' | 'WARNING' | 'INVALID'

export interface InkMask {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface Population {
  triangles: number
  inverted: number
  collapsed: number
  overlapping: number
}

export interface PlacementReport {
  status: Validity
  reasons: string[]
  chart: Population
  footprint: Population
  ink: Population
  coverage: number
  inkCoverage: number
  unusedArea: number
  anisoP95: number
  discrepancy: string[]
  ms: number
}

function population(triangles: number, inverted: number, collapsed: number, overlapping: number): Population {
  return { triangles, inverted, collapsed, overlapping }
}

export function maskFromTexture(texture: CanvasTexture): InkMask | undefined {
  const image = texture.image as HTMLCanvasElement | undefined
  if (!image?.getContext) return
  const ctx = image.getContext('2d')
  if (!ctx) return
  const { width, height } = image
  return { width, height, data: ctx.getImageData(0, 0, width, height).data }
}

function sampleVisible(mask: InkMask, u: number, v: number) {
  const x = Math.min(mask.width - 1, Math.max(0, Math.floor(u * mask.width)))
  const y = Math.min(mask.height - 1, Math.max(0, Math.floor(v * mask.height)))
  const i = (y * mask.width + x) * 4
  const a = mask.data[i + 3]
  if (a < 12) return false
  return !(mask.data[i] > 248 && mask.data[i + 1] > 248 && mask.data[i + 2] > 248 && a > 250)
}

function artworkUv(u: number, v: number, art: Artwork) {
  const height = artHeight(art)
  const c = Math.cos(art.angle * Math.PI / 180), s = Math.sin(art.angle * Math.PI / 180)
  let x = (c * u + s * v) / art.width + 0.5
  let y = 0.5 - (-s * u + c * v) / height
  if (art.flipX) x = 1 - x
  if (art.flipY) y = 1 - y
  return { x, y }
}

function triangleHitsInk(uv: [number, number][], art: Artwork, mask: InkMask) {
  const footprint: ArtworkFootprint = { width: art.width, height: artHeight(art), angle: art.angle }
  if (!triangleHitsFootprint(uv, footprint, 0.02)) return false
  const mapped = uv.map(([u, v]) => artworkUv(u, v, art))
  const minU = Math.max(0, Math.min(...mapped.map(p => p.x)))
  const maxU = Math.min(1, Math.max(...mapped.map(p => p.x)))
  const minV = Math.max(0, Math.min(...mapped.map(p => p.y)))
  const maxV = Math.min(1, Math.max(...mapped.map(p => p.y)))
  const x0 = Math.max(0, Math.floor(minU * mask.width) - 1)
  const x1 = Math.min(mask.width - 1, Math.ceil(maxU * mask.width) + 1)
  const y0 = Math.max(0, Math.floor(minV * mask.height) - 1)
  const y1 = Math.min(mask.height - 1, Math.ceil(maxV * mask.height) + 1)
  const tri = mapped.map(p => [p.x, p.y] as [number, number])
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = (x + 0.5) / mask.width
      const py = (y + 0.5) / mask.height
      const corners: [number, number][] = [
        [px, py],
        [x / mask.width, y / mask.height],
        [(x + 1) / mask.width, y / mask.height],
        [x / mask.width, (y + 1) / mask.height],
        [(x + 1) / mask.width, (y + 1) / mask.height],
      ]
      const covered = corners.some(point => {
        const [a, b, c] = tri
        const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if (Math.abs(den) < 1e-12) return false
        const w1 = ((b[1] - c[1]) * (point[0] - c[0]) + (c[0] - b[0]) * (point[1] - c[1])) / den
        const w2 = ((c[1] - a[1]) * (point[0] - c[0]) + (a[0] - c[0]) * (point[1] - c[1])) / den
        const w3 = 1 - w1 - w2
        return w1 >= -0.02 && w2 >= -0.02 && w3 >= -0.02
      })
      if (!covered) continue
      if (sampleVisible(mask, px, py)) return true
      // Conservative: partially covered pixels inherit neighboring visible ink.
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        if (sampleVisible(mask, (x + ox + 0.5) / mask.width, (y + oy + 0.5) / mask.height)) return true
      }
    }
  }
  return false
}

export function validatePlacement(
  geometry: BufferGeometry,
  chart: LocalChart,
  art: Artwork,
  mask?: InkMask,
): PlacementReport {
  const started = performance.now()
  const height = artHeight(art)
  const metrics = measureChart(geometry, chart, art.width, art.angle, height)
  const footprintFlags = chart.triangles.map(tri =>
    triangleHitsFootprint(tri.uv as [number, number][], { width: art.width, height, angle: art.angle }))
  const inkFlags = chart.triangles.map((tri, i) => {
    if (!footprintFlags[i]) return false
    if (!mask) return true
    return triangleHitsInk(tri.uv as [number, number][], art, mask)
  })
  const majority = chart.triangles.length
    ? Math.sign(((chart.triangles[0].uv[1][0] - chart.triangles[0].uv[0][0]) * (chart.triangles[0].uv[2][1] - chart.triangles[0].uv[0][1])
      - (chart.triangles[0].uv[2][0] - chart.triangles[0].uv[0][0]) * (chart.triangles[0].uv[1][1] - chart.triangles[0].uv[0][1])))
    : 1
  const defect = (tri: LocalChart['triangles'][number]) => {
    const qs = tri.uv.map(([u, v]) => ({ u, v }))
    const signed = ((qs[1].u - qs[0].u) * (qs[2].v - qs[0].v) - (qs[2].u - qs[0].u) * (qs[1].v - qs[0].v)) / 2
    return {
      inverted: Math.abs(signed) >= 1e-8 && Math.sign(signed) !== (majority || 1),
      collapsed: Math.abs(signed) < 1e-8,
    }
  }
  const count = (flags: boolean[]) => {
    let inverted = 0, collapsed = 0, triangles = 0
    chart.triangles.forEach((tri, i) => {
      if (!flags[i]) return
      triangles++
      const d = defect(tri)
      if (d.inverted) inverted++
      if (d.collapsed) collapsed++
    })
    return { triangles, inverted, collapsed }
  }
  const foot = count(footprintFlags)
  const ink = count(inkFlags)
  let inkSamples = 0, inkHits = 0
  if (mask) {
    const n = 24
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const au = (x + 0.5) / n, av = (y + 0.5) / n
        if (!sampleVisible(mask, au, av)) continue
        inkSamples++
        let u = (au - 0.5) * art.width
        let v = (0.5 - av) * height
        if (art.flipX) u = -u
        if (art.flipY) v = -v
        const c = Math.cos(-art.angle * Math.PI / 180), s = Math.sin(-art.angle * Math.PI / 180)
        const qu = c * u + s * v
        const qv = -s * u + c * v
        if (chart.triangles.some(tri => {
          const [a, b, c3] = tri.uv
          const den = (b[1] - c3[1]) * (a[0] - c3[0]) + (c3[0] - b[0]) * (a[1] - c3[1])
          if (Math.abs(den) < 1e-12) return false
          const w1 = ((b[1] - c3[1]) * (qu - c3[0]) + (c3[0] - b[0]) * (qv - c3[1])) / den
          const w2 = ((c3[1] - a[1]) * (qu - c3[0]) + (a[0] - c3[0]) * (qv - c3[1])) / den
          const w3 = 1 - w1 - w2
          return w1 >= -1e-4 && w2 >= -1e-4 && w3 >= -1e-4
        })) inkHits++
      }
  }
  const inkCoverage = inkSamples ? inkHits / inkSamples : metrics.coverage
  const reasons: string[] = []
  const discrepancy: string[] = []
  if (metrics.inverted && !foot.inverted) discrepancy.push(`Chart has ${metrics.inverted} inverted triangle(s) outside the artwork footprint.`)
  if (metrics.overlapping && !metrics.footprintOverlaps) discrepancy.push(`Chart has ${metrics.overlapping} overlap(s) outside the artwork footprint.`)
  if (foot.inverted && !ink.inverted) discrepancy.push(`Footprint has ${foot.inverted} inversion(s) that miss visible ink.`)
  if (metrics.footprintOverlaps && ink.triangles && !ink.inverted) {
    /* overlaps reported below */
  }
  if (ink.inverted) reasons.push(`${ink.inverted} inverted triangle(s) intersect visible artwork.`)
  if (ink.collapsed) reasons.push(`${ink.collapsed} collapsed triangle(s) intersect visible artwork.`)
  if (metrics.footprintOverlaps) reasons.push(`${metrics.footprintOverlaps} overlapping pair(s) touch the artwork footprint.`)
  if (metrics.coverage < 0.995) reasons.push(`Artwork rectangle coverage is ${(metrics.coverage * 100).toFixed(1)}%.`)
  if (inkCoverage < 0.995) reasons.push(`Visible ink coverage is ${(inkCoverage * 100).toFixed(1)}%.`)
  if (chart.unplaced) reasons.push(`${chart.unplaced} chart vertex(es) were not unfolded.`)
  const anisoP95 = metrics.footprint.aniso[1] ?? 0
  if (anisoP95 > 1.35) reasons.push(`Footprint anisotropy p95 is ${anisoP95.toFixed(3)}.`)
  if (metrics.patch.aniso[3] > 2.4) reasons.push(`Chart max anisotropy is ${metrics.patch.aniso[3].toFixed(3)}.`)

  let status: Validity = 'VALID'
  if (ink.inverted || ink.collapsed || inkCoverage < 0.97 || metrics.coverage < 0.97 || metrics.footprintOverlaps > 0)
    status = 'INVALID'
  else if (reasons.length || discrepancy.length || foot.inverted || metrics.inverted || metrics.overlapping)
    status = 'WARNING'

  if (status === 'VALID' && !reasons.length) reasons.push('Visible ink and the artwork footprint satisfy the current experimental checks.')

  return {
    status,
    reasons,
    chart: population(metrics.triangles, metrics.inverted, metrics.collapsed, metrics.overlapping),
    footprint: population(foot.triangles, foot.inverted, foot.collapsed, metrics.footprintOverlaps),
    ink: population(ink.triangles, ink.inverted, ink.collapsed, metrics.footprintOverlaps),
    coverage: metrics.coverage,
    inkCoverage: +inkCoverage.toFixed(4),
    unusedArea: metrics.unusedArea,
    anisoP95,
    discrepancy,
    ms: performance.now() - started,
  }
}
