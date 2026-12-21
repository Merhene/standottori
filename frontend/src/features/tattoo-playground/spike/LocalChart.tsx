import { useEffect, useRef } from 'react'
import type { CanvasTexture } from 'three'
import { artHeight, type Artwork } from './atlas'
import type { LocalChart as Chart } from './localSurface'

export default function LocalChart({ chart, texture, art }: { chart?: Chart; texture: CanvasTexture; art: Artwork }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const ctx = el.getContext('2d')!
    const w = el.width, h = el.height
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#e7e8eb'
    ctx.fillRect(0, 0, w, h)
    const left = 18, right = w / 2 + 10
    const box = Math.min(w / 2 - 36, h - 48)
    ctx.fillStyle = '#fff'
    ctx.fillRect(left, 28, box, box)
    ctx.drawImage(texture.image, left, 28, box, box)
    ctx.fillStyle = '#313d46'
    ctx.font = '600 13px system-ui'
    ctx.fillText('Original artwork', left, 20)
    ctx.fillText(chart ? `Local chart · ${chart.method}` : 'Local chart', right, 20)
    if (!chart) return
    const span = Math.max(chart.radius * 2.15, art.width * 1.2, 0.4)
    const scale = box / span
    const ox = right + box / 2
    const oy = 28 + box / 2
    ctx.fillStyle = '#fff'
    ctx.fillRect(right, 28, box, box)
    ctx.save()
    ctx.beginPath()
    ctx.rect(right, 28, box, box)
    ctx.clip()
    ctx.strokeStyle = '#8b939c'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const tri of chart.triangles) {
      ctx.moveTo(ox + tri.uv[0][0] * scale, oy - tri.uv[0][1] * scale)
      ctx.lineTo(ox + tri.uv[1][0] * scale, oy - tri.uv[1][1] * scale)
      ctx.lineTo(ox + tri.uv[2][0] * scale, oy - tri.uv[2][1] * scale)
      ctx.closePath()
    }
    ctx.stroke()
    ctx.save()
    ctx.translate(ox, oy)
    ctx.rotate(-art.angle * Math.PI / 180)
    ctx.scale(art.flipX ? -1 : 1, art.flipY ? -1 : 1)
    const stampW = art.width * scale
    const stampH = artHeight(art) * scale
    ctx.globalAlpha = 0.92 * (art.opacity ?? 1)
    ctx.drawImage(texture.image, -stampW / 2, -stampH / 2, stampW, stampH)
    ctx.restore()
    ctx.strokeStyle = '#bd163b'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(ox - 8, oy)
    ctx.lineTo(ox + 8, oy)
    ctx.moveTo(ox, oy - 8)
    ctx.lineTo(ox, oy + 8)
    ctx.stroke()
    ctx.restore()
    ctx.fillStyle = '#313d46'
    ctx.font = '12px ui-monospace, monospace'
    ctx.fillText(`${chart.triangles.length} tris · r ${chart.radius.toFixed(2)} · ${chart.ms.toFixed(1)} ms`, right, h - 10)
  }, [chart, texture, art])
  return <section className="hm-pane">
    <header><h2>2D · Local chart</h2></header>
    <div className="hm-stage">
      <canvas ref={canvas} width={900} height={520} style={{ width: '100%', height: '100%', display: 'block', background: '#e7e8eb' }} />
    </div>
    <footer>Original artwork beside the free-boundary local chart. Crosshair marks the anchor.</footer>
  </section>
}
