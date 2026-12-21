import { LinearFilter } from 'three'
import { makeTexture, type Artwork } from './atlas'
import type { Pattern } from './forearm'
import type { Landmark, Shoulder } from './shoulderGeometry'

export const shoulderChart = 1.12

export const shoulderTests = [
  { name: 'Anterior botanical', kind: 'botanical', view: 0, size: 1.12 },
  { name: 'Posterior botanical', kind: 'scapula', view: 4, size: 1.06 },
  { name: 'Deltoid emblem', kind: 'emblem', view: 5, size: .32 },
  { name: 'Reference line', kind: 'line', view: 1, size: 1.08 },
  { name: 'Distortion grid', kind: 'grid', view: 0, size: 1.18 },
  { name: 'Boundary crossing', kind: 'cross', view: 2, size: .36 },
  { name: 'Large diagonal', kind: 'diag', view: 1, size: 1.02 },
] satisfies { name: string; kind: Pattern; view: number; size: number }[]

function landmark(shoulder: Shoulder, name: string) {
  return shoulder.landmarks.find((l: Landmark) => l.name === name) ?? shoulder.landmarks[0]
}

function mix(a: Landmark, b: Landmark, t: number) {
  return { u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t }
}

export function shoulderMark(shoulder: Shoulder, i: number): Artwork {
  const test = shoulderTests[i]
  const chest = landmark(shoulder, 'Upper chest')
  const cap = landmark(shoulder, 'Shoulder cap')
  const arm = landmark(shoulder, 'Upper arm')
  const back = landmark(shoulder, 'Upper back')
  const clavicle = landmark(shoulder, 'Clavicle')
  const place = i === 0 ? mix(clavicle, arm, .42)
    : i === 1 ? mix(back, arm, .5)
    : i === 2 ? cap
    : i === 3 ? mix(chest, arm, .46)
    : i === 4 ? { u: .5, v: .54 }
    : i === 5 ? { u: arm.u, v: Math.max(.08, arm.v + .08) }
    : mix(chest, back, .42)
  const along = i === 0 || i === 3 ? { a: chest, b: arm }
    : i === 1 ? { a: back, b: arm }
    : i === 6 ? { a: chest, b: back }
    : undefined
  // Texture diagonal runs top-left to bottom-right. Chart v grows toward the torso,
  // so a zero rotation already sends that diagonal from the chest toward the arm.
  const angle = i === 2 ? 18
    : i === 3 ? -Math.atan2(arm.u - chest.u, chest.v - arm.v) * 180 / Math.PI
    : i === 0 || i === 1 ? 0
    : along ? Math.atan2(along.b.u - along.a.u, along.a.v - along.b.v) * 180 / Math.PI : 0
  return { u: place.u, v: place.v, width: test.size, angle: Math.round(angle * 10) / 10 }
}

