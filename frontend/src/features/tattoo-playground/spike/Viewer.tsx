import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { PerspectiveCamera, Raycaster, Vector2, Vector3, type BufferGeometry, type CanvasTexture, type Mesh, type WebGLRenderer } from 'three'
import { presets, type Artwork, type Point } from './atlas'
import { midY, projectionShader, type Frame } from './projection'
import { length, type Arm, type Pattern } from './forearm'
import { height,low } from './torsoGeometry'
import type { Limb } from './armGeometry'
import { inArtworkRect, type LocalChart, type SurfaceAnchor } from './localSurface'
import { artHeight } from './atlas'

interface ViewerProps {
  geometry: BufferGeometry
  texture: CanvasTexture
  frame?: Frame
  arm?: Arm
  limb?: Limb
  left?: boolean
  bridge?: boolean
  local?: boolean
  placing?: boolean
  interact?: 'orbit' | 'place' | 'move'
  chart?: LocalChart
  localAnchor?: SurfaceAnchor
  onMove?: (face: number, point: Vector3) => void
  onMoveEnd?: () => void
  torso: boolean
  kind: Pattern
  art: Artwork
  cameraView: { index: number }
  pick: (uv: Point) => void
  pickSurface?: (face: number, point: Vector3) => void
  stats: boolean
  wire: boolean
}

function chartUvAt(geometry: BufferGeometry, chart: LocalChart, face: number, point: Vector3) {
  const tri = chart.triangles.find(item => item.face === face)
  if (!tri) return
  const p = geometry.getAttribute('position')
  const a = new Vector3().fromBufferAttribute(p, tri.ids[0])
  const b = new Vector3().fromBufferAttribute(p, tri.ids[1])
  const c = new Vector3().fromBufferAttribute(p, tri.ids[2])
  const v0 = b.clone().sub(a), v1 = c.clone().sub(a), v2 = point.clone().sub(a)
  const d00 = v0.dot(v0), d01 = v0.dot(v1), d11 = v1.dot(v1)
  const d20 = v2.dot(v0), d21 = v2.dot(v1)
  const denom = d00 * d11 - d01 * d01
  const v = denom ? (d11 * d20 - d01 * d21) / denom : 0
  const w = denom ? (d00 * d21 - d01 * d20) / denom : 0
  const u = 1 - v - w
  return {
    u: tri.uv[0][0] * u + tri.uv[1][0] * v + tri.uv[2][0] * w,
    v: tri.uv[0][1] * u + tri.uv[1][1] * v + tri.uv[2][1] * w,
  }
}

