import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'

export const ARTWORK_RESOLUTIONS = [512, 1024, 2048] as const
export type ArtworkResolution = typeof ARTWORK_RESOLUTIONS[number]

const MAX_FILE_BYTES = 8 * 1024 * 1024
const MAX_DECODED_PIXELS = 4096 * 4096
const MAX_DECODED_DIM = 4096
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const ALLOWED_EXT = /\.(png|jpe?g|webp)$/i

export interface ImportedArtwork {
  bitmap: ImageBitmap
  width: number
  height: number
  decodeMs: number
  fileBytes: number
  type: string
  name: string
}

export interface ArtworkRaster {
  canvas: HTMLCanvasElement
  width: number
  height: number
  allocMs: number
}

function reject(message: string): never {
  throw new Error(message)
}

function looksAllowed(file: File) {
  if (ALLOWED_TYPES.has(file.type)) return true
  return !file.type && ALLOWED_EXT.test(file.name)
}

export async function importArtworkFile(file: File): Promise<ImportedArtwork> {
  if (!looksAllowed(file)) reject('Use a PNG, JPEG or WebP image.')
  if (file.size <= 0) reject('The selected file is empty.')
  if (file.size > MAX_FILE_BYTES) reject('Image files must be 8 MB or smaller.')
  const started = performance.now()
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    reject('The image could not be decoded.')
  }
  const decodeMs = performance.now() - started
  if (!bitmap.width || !bitmap.height) {
    bitmap.close()
    reject('The image has invalid dimensions.')
  }
  if (bitmap.width > MAX_DECODED_DIM || bitmap.height > MAX_DECODED_DIM || bitmap.width * bitmap.height > MAX_DECODED_PIXELS) {
    bitmap.close()
    reject('Decoded images must be at most 4096 px on a side and 16 megapixels.')
  }
  return {
    bitmap,
    width: bitmap.width,
    height: bitmap.height,
    decodeMs,
    fileBytes: file.size,
    type: file.type || 'image',
    name: file.name,
  }
}

export function releaseImported(art?: ImportedArtwork | null) {
  art?.bitmap.close()
}

function fitSize(srcW: number, srcH: number, longSide: number) {
  const longest = Math.max(srcW, srcH)
  const scale = Math.min(1, longSide / longest)
  // Keep the source sampling grid when the decoded image already fits.
  if (scale === 1 && longest <= longSide) return { width: srcW, height: srcH }
  const width = Math.max(1, Math.round(srcW * (longSide / longest)))
  const height = Math.max(1, Math.round(srcH * (longSide / longest)))
  return { width, height }
}

function dilateInk(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const image = ctx.getImageData(0, 0, width, height)
  const src = new Uint8ClampedArray(image.data)
  const dst = image.data
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const ink = src[i + 3] > 10 || src[i] < 248 || src[i + 1] < 248 || src[i + 2] < 248
      if (ink) continue
      let r = 0, g = 0, b = 0, n = 0
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const xx = x + ox, yy = y + oy
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue
          const j = (yy * width + xx) * 4
          const neighbor = src[j + 3] > 10 || src[j] < 248 || src[j + 1] < 248 || src[j + 2] < 248
          if (!neighbor) continue
          r += src[j]
          g += src[j + 1]
          b += src[j + 2]
          n++
        }
      }
      if (!n) continue
      dst[i] = r / n
      dst[i + 1] = g / n
      dst[i + 2] = b / n
    }
  }
  ctx.putImageData(image, 0, 0)
}

export function rasterizeImported(source: ImportedArtwork, longSide: number): ArtworkRaster {
  const started = performance.now()
  const { width, height } = fitSize(source.width, source.height, longSide)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = width !== source.width || height !== source.height
  ctx.imageSmoothingQuality = 'high'
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(source.bitmap, 0, 0, width, height)
  dilateInk(ctx, width, height)
  return { canvas, width, height, allocMs: performance.now() - started }
}

export function textureFromCanvas(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas)
  texture.flipY = false
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

export function textureFromImport(source: ImportedArtwork, longSide: number) {
  const raster = rasterizeImported(source, longSide)
  return { texture: textureFromCanvas(raster.canvas), raster }
}

export function applyArtworkFilters(texture: CanvasTexture) {
  texture.anisotropy = 8
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}
