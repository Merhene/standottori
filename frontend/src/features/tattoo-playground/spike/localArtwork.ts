import { CanvasTexture, SRGBColorSpace } from 'three'
import { applyArtworkFilters } from './artworkImport'
import type { Pattern } from './forearm'
import { localRegions, type LocalRegion } from './localSurface'

export const localTests = [
  { name: 'Deltoid circle', kind: 'emblem', region: 'deltoid', size: .78, view: 5 },
  { name: 'Deltoid grid', kind: 'grid', region: 'deltoid', size: .84, view: 0 },
  { name: 'Geometric reference', kind: 'mark', region: 'deltoid', size: .72, view: 1 },
  { name: 'Typography', kind: 'type', region: 'chestJoin', size: 1.05, view: 2 },
  { name: 'Anterior botanical', kind: 'botanical', region: 'shoulder', size: .72, view: 2 },
  { name: 'Posterior botanical', kind: 'botanical', region: 'posterior', size: .7, view: 4 },
  { name: 'Clavicle botanical', kind: 'botanical', region: 'clavicle', size: .7, view: 3 },
  { name: 'Arm transition', kind: 'mark', region: 'armJoin', size: .74, view: 1 },
  { name: 'Chest transition', kind: 'mark', region: 'chestJoin', size: .72, view: 2 },
  { name: 'Upper arm', kind: 'emblem', region: 'upperArm', size: .34, view: 5 },
  { name: 'Forearm', kind: 'emblem', region: 'forearm', size: .34, view: 5 },
  { name: 'Upper back', kind: 'emblem', region: 'upperBack', size: .5, view: 4 },
  { name: 'Large deltoid', kind: 'emblem', region: 'deltoid', size: 1.18, view: 1 },
  { name: 'Thin lines', kind: 'thin', region: 'deltoid', size: .62, view: 5 },
] satisfies { name: string; kind: Pattern; region: LocalRegion; size: number; view: number }[]

export const evalRegions = [
  { name: 'Left shoulder', region: 'leftShoulder', size: .5 },
  { name: 'Right shoulder', region: 'rightShoulder', size: .5 },
  { name: 'Clavicle', region: 'clavicle', size: .46 },
  { name: 'Upper chest', region: 'upperChest', size: .52 },
  { name: 'Upper back', region: 'upperBack', size: .5 },
  { name: 'Biceps', region: 'biceps', size: .4 },
  { name: 'Forearm eval', region: 'forearm', size: .34 },
  { name: 'Elbow', region: 'elbow', size: .36 },
  { name: 'Abdomen', region: 'abdomen', size: .52 },
  { name: 'Left flank', region: 'leftFlank', size: .46 },
  { name: 'Right flank', region: 'rightFlank', size: .46 },
  { name: 'Thigh', region: 'thigh', size: .5 },
  { name: 'Knee', region: 'knee', size: .38 },
  { name: 'Calf', region: 'calf', size: .4 },
  { name: 'Ankle', region: 'ankle', size: .3 },
  { name: 'Neck', region: 'neck', size: .34 },
] satisfies { name: string; region: LocalRegion; size: number }[]

export const ratioTests = [
  { name: '1:1', ratio: 1, size: .62 },
  { name: '2:1', ratio: 2, size: .84 },
  { name: '4:1', ratio: 4, size: 1.12 },
  { name: '1:2', ratio: .5, size: .48 },
  { name: '1:4', ratio: .25, size: .36 },
  { name: 'Elongated botanical', ratio: 3.4, size: 1.05 },
] as const

export function localTarget(i: number) {
  return localRegions[localTests[i].region]
}

