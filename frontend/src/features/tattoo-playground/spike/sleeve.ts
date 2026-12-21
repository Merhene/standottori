import type { Artwork } from './atlas'
import { wrap, type Pattern } from './forearm'
import { sleeveSheet, type Limb } from './armGeometry'

export const sleeveTests = [
  { name: 'Botanical sleeve', kind: 'sleeve', u: .28, size: 3.15 },
  { name: 'Elbow crossing', kind: 'mark', u: .25, size: .62 },
  { name: 'Spiral', kind: 'spiral', u: .5, size: 3.2 },
  { name: 'Biceps armband', kind: 'band', u: .5, size: .42 },
  { name: 'Distortion grid', kind: 'grid', u: .5, size: 3.64 },
  { name: 'Longitudinal', kind: 'line', u: .25, size: 3.4 },
  { name: 'Angular seam', kind: 'mark', u: 0, size: .58 },
] satisfies { name: string; kind: Pattern; u: number; size: number }[]

export const sleeveViews = [
  'Full sleeve', 'Upper arm', 'Elbow', 'Forearm', 'Inner arm', 'Outer arm', 'Biceps', 'Triceps',
]

export function sleeveMark(limb: Limb, i: number): Artwork {
  const test = sleeveTests[i]
  const v = i === 3 ? (limb.elbow + 1) / 2 : i === 1 || i === 6 ? limb.elbow : i === 0 || i === 2 || i === 4 || i === 5 ? .5 : limb.elbow
  return { u: test.u, v, width: test.kind === 'grid' || test.kind === 'spiral' || test.kind === 'line' ? limb.length * (test.size / 3.64) : test.size, angle: 0 }
}

export function drawSleeve(ctx: CanvasRenderingContext2D, scale: number, limb: Limb, center: number) {
  const x = (v: number, u: number) => .5 + u * limb.perimeter(v) / sleeveSheet
  const y = (v: number) => .5 + (.5 - v) * limb.length / sleeveSheet
  ctx.fillStyle = '#efd5d4'
  ctx.fillRect(0, -1, 1, 1 + y(1))
  ctx.fillRect(0, y(0), 1, 1 + y(1))
  ctx.beginPath()
  for (let i = 0; i <= 48; i++) ctx.lineTo(x(i / 48, -.5), y(i / 48))
  for (let i = 48; i >= 0; i--) ctx.lineTo(x(i / 48, .5), y(i / 48))
  ctx.closePath()
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.strokeStyle = '#41545f'
  ctx.lineWidth = 1.5 / scale
  ctx.stroke()
  ctx.setLineDash([4 / scale, 4 / scale])
  ctx.strokeStyle = '#52697788'
  ctx.lineWidth = 1 / scale
  ctx.fillStyle = '#313d46'
  ctx.font = `600 ${13 / scale}px system-ui`
  ctx.textAlign = 'center'
  const guides: [number, string][] = [
    [wrap(.25 - center + .5) - .5, 'Outer forearm · Biceps'],
    [wrap(.75 - center + .5) - .5, 'Inner forearm · Triceps'],
    [wrap(0 - center + .5) - .5, 'Seam'],
  ]
  for (const [u, name] of guides) {
    ctx.beginPath()
    ctx.moveTo(x(0, u), y(0))
    ctx.lineTo(x(1, u), y(1))
    ctx.stroke()
    const margin = ctx.measureText(name).width / 2 + 4 / scale
    ctx.fillText(name, Math.max(margin, Math.min(1 - margin, x(1, u))), y(1) - 18 / scale)
  }
  for (const [v, name] of [[0, 'Wrist'], [limb.elbow, 'Elbow'], [1, 'Upper arm']] as const) {
    ctx.beginPath()
    ctx.moveTo(x(v, -.5), y(v))
    ctx.lineTo(x(v, .5), y(v))
    ctx.stroke()
    ctx.fillText(name, x(v, -.5) - 28 / scale, y(v) - 3 / scale)
  }
}