export function shoulderTexture(size: number, kind: Pattern) {
  const texture = makeTexture(size)
  texture.anisotropy = 8
  texture.generateMipmaps = false
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  const ctx: CanvasRenderingContext2D = texture.image.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, size, size)
  ctx.scale(size / 800, size / 800)
  ctx.lineCap = 'round'
  ctx.strokeStyle = ctx.fillStyle = '#161616'
  if (kind === 'botanical' || kind === 'scapula') {
    ctx.lineWidth = 14
    ctx.beginPath()
    if (kind === 'botanical') {
      ctx.moveTo(80, 120)
      ctx.bezierCurveTo(220, 220, 340, 340, 470, 460)
      ctx.bezierCurveTo(590, 570, 660, 650, 740, 730)
    } else {
      ctx.moveTo(390, 50)
      ctx.bezierCurveTo(430, 180, 360, 320, 410, 460)
      ctx.bezierCurveTo(455, 590, 380, 680, 420, 760)
    }
    ctx.stroke()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#3a3a3a'
    ctx.beginPath()
    if (kind === 'botanical') {
      ctx.moveTo(140, 180)
      ctx.quadraticCurveTo(320, 300, 540, 520)
    } else {
      ctx.moveTo(400, 140)
      ctx.quadraticCurveTo(470, 320, 390, 520)
    }
    ctx.stroke()
    const leaves = kind === 'botanical'
      ? [[180, 200, 40, 70], [260, 280, -46, 82], [340, 360, 32, 76], [430, 450, -38, 88], [520, 540, 30, 70], [610, 630, -34, 64]]
      : [[400, 180, 50, 68], [410, 280, -130, 80], [400, 380, 42, 74], [420, 480, -128, 86], [400, 580, 48, 70], [410, 670, -122, 62]]
    ctx.fillStyle = '#1b1b1b'
    for (const [x, y, angle, len] of leaves) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle * Math.PI / 180)
      ctx.scale(len / 90, len / 90)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.quadraticCurveTo(28, -22, 78, -6)
      ctx.quadraticCurveTo(40, 20, 0, 0)
      ctx.fill()
      ctx.restore()
    }
  } else if (kind === 'emblem') {
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(400, 400, 230, 0, Math.PI * 2)
    ctx.stroke()
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(400, 400, 168, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#bd163b'
    ctx.beginPath()
    ctx.moveTo(400, 250)
    ctx.lineTo(455, 430)
    ctx.lineTo(318, 392)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#161616'
    ctx.fillRect(470, 470, 70, 18)
  } else if (kind === 'line') {
    ctx.fillRect(392, 30, 16, 740)
    for (let y = 90; y < 740; y += 90) ctx.fillRect(350, y, 100, 10)
  } else if (kind === 'grid') {
    ctx.lineWidth = 6
    for (let y = 0; y <= 800; y += 100) for (let x = 0; x <= 800; x += 100) ctx.strokeRect(x, y, 100, 100)
    ctx.fillStyle = '#bd163b'
    ctx.beginPath()
    ctx.arc(400, 400, 18, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'cross') {
    ctx.lineWidth = 8
    ctx.strokeRect(180, 180, 440, 440)
    ctx.beginPath()
    ctx.moveTo(180, 400)
    ctx.lineTo(620, 400)
    ctx.moveTo(400, 180)
    ctx.lineTo(400, 620)
    ctx.stroke()
    ctx.fillStyle = '#bd163b'
    ctx.fillRect(372, 372, 56, 56)
  } else {
    ctx.save()
    ctx.translate(400, 400)
    ctx.rotate(-Math.PI / 7)
    ctx.fillStyle = '#161616'
    ctx.fillRect(-280, -70, 560, 140)
    ctx.fillStyle = '#bd163b'
    ctx.fillRect(-40, -70, 80, 140)
    ctx.restore()
  }
  return texture
}

export function drawShoulder(ctx: CanvasRenderingContext2D, scale: number, shoulder: Shoulder) {
  const x = (u: number) => u
  const y = (v: number) => shoulderChart - v
  ctx.fillStyle = '#efd5d4'
  ctx.fillRect(0, 0, 1, shoulderChart)
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  for (const tri of shoulder.mesh) {
    ctx.moveTo(x(tri[0].u), y(tri[0].v))
    ctx.lineTo(x(tri[1].u), y(tri[1].v))
    ctx.lineTo(x(tri[2].u), y(tri[2].v))
    ctx.closePath()
  }
  ctx.fill()
  ctx.strokeStyle = '#56616c55'
  ctx.lineWidth = .65 / scale
  ctx.stroke()
  ctx.strokeStyle = '#303840'
  ctx.lineWidth = 1.4 / scale
  ctx.strokeRect(0, y(1.07), 1, 1.07)
  ctx.fillStyle = '#313d46'
  ctx.font = `600 ${0.038}px system-ui`
  ctx.textAlign = 'center'
  for (const mark of shoulder.landmarks) {
    ctx.beginPath()
    ctx.arc(x(mark.u), y(mark.v), 0.012, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillText(mark.name, Math.max(.12, Math.min(.88, mark.u)), y(mark.v) - 0.02)
  }
}