export function localArtwork(size: number, kind: Pattern, chart = false, aspect = 1) {
  const width = aspect >= 1 ? size : Math.max(1, Math.round(size * aspect))
  const height = aspect >= 1 ? Math.max(1, Math.round(size / aspect)) : size
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const texture = new CanvasTexture(canvas)
  texture.flipY = false
  texture.colorSpace = SRGBColorSpace
  applyArtworkFilters(texture)
  const ctx: CanvasRenderingContext2D = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.scale(width / 800, height / 800)
  ctx.lineCap = 'round'
  ctx.strokeStyle = ctx.fillStyle = '#161616'
  if (chart) {
    ctx.lineWidth = 4
    for (let y = 0; y <= 800; y += 80) for (let x = 0; x <= 800; x += 80) ctx.strokeRect(x, y, 80, 80)
    ctx.strokeStyle = '#bd163b'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(400, 80)
    ctx.lineTo(400, 720)
    ctx.moveTo(80, 400)
    ctx.lineTo(720, 400)
    ctx.stroke()
    ctx.fillStyle = '#bd163b'
    ctx.beginPath()
    ctx.moveTo(400, 90)
    ctx.lineTo(430, 160)
    ctx.lineTo(370, 160)
    ctx.closePath()
    ctx.fill()
    applyArtworkFilters(texture)
    return texture
  }
  if (kind === 'thin') {
    ctx.strokeStyle = '#111'
    ctx.lineWidth = 1.4
    for (let i = 0; i < 9; i++) {
      ctx.beginPath()
      ctx.moveTo(80, 90 + i * 75)
      ctx.lineTo(720, 110 + i * 75)
      ctx.stroke()
    }
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(400, 400, 210, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(400, 400, 168, 0, Math.PI * 2)
    ctx.stroke()
  } else if (kind === 'ratio' || (kind === 'botanical' && aspect !== 1)) {
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#161616'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(70, 400)
    ctx.bezierCurveTo(220, 250, 360, 560, 520, 390)
    ctx.bezierCurveTo(640, 260, 720, 470, 760, 400)
    ctx.stroke()
    ctx.lineWidth = 2.2
    for (const [x, y, a, len] of [[180, 360, -40, 70], [280, 430, 38, 78], [390, 370, -32, 74], [500, 430, 36, 68], [610, 360, -28, 62], [700, 420, 30, 54]] as const) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(a * Math.PI / 180)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.quadraticCurveTo(len * 0.4, -18, len, -4)
      ctx.quadraticCurveTo(len * 0.45, 16, 0, 0)
      ctx.stroke()
      ctx.restore()
    }
  } else if (kind === 'botanical' || kind === 'scapula') {
    ctx.lineWidth = 14
    ctx.beginPath()
    ctx.moveTo(120, 140)
    ctx.bezierCurveTo(250, 230, 340, 340, 430, 450)
    ctx.bezierCurveTo(530, 570, 610, 650, 700, 730)
    ctx.stroke()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#3a3a3a'
    ctx.beginPath()
    ctx.moveTo(170, 190)
    ctx.quadraticCurveTo(330, 310, 520, 520)
    ctx.stroke()
    const leaves = [[210, 220, 38, 72], [290, 300, -44, 80], [370, 390, 34, 76], [460, 480, -40, 86], [540, 560, 30, 70], [620, 640, -32, 64]]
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
  } else if (kind === 'grid') {
    ctx.lineWidth = 6
    for (let y = 0; y <= 800; y += 100) for (let x = 0; x <= 800; x += 100) ctx.strokeRect(x, y, 100, 100)
    ctx.fillStyle = '#bd163b'
    ctx.beginPath()
    ctx.arc(400, 400, 18, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'type') {
    ctx.fillStyle = '#161616'
    ctx.font = '700 92px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('STAN DOTTORI', 400, 400)
    ctx.fillRect(120, 470, 560, 8)
  } else if (kind === 'mark') {
    ctx.lineWidth = 10
    ctx.strokeRect(170, 170, 460, 460)
    ctx.beginPath()
    ctx.arc(400, 400, 150, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#ce1642'
    ctx.beginPath()
    ctx.moveTo(250, 370)
    ctx.lineTo(470, 370)
    ctx.lineTo(470, 320)
    ctx.lineTo(590, 400)
    ctx.lineTo(470, 480)
    ctx.lineTo(470, 430)
    ctx.lineTo(250, 430)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#161616'
    ctx.fillRect(388, 500, 24, 90)
    ctx.fillRect(343, 566, 114, 24)
  } else {
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(400, 400, 240, 0, Math.PI * 2)
    ctx.stroke()
  }
  const image = ctx.getImageData(0, 0, width, height)
  const src = new Uint8ClampedArray(image.data)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (src[i] < 248 || src[i + 1] < 248 || src[i + 2] < 248) continue
      let r = 0, g = 0, b = 0, n = 0
      for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
        const xx = x + ox, yy = y + oy
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue
        const j = (yy * width + xx) * 4
        if (src[j] > 247 && src[j + 1] > 247 && src[j + 2] > 247) continue
        r += src[j]; g += src[j + 1]; b += src[j + 2]; n++
      }
      if (!n) continue
      image.data[i] = r / n
      image.data[i + 1] = g / n
      image.data[i + 2] = b / n
    }
  }
  ctx.putImageData(image, 0, 0)
  applyArtworkFilters(texture)
  return texture
}