function Scene({ geometry, texture, cameraView, pick, pickSurface, wire, failed, report, frame, art, arm, limb, left = true, bridge = false, local = false, placing = false, interact = 'orbit', chart, localAnchor, onMove, onMoveEnd, kind, torso }: ViewerProps & {
  failed: () => void
  report: (renderer: WebGLRenderer) => void
}) {
  const { camera, size, gl, invalidate } = useThree()
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null)
  const mesh = useRef<Mesh>(null)
  const drag = useRef({ active: false, pointer: -1, frame: 0, face: 0, point: new Vector3() })
  const interactRef = useRef(interact)
  const chartRef = useRef(chart)
  const artRef = useRef(art)
  interactRef.current = interact
  chartRef.current = chart
  artRef.current = art
  const anchorRef = useRef(localAnchor)
  anchorRef.current = localAnchor
  const shader = useMemo(projectionShader, [])
  useLayoutEffect(() => {
    shader.update(frame, art, arm, kind, torso, limb, left, bridge, local)
    invalidate()
  }, [shader, frame, art, invalidate, arm, kind, torso, limb, left, bridge, local])
  const inspect = !!arm && cameraView.index >= 0
  const trunkView = torso && cameraView.index>=0
  const sleeveView = !!limb && cameraView.index>=0
  const shoulderView = !!bridge && cameraView.index>=0
  const localView = !!local && cameraView.index>=0
  useLayoutEffect(()=>{
    const orbit = controls.current
    if (!orbit) return
    // Keep foreground arms outside the inspection frustum. Full-body views
    // retain the normal near plane to check for leakage.
    function clip() {
      camera.near = trunkView ? Math.max(.02,camera.position.distanceTo(orbit!.target)-1.8) : .02
      camera.updateProjectionMatrix()
    }
    clip()
    orbit.addEventListener('change',clip)
    return ()=>orbit.removeEventListener('change',clip)
  },[camera,trunkView])
  // Release the old texture only when Fiber has switched the material map.
  useLayoutEffect(() => () => texture.dispose(), [texture])
  useEffect(() => {
    const el = gl.domElement
    el.addEventListener('webglcontextlost', failed)
    return () => el.removeEventListener('webglcontextlost', failed)
  }, [gl, failed])

  useEffect(() => {
    if (!local) return
    const el = gl.domElement
    const raycaster = new Raycaster()
    const pointer = new Vector2()
    const hit = (event: PointerEvent) => {
      const body = mesh.current
      if (!body) return
      const rect = el.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      return raycaster.intersectObject(body, false)[0]
    }
    const flush = () => {
      drag.current.frame = 0
      if (!drag.current.active) return
      onMove?.(drag.current.face, drag.current.point.clone())
      invalidate()
    }
    const down = (event: PointerEvent) => {
      if (interactRef.current !== 'move' || event.button) return
      const found = hit(event)
      const current = chartRef.current
      if (!found || found.faceIndex == null || !current) return
      const uv = chartUvAt(geometry, current, found.faceIndex, found.point)
      if (!uv || !inArtworkRect(uv.u, uv.v, { width: artRef.current.width, height: artHeight(artRef.current), angle: artRef.current.angle }, 0.04)) return
      drag.current = { active: true, pointer: event.pointerId, frame: 0, face: found.faceIndex, point: found.point.clone() }
      el.setPointerCapture(event.pointerId)
      if (controls.current) controls.current.enabled = false
      event.preventDefault()
    }
    const move = (event: PointerEvent) => {
      if (!drag.current.active || event.pointerId !== drag.current.pointer) return
      const found = hit(event)
      if (!found || found.faceIndex == null) return
      drag.current.face = found.faceIndex
      drag.current.point.copy(found.point)
      if (!drag.current.frame) drag.current.frame = requestAnimationFrame(flush)
    }
    const end = (event: PointerEvent) => {
      if (!drag.current.active || event.pointerId !== drag.current.pointer) return
      if (drag.current.frame) cancelAnimationFrame(drag.current.frame)
      flush()
      drag.current.active = false
      if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId)
      if (controls.current) controls.current.enabled = true
      onMoveEnd?.()
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
    }
  }, [local, gl, camera, geometry, invalidate, onMove, onMoveEnd])

  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || !controls.current || !size.width || !size.height) return
    const preset = presets[cameraView.index]
    const target = new Vector3()
    const direction = new Vector3(0, 0, cameraView.index === -2 ? -1 : 1)
    const aspect = size.width / size.height
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!
    const extent = box.getSize(new Vector3())
    let span = Math.max(extent.y, extent.x / aspect) * 1.18
    box.getCenter(target)
    camera.up.set(0,1,0)
    if (trunkView) {
      target.set(0,low+height/2,.52)
      direction.set(0,0,-1).applyAxisAngle(camera.up,cameraView.index*Math.PI/2)
      span = Math.max(4.9,4.15/aspect)
    } else if (local && localView && anchorRef.current) {
      const frameAnchor = anchorRef.current
      target.copy(frameAnchor.point)
      camera.up.copy(frameAnchor.bitangent)
      if (cameraView.index === 0 || cameraView.index === 5) direction.copy(frameAnchor.normal)
      else if (cameraView.index === 1) direction.copy(frameAnchor.normal).addScaledVector(frameAnchor.tangent, .55).addScaledVector(frameAnchor.bitangent, .18).normalize()
      else if (cameraView.index === 2) direction.set(.18, .08, 1).normalize()
      else if (cameraView.index === 3) direction.set(1, .1, .08).normalize()
      else direction.set(.12, .08, -1).normalize()
      span = cameraView.index === 5 ? Math.max(1.35, .85 / aspect) : Math.max(2.4, 1.45 / aspect)
    } else if (bridge && shoulderView) {
      target.set(1.85, 4.88, .08)
      const views: [number, number, number][] = [
        [.18, .06, 1], [.78, .14, .72], [1, .08, .04], [.74, .12, -.68], [.12, .08, -1], [.7, .22, .55],
      ]
      const view = views[cameraView.index] ?? views[0]
      direction.set(view[0], view[1], view[2]).normalize()
      span = cameraView.index === 5 ? Math.max(2.15, 1.25 / aspect) : Math.max(4.4, 2.6 / aspect)
    } else if (limb && sleeveView) {
      const v = [ .48, .82, limb.elbow, .22, .42, .48, (limb.elbow+1)/2, (limb.elbow+1)/2 ][cameraView.index] ?? .5
      target.copy(limb.point(v))
      camera.up.copy(limb.axis(v))
      const outer = limb.outward(v)
      const inner = outer.clone().negate()
      const front = new Vector3(0,0,1)
      const back = new Vector3(0,0,-1)
      if (cameraView.index===4) direction.copy(front).addScaledVector(inner,.55).add(new Vector3(0,-.15,0)).normalize()
      else if (cameraView.index===6) direction.copy(front).addScaledVector(outer,.55).normalize()
      else if (cameraView.index===7) direction.copy(back).addScaledVector(outer,.25).normalize()
      else direction.copy(outer)
      span = cameraView.index===0 || cameraView.index===5 ? Math.max(limb.length*1.05, 1.45/aspect)
        : cameraView.index===1 || cameraView.index===6 || cameraView.index===7 ? Math.max(2.15, 1.15/aspect)
        : Math.max(1.55, .9/aspect)
    } else if (arm && inspect) {
      target.copy(arm.origin).addScaledVector(arm.up,length/2)
      camera.up.copy(arm.up)
      direction.copy(arm.outer).applyAxisAngle(arm.up,(cameraView.index-90)*Math.PI/180)
      span = Math.max(2.55,1.1/aspect)
    } else if (frame && cameraView.index >= 0) {
      target.set(0, midY, frame.anchor.z)
      direction.set(cameraView.index === 1 ? .9 : 0, .05, frame.sign).normalize()
      span = 5 / Math.min(1, aspect)
    } else if (preset) {
      target.fromBufferAttribute(geometry.getAttribute('position'), preset.vertex)
      direction.fromBufferAttribute(geometry.getAttribute('normal'), preset.vertex)
      span = preset.span / Math.min(1, aspect)
    }
    camera.position.copy(target).addScaledVector(direction, span / (2 * Math.tan(camera.fov * Math.PI / 360)))
    controls.current.target.copy(target)
    controls.current.update()
    invalidate()
  }, [camera, cameraView, geometry, size.width, size.height, invalidate, frame, arm, inspect, trunkView, limb, sleeveView, bridge, shoulderView, local, localView])

  // CanvasTexture contents can change without its identity changing.
  useEffect(() => { invalidate() })
  return <>
    <color attach="background" args={['#dfe1e4']} />
    <hemisphereLight intensity={1.45} groundColor="#a8adb6" />
    <directionalLight position={[4, 8, 6]} intensity={1.65} />
    <directionalLight position={[-3, 4, -5]} intensity={1.2} />
    {(limb || bridge || local) && <directionalLight position={[left ? -2 : 2, 2.4, 3.2]} intensity={1.15} />}
    {(limb || bridge || local) && <directionalLight position={[0, 1.5, -2]} intensity={.7} />}
    {(bridge || local) && <directionalLight position={[3.2, 6.2, 1.4]} intensity={.85} />}
    <mesh ref={mesh} geometry={geometry} onAfterRender={report}
      onClick={e => {
        if (e.delta > 4) return
        if (local) {
          if ((interact !== 'place' && !placing) || interact === 'orbit' || interact === 'move' || e.faceIndex == null) return
          e.stopPropagation()
          pickSurface?.(e.faceIndex, e.point)
          return
        }
        if (torso || arm || limb || bridge || frame || !e.uv) return
        e.stopPropagation()
        pick({ u: e.uv.x, v: 1-e.uv.y })
      }}>
      <meshStandardMaterial color="#aeafb2" roughness={.94} map={texture} wireframe={wire}
        onBeforeCompile={shader.compile} />
    </mesh>
    <OrbitControls ref={controls} enableDamping dampingFactor={.16} minDistance={inspect || sleeveView ? 1.05 : shoulderView || localView ? .7 : .35}
      enablePan={!inspect && !trunkView} minPolarAngle={inspect || trunkView ? Math.PI/2 : 0} maxPolarAngle={inspect || trunkView ? Math.PI/2 : Math.PI}
      // Beyond the fitted inspection distance the torso can occlude the inner arm.
      maxDistance={inspect ? 3.7 : sleeveView ? 6.2 : shoulderView || localView ? 8 : 90} />
  </>
}

