import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { BufferGeometry, CanvasTexture } from 'three'
import { atlasPaths, paint, type Artwork, type Point } from './atlas'
import { torsoPaths, type Frame } from './projection'
import { drawSheet, drawWrap, hitsWrap, forearmSurface, wrap, type Pattern } from './forearm'
import { drawTorso, torsoSheet } from './torso'
import { height, landmarks, type Torso } from './torsoGeometry'
import { sleeveSheet, type Limb } from './armGeometry'
import { drawSleeve } from './sleeve'
import { drawShoulder, shoulderChart } from './shoulder'
import type { Shoulder } from './shoulderGeometry'

interface Props {
  geometry: BufferGeometry
  plane?: Frame
  cylinder?: Pattern
  torso?: Torso
  sleeve?: Limb
  shoulder?: Shoulder
  facing:number
  face:(index:number)=>void
  texture: CanvasTexture
  checker: boolean
  art: Artwork
  probe: Point | null
  focus: Point
  move: (point: Point) => void
}

const home = { u: .5, v: .5, zoom: 1 }
const clamp = (n: number, max = 1, min = 0) => Math.max(min, Math.min(max, n))

export default function AtlasEditor({ geometry, texture, art, checker, probe, focus, move, plane, cylinder, torso, sleeve, shoulder, facing, face }: Props) {
  const surface = useMemo(()=>sleeve ? {length:sleeve.length,sheet:sleeveSheet,perimeter:sleeve.perimeter}
    : torso ? {length:height,sheet:torsoSheet,perimeter:torso.perimeter} : forearmSurface,[torso,sleeve])
  const {length,sheet,perimeter} = surface
  const center = sleeve ? (facing ? .75 : .25) : torso ? torso.guide(facing,.5) : .5
  const editorArt = useMemo(()=>torso || sleeve ? {...art,u:wrap(art.u-center+.5)} : art,[torso,sleeve,art,center])
  const paths = useMemo(() => cylinder ? null : plane ? torsoPaths(geometry, plane) : atlasPaths(geometry), [geometry, plane, cylinder])
  const canvas = useRef<HTMLCanvasElement>(null)
  const base = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState(shoulder ? { u: .5, v: .52, zoom: .92 } : home)
  const [wire, setWire] = useState(!plane)
  const [size, setSize] = useState({ w: 1, h: 1 })
  const unit = Math.min(size.w, size.h*(torso ? 1.85 : sleeve ? 1.05 : shoulder ? 1.08 : 1)) * .95
  const scale = unit * view.zoom
  const active = useRef(new Map<number, { x: number; y: number }>())
  const dragging = useRef(false)
  const frame = useRef(0)
  const pending = useRef<Point | null>(null)

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: r }]) => {
      if (r.width && r.height) setSize({ w: r.width, h: r.height })
    })
    observer.observe(canvas.current!)
    return () => { observer.disconnect(); cancelAnimationFrame(frame.current) }
  }, [])

  useEffect(() => {
    setView({ ...focus, zoom: probe ? 5 : shoulder ? .92 : 1 })
  }, [focus, probe, shoulder])

  const zoomAt = useCallback((factor: number, x = 0, y = 0, dx = 0, dy = 0) => {
    setView(old => {
      const zoom = clamp(old.zoom * factor, 24, 1)
      return {
        zoom,
        u: clamp(old.u + ((x-dx) / old.zoom - x / zoom) / unit),
        v: clamp(old.v - ((y-dy) / old.zoom - y / zoom) / unit),
      }
    })
  }, [unit])

  useEffect(() => {
    const el = canvas.current!
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomAt(Math.exp(-e.deltaY * .002), e.clientX-r.left-r.width/2, e.clientY-r.top-r.height/2)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [zoomAt])

  useLayoutEffect(() => {
    const dpr = Math.min(devicePixelRatio, 2)
    for (const el of [base.current!, canvas.current!]) {
      el.width = Math.round(size.w * dpr)
      el.height = Math.round(size.h * dpr)
      const ctx = el.getContext('2d')!
      ctx.scale(dpr, dpr)
      ctx.translate(size.w/2 - view.u*scale, size.h/2 - (1-view.v)*scale)
      ctx.scale(scale, scale)
    }
    const ctx = base.current!.getContext('2d')!
    if (shoulder) return drawShoulder(ctx,scale,shoulder)
    if (sleeve) return drawSleeve(ctx,scale,sleeve,center)
    if (torso) return drawTorso(ctx,scale,torso,center)
    if (!paths) return drawSheet(ctx,scale)
    if (plane) {
      ctx.beginPath()
      ctx.rect(0, 0, 1, 1)
      ctx.clip()
    }
    ctx.fillStyle = '#e4e5e8'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = '#fff'
    ctx.fill(paths.fill)
    if (wire) {
      ctx.strokeStyle = '#56616c55'
      ctx.lineWidth = .65 / scale
      ctx.stroke(paths.wire)
    }
    if (plane) ctx.setLineDash([5/scale, 5/scale])
    ctx.strokeStyle = plane ? '#54677788' : '#303840'
    ctx.lineWidth = 1.3 / scale
    ctx.stroke(paths.outline)
  }, [paths, size, view, scale, wire, plane, torso,sleeve,shoulder,center])

  useLayoutEffect(() => {
    if (!plane && !cylinder && !shoulder) paint(texture, art, checker)
  }, [texture, art, checker, plane, cylinder, shoulder])

  useLayoutEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')!
    ctx.save()
    ctx.resetTransform()
    ctx.clearRect(0, 0, el.width, el.height)
    ctx.restore()
    if (cylinder) return drawWrap(ctx,texture.image,editorArt,cylinder,surface)
    if (shoulder) {
      // Chart v grows upward on screen, matching the 3D stamp: texture top sits toward higher v.
      for (const k of [-1, 0, 1]) {
        ctx.save()
        ctx.translate(art.u + k, shoulderChart - art.v)
        ctx.rotate(art.angle * Math.PI / 180)
        ctx.globalAlpha = art.u + k < -.02 || art.u + k > 1.02 ? .38 : 1
        ctx.drawImage(texture.image, -art.width / 2, -art.width / 2, art.width, art.width)
        ctx.restore()
      }
    } else if (plane) {
      ctx.save()
      ctx.translate(art.u, 1-art.v)
      ctx.rotate(art.angle*Math.PI/180)
      ctx.drawImage(texture.image, -art.width/2, -art.width/2, art.width, art.width)
      ctx.restore()
    } else ctx.drawImage(texture.image, 0, 0, 1, 1)
    if (probe) {
      ctx.strokeStyle = '#008da8'
      ctx.lineWidth = 3 / scale
      ctx.beginPath()
      ctx.arc(probe.u, 1-probe.v, 8 / scale, 0, 2*Math.PI)
      ctx.stroke()
    }
  }, [texture, art, checker, probe, size, view, scale, wire, plane, cylinder,editorArt,surface,shoulder])

  function finish(id: number) {
    active.current.delete(id)
    dragging.current = false
  }

  return <section className="hm-pane">
        <header><h2>2D · {shoulder ? 'Shoulder' : sleeve ? 'Sleeve' : torso ? 'Torso' : cylinder ? 'Forearm' : plane ? (plane.sign > 0 ? 'Chest' : 'Back') : 'UV atlas'}</h2>
      {(torso || sleeve) && <select aria-label="Center editor" value={facing} onChange={e=>{face(Number(e.target.value));setView(home)}}>
        {(sleeve ? ['Outer','Inner'] : landmarks).map((name,i)=><option key={name} value={i}>{name}</option>)}
      </select>}
      {!cylinder && <label><input type="checkbox" checked={wire} onChange={e => setWire(e.target.checked)} /> Mesh</label>}
      <button aria-label="Zoom out" onClick={() => zoomAt(.67)}>−</button>
      <button aria-label="Zoom in" onClick={() => zoomAt(1.5)}>+</button>
      <button onClick={() => setView(shoulder ? { u: .5, v: .52, zoom: .92 } : home)}>Fit</button>
    </header>
    <div className="hm-stage">
      <canvas ref={base} aria-hidden />
      <canvas ref={canvas} aria-label="Drag the mark to move it, drag the background to pan, pinch or scroll to zoom"
        onPointerDown={e => {
          const r = e.currentTarget.getBoundingClientRect()
          e.currentTarget.setPointerCapture(e.pointerId)
          active.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          if (cylinder) {
            const x = (e.clientX-r.left-r.width/2)/scale + view.u-.5
            const y = (e.clientY-r.top-r.height/2)/scale + .5-view.v
            dragging.current = active.current.size===1 && hitsWrap(x*sheet,y*sheet,editorArt,cylinder,surface)
            return
          }
          const x = e.clientX-r.left-r.width/2 - (art.u-view.u)*scale
          const y = e.clientY-r.top-r.height/2 + (art.v-view.v)*scale
          dragging.current = active.current.size === 1 && Math.hypot(x,y) <= Math.max(22, art.width*scale*.71)
          if (shoulder) {
            const sx = (e.clientX-r.left-r.width/2)/scale + view.u
            const sy = shoulderChart - ((e.clientY-r.top-r.height/2)/scale + (1-view.v))
            dragging.current = active.current.size === 1 && Math.hypot(sx-art.u, sy-art.v) <= Math.max(.04, art.width*.71)
          }
        }}
        onPointerMove={e => {
          const last = active.current.get(e.pointerId)
          if (!last) return
          const dx = e.clientX-last.x, dy = e.clientY-last.y
          const other = [...active.current.values()].find(p => p !== last)
          if (other) {
            const r = e.currentTarget.getBoundingClientRect()
            const before = Math.hypot(other.x-last.x, other.y-last.y)
            const after = Math.hypot(other.x-e.clientX, other.y-e.clientY)
            zoomAt(after / Math.max(before, 1), (other.x+e.clientX-r.width)/2-r.left,
              (other.y+e.clientY-r.height)/2-r.top, dx/2, dy/2)
          } else if (dragging.current) {
            const p = pending.current ?? art
            if (cylinder) {
              const r = e.currentTarget.getBoundingClientRect()
              const turn = (x: number,y: number) => {
                const v = .5+(view.v-.5-(y-r.top-r.height/2)/scale)*sheet/length
                return ((x-r.left-r.width/2)/scale+view.u-.5)*sheet/perimeter(v)
              }
              pending.current = {
                u: wrap(p.u+turn(e.clientX,e.clientY)-turn(last.x,last.y)),
                v: clamp(p.v-dy*sheet/(scale*length)),
              }
            } else pending.current = shoulder
              ? { u: clamp(p.u+dx/scale, 1.05, -.05), v: clamp(p.v-dy/scale, 1.12, -.05) }
              : { u: clamp(p.u+dx/scale), v: clamp(p.v-dy/scale) }
            if (!frame.current) frame.current = requestAnimationFrame(() => {
              move(pending.current!)
              pending.current = null
              frame.current = 0
            })
          } else zoomAt(1, 0, 0, dx, dy)
          last.x = e.clientX
          last.y = e.clientY
        }}
        onPointerUp={e => finish(e.pointerId)}
        onLostPointerCapture={e => finish(e.pointerId)}
        onPointerCancel={e => finish(e.pointerId)}
      />
    </div>
    <footer>{shoulder ? 'Pink areas are outside the shoulder chart · Faded copies stay editable across the cut'
      : sleeve ? 'Pink areas are outside the supported arm · Faded ink stays editable'
      : torso ? 'Pink areas are outside the torso · Faded ink stays editable' : 'Drag mark to move · Drag background to pan · Pinch or scroll to zoom'}</footer>
  </section>
}
