import { BufferGeometry, CanvasTexture, SRGBColorSpace } from 'three'

// GPU vertices sampled on the cleaned body. Width is a fraction of the atlas.
export const presets = [
  { name: 'Outer forearm', vertex: 11112, width: .054, span: 2.7 },
  { name: 'Shoulder to chest', vertex: 8902, width: .16, span: 4.8 },
  { name: 'Spinal seam', vertex: 11717, width: .09, span: 4.4 },
  { name: 'Inner forearm', vertex: 11111, width: .054, span: 2.7 },
]

export interface Point { u: number; v: number }
export interface Artwork extends Point {
  width: number
  angle: number
  height?: number
  opacity?: number
  flipX?: boolean
  flipY?: boolean
}

export function artHeight(art: Artwork) {
  return art.height ?? art.width
}

export function placement(geometry: BufferGeometry, index: number): Artwork {
  const { vertex, width } = presets[index]
  const uv = geometry.getAttribute('uv')
  return { u: uv.getX(vertex), v: 1 - uv.getY(vertex), width, angle: 0 }
}

export function makeTexture(size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const texture = new CanvasTexture(canvas)
  texture.flipY = false
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function paint(texture: CanvasTexture, art: Artwork, checker: boolean) {
  const canvas: HTMLCanvasElement = texture.image
  const ctx = canvas.getContext('2d')!
  const size = canvas.width
  // Multiply map: white is transparent to the underlying gray material.
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, size, size)
  if (checker) {
    ctx.fillStyle = '#bcbcbc'
    const cell = size / 64
    for (let y = 0; y < 64; y++)
      for (let x = y % 2; x < 64; x += 2) ctx.fillRect(x * cell, y * cell, cell, cell)
  }
  drawMark(ctx, art, size)
  texture.needsUpdate = true
}

export function localTexture(size: number) {
  const texture = makeTexture(size)
  drawMark(texture.image.getContext('2d')!, { u: .5, v: .5, width: 1, angle: 0 }, size)
  texture.anisotropy = 4
  return texture
}

function drawMark(ctx: CanvasRenderingContext2D, art: Artwork, size: number) {
  ctx.save()
  ctx.translate(size * art.u, size * (1 - art.v))
  ctx.rotate(art.angle * Math.PI / 180)
  ctx.scale(size * art.width / 100, size * art.width / 100)
  ctx.lineWidth = 4
  ctx.strokeStyle = '#19181c'
  ctx.strokeRect(-47, -47, 94, 94)
  ctx.beginPath()
  ctx.arc(0, 0, 36, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = '#ce1642'
  ctx.fill(new Path2D('M-28 -14 H5 V-25 L31 -9 5 7 V-4 H-28 Z'))
  ctx.fillRect(-2, 9, 4, 20)
  ctx.fillRect(-10, 17, 20, 4)
  ctx.restore()
}

export function atlasPaths(geometry: BufferGeometry) {
  const uv = geometry.getAttribute('uv')
  const indices = geometry.index!
  const edges = new Map<number, number>()
  const fill = new Path2D()
  const wire = new Path2D()
  const outline = new Path2D()
  for (let i = 0; i < indices.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices.getX(i + j)
      const b = indices.getX(i + (j + 1) % 3)
      const key = Math.min(a, b) * uv.count + Math.max(a, b)
      edges.set(key, (edges.get(key) ?? 0) + 1)
      if (!j) fill.moveTo(uv.getX(a), uv.getY(a))
      else fill.lineTo(uv.getX(a), uv.getY(a))
    }
    fill.closePath()
  }
  for (const [key, count] of edges) {
    const a = Math.floor(key / uv.count), b = key % uv.count
    const path = count === 1 ? outline : wire
    path.moveTo(uv.getX(a), uv.getY(a))
    path.lineTo(uv.getX(b), uv.getY(b))
  }
  return { fill, wire, outline }
}
