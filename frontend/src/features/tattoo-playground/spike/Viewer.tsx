import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { PerspectiveCamera, Vector3, type BufferGeometry, type CanvasTexture, type WebGLRenderer } from 'three'
import { presets, type Artwork, type Point } from './atlas'
import { midY, projectionShader, type Frame } from './projection'
import { length, type Arm, type Pattern } from './forearm'
import { height,low } from './torsoGeometry'

interface ViewerProps {
  geometry: BufferGeometry
  texture: CanvasTexture
  frame?: Frame
  arm?: Arm
  torso: boolean
  kind: Pattern
  art: Artwork
  cameraView: { index: number }
  pick: (uv: Point) => void
  stats: boolean
  wire: boolean
}

function Scene({ geometry, texture, cameraView, pick, wire, failed, report, frame, art, arm, kind, torso }: ViewerProps & {
  failed: () => void
  report: (renderer: WebGLRenderer) => void
}) {
  const { camera, size, gl, invalidate } = useThree()
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null)
  const shader = useMemo(projectionShader, [])
  useLayoutEffect(() => {
    shader.update(frame, art, arm, kind, torso)
    invalidate()
  }, [shader, frame, art, invalidate, arm, kind, torso])
  const inspect = !!arm && cameraView.index >= 0
  const trunkView = torso && cameraView.index>=0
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
  }, [camera, cameraView, geometry, size.width, size.height, invalidate, frame, arm, inspect, trunkView])

  // CanvasTexture contents can change without its identity changing.
  useEffect(() => { invalidate() })
  return <>
    <color attach="background" args={['#dfe1e4']} />
    <hemisphereLight intensity={1.45} groundColor="#a8adb6" />
    <directionalLight position={[4, 8, 6]} intensity={1.65} />
    <directionalLight position={[-3, 4, -5]} intensity={1.2} />
    <mesh geometry={geometry} onAfterRender={report}
      onClick={e => {
        if (torso || arm || frame || e.delta > 4 || !e.uv) return
        e.stopPropagation()
        pick({ u: e.uv.x, v: 1-e.uv.y })
      }}>
      <meshStandardMaterial color="#aeafb2" roughness={.94} map={texture} wireframe={wire}
        onBeforeCompile={shader.compile} />
    </mesh>
    <OrbitControls ref={controls} enableDamping dampingFactor={.16} minDistance={inspect ? 1.25 : .35}
      enablePan={!inspect && !trunkView} minPolarAngle={inspect || trunkView ? Math.PI/2 : 0} maxPolarAngle={inspect || trunkView ? Math.PI/2 : Math.PI}
      // Beyond the fitted inspection distance the torso can occlude the inner arm.
      maxDistance={inspect ? 3.7 : 90} />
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
    const text = `${props.texture.image.width}² · ${render.triangles} tris · ${render.calls} calls · DPR ${gl.getPixelRatio().toFixed(2)} · ${memory.textures} tex · ${memory.geometries} geo`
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