const unavailable = <p role="alert">3D unavailable. Check WebGL 2 and reload. The UV editor remains usable.</p>

class ViewerBoundary extends Component<{children: ReactNode}> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? unavailable : this.props.children }
}

function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch { return false }
}

export default function Viewer(props: ViewerProps) {
  const [available, setAvailable] = useState(hasWebGL)
  const output = useRef<HTMLOutputElement>(null)
  const sample = useRef({ start: 0, last: 0, frames: 0, timer: 0, fps: 'Sampling' })
  useEffect(() => {
    const current = sample.current
    return () => clearTimeout(current.timer)
  }, [])
  function report(gl: WebGLRenderer) {
    if (!output.current) return
    const s = sample.current
    const now = performance.now()
    if (now-s.last > 300 || !s.start) {
      s.start = now
      s.frames = 0
      s.fps = 'Sampling'
    } else {
      s.frames++
    }
    if (now-s.start >= 400) {
      s.fps = `${Math.round(1000*s.frames/(now-s.start))} fps`
      s.start = now
      s.frames = 0
    }
    s.last = now
    const { render, memory } = gl.info
    const text = `${props.texture.image.width}×${props.texture.image.height} · ${render.triangles} tris · ${render.calls} calls · DPR ${gl.getPixelRatio().toFixed(2)} · ${memory.textures} tex · ${memory.geometries} geo`
    output.current.textContent = `${text} · ${s.fps}`
    clearTimeout(s.timer)
    s.timer = window.setTimeout(() => {
      if (output.current) output.current.textContent = `${text} · Idle`
    }, 350)
  }
  if (!available) return unavailable
  return <ViewerBoundary>
    <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ fov: 38, near: .02, far: 150 }}
      gl={{ antialias: true, toneMapping: 0 }}>
      <Scene {...props} failed={() => setAvailable(false)} report={report} />
    </Canvas>
    {props.stats && <output ref={output} aria-live="off" />}
  </ViewerBoundary>
}
