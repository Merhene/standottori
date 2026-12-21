import { useEffect, useMemo, useRef, useState } from 'react'
import { Float32BufferAttribute, Mesh, type BufferGeometry, type Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import modelUrl from './body.glb?url'
import AtlasEditor from './AtlasEditor'
import Viewer from './Viewer'
import { artHeight, localTexture, makeTexture, placement, presets, type Artwork, type Point } from './atlas'
import { midY, span, testMark, tests, torsoFrame } from './projection'
import { armFrame, armMark, armTests, armTexture, full, pattern, perimeter, type Pattern } from './forearm'
import { botanical, torsoMark, torsoTests } from './torso'
import { landmarks, prepareTorso, type Torso } from './torsoGeometry'
import { prepareArms, type Arms } from './armGeometry'
import { sleeveMark, sleeveTests, sleeveViews } from './sleeve'
import { shoulderMark, shoulderTests, shoulderTexture } from './shoulder'
import { prepareShoulder, shoulderViews, type Shoulder } from './shoulderGeometry'
import { evalRegions, localArtwork, localTarget, localTests, ratioTests } from './localArtwork'
import LocalChart from './LocalChart'
import { importArtworkFile, releaseImported, textureFromImport, type ImportedArtwork } from './artworkImport'
import { maskFromTexture, validatePlacement, type PlacementReport } from './localValidate'
import { anchorFromHit, applyChart, artworkRadius, buildChart, ensureLocalAttribute, localRegions, localViews, nearestAnchor, prepareLocalMesh, type LocalChart as Chart, type LocalMethod, type SurfaceAnchor } from './localSurface'
import './spike.css'

function coords({ u, v }: Point) {
  return `U ${u.toFixed(4)}   V ${v.toFixed(4)}`
}

type Interact = 'orbit' | 'place' | 'move'

function Workspace({ geometry, profile }: { geometry: BufferGeometry; profile: Torso }) {
  const [mapping, setMapping] = useState('uv')
  const planar = mapping === 'plane'
  const cylindrical = mapping === 'arm'
  const torso = mapping === 'torso'
  const sleeving = mapping === 'sleeve'
  const bridging = mapping === 'shoulder'
  const surfacing = mapping === 'surface'
  const [arms, setArms] = useState<Arms>()
  const [shoulder, setShoulder] = useState<Shoulder>()
  const [facing, face] = useState(3)
  const [trunk, setTrunk] = useState(() => ({ index: 0, art: torsoMark(profile, 0) as Artwork, resolution: 1024 }))
  const [left, setLeft] = useState(true)
  const limb = sleeving && arms ? (left ? arms.left : arms.right) : undefined
  const arm = useMemo(() => cylindrical ? armFrame(left) : undefined, [cylindrical, left])
  const [native, setNative] = useState(() => ({ index: 0, art: placement(geometry, 0) as Artwork, resolution: 1024 }))
  const [local, setLocal] = useState(() => ({ index: 0, art: testMark(0) as Artwork, resolution: 512 }))
  const [wrap, setWrap] = useState(() => ({ index: 0, art: armMark(0) as Artwork, resolution: 512 }))
  const [sleeve, setSleeve] = useState({ index: 0, art: { u: .28, v: .5, width: 3.15, angle: 0 } as Artwork, resolution: 512 })
  const [bridgeArt, setBridgeArt] = useState({ index: 0, art: { u: .5, v: .5, width: .62, angle: 0 } as Artwork, resolution: 512 })
  const [surfaceArt, setSurfaceArt] = useState({ index: 0, art: { u: .5, v: .5, width: localTests[0].size, height: localTests[0].size, angle: 0, opacity: 1, flipX: false, flipY: false } as Artwork, resolution: 1024 })
  const [anchor, setAnchor] = useState<SurfaceAnchor>()
  const [chart, setChart] = useState<Chart>()
  const [method, setMethod] = useState<LocalMethod>('unfold')
  const [interact, setInteract] = useState<Interact>('place')
  const [visualize, setVisualize] = useState(false)
  const [imported, setImported] = useState<ImportedArtwork>()
  const [useImported, setUseImported] = useState(false)
  const [importError, setImportError] = useState('')
  const [aspect, setAspect] = useState(1)
  const [motif, setMotif] = useState<Pattern | null>(null)
  const [report, setReport] = useState<PlacementReport>()
  const [dragging, setDragging] = useState(false)
  const previous = useRef<SurfaceAnchor | undefined>(undefined)
  const fileRef = useRef<HTMLInputElement>(null)
  const importedRef = useRef<ImportedArtwork | undefined>(undefined)
  importedRef.current = imported
  const { index, art, resolution } = surfacing ? surfaceArt : bridging ? bridgeArt : limb ? sleeve : torso ? trunk : arm ? wrap : planar ? local : native
  const update = surfacing ? setSurfaceArt : bridging ? setBridgeArt : limb ? setSleeve : torso ? setTrunk : arm ? setWrap : planar ? setLocal : setNative
  const kind = useImported && imported && (surfacing || sleeving || torso) ? 'imported' : surfacing ? motif ?? localTests[index]?.kind ?? 'mark' : bridging ? shoulderTests[index].kind : limb ? sleeveTests[index].kind : torso ? torsoTests[index].kind : pattern(wrap.index)
  const tiled = (arm || torso || limb) && full(kind)
  const maxSize = limb ? limb.length : torso ? (kind === 'botanical' ? 5.9 : 4.2) : kind === 'mark' ? .88 : kind === 'band' ? 1 : 1.8
  const front = !!tests[local.index].front
  const frame = useMemo(() => planar ? torsoFrame(geometry, front) : undefined, [geometry, planar, front])
  const [cameraView, setCamera] = useState({ index: 0 })
  const [probe, setProbe] = useState<Point | null>(null)
  const [mode, setMode] = useState('3D')
  const [checker, setChecker] = useState(false)
  const [wire, setWire] = useState(false)
  const [stats, setStats] = useState(false)
  const texture = useMemo(() => {
    if (useImported && imported && (surfacing || sleeving || torso)) return textureFromImport(imported, resolution).texture
    if (surfacing) return localArtwork(resolution, kind, visualize, art.width / Math.max(artHeight(art), 1e-6))
    if (bridging) return shoulderTexture(resolution, kind)
    if (kind === 'botanical') return botanical(resolution)
    if (cylindrical || torso || limb) return armTexture(resolution, kind)
    return planar ? localTexture(resolution) : makeTexture(resolution)
  }, [resolution, planar, cylindrical, kind, torso, limb, bridging, surfacing, visualize, useImported, imported, art, sleeving])
  const center = useMemo(() => ({ u: .5, v: .5 }), [])

  function rebuild(next: SurfaceAnchor, width = surfaceArt.art.width, height = artHeight(surfaceArt.art), angle = surfaceArt.art.angle) {
    const mesh = prepareLocalMesh(geometry)
    const built = buildChart(mesh, next, artworkRadius(width, height), method, { width, height, angle })
    applyChart(geometry, mesh, built)
    return built
  }

  useEffect(() => {
    if (!surfacing || !anchor) return
    setChart(rebuild(anchor, art.width, artHeight(art), art.angle))
  }, [surfacing, geometry, anchor, art, method])

  useEffect(() => {
    if (!surfacing || !chart || dragging) return
    const id = window.setTimeout(() => {
      setReport(validatePlacement(geometry, chart, surfaceArt.art, maskFromTexture(texture)))
    }, 90)
    return () => window.clearTimeout(id)
  }, [surfacing, chart, dragging, geometry, surfaceArt.art, texture])

  useEffect(() => () => releaseImported(importedRef.current), [])

  function placeAt(next: SurfaceAnchor, i = index) {
    previous.current = next
    setAnchor(next)
    setSurfaceArt(old => ({ ...old, index: i, art: { ...old.art, u: .5, v: .5 } }))
  }

  function moveTo(face: number, point: Vector3) {
    const prev = previous.current
    const next = anchorFromHit(geometry, face, point, prev)
    if (prev && next.point.distanceTo(prev.point) > 0.86) return
    previous.current = next
    setDragging(true)
    setAnchor(next)
  }

  async function onFile(file?: File) {
    if (!file) return
    setImportError('')
    try {
      const next = await importArtworkFile(file)
      releaseImported(imported)
      setImported(next)
      setUseImported(true)
      const nextAspect = next.height / next.width
      setAspect(nextAspect)
      setSurfaceArt(old => ({ ...old, art: { ...old.art, height: old.art.width * nextAspect } }))
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'The image could not be imported.')
    }
  }

  function choose(i: number) {
    if (surfacing) {
      const next = nearestAnchor(geometry, localTarget(i))
      placeAt(next, i)
      const size = localTests[i].size
      setMotif(null)
      setAspect(1)
      setSurfaceArt(old => ({ resolution, index: i, art: { u: .5, v: .5, width: size, height: size, angle: 0, opacity: old.art.opacity ?? 1, flipX: false, flipY: false } }))
      setCamera({ index: localTests[i].view })
      return
    }
    if (bridging && shoulder) {
      setBridgeArt({ resolution, index: i, art: shoulderMark(shoulder, i) })
      setCamera({ index: shoulderTests[i].view })
      return
    }
    if (limb) {
      setSleeve({ resolution, index: i, art: sleeveMark(limb, i) })
      setCamera({ index: i === 3 ? 6 : i === 1 || i === 6 ? 2 : i === 2 ? 0 : 5 })
      return
    }
    if (torso) {
      const view = torsoTests[i].view
      setTrunk({ resolution, index: i, art: torsoMark(profile, i) })
      face(view)
      setCamera({ index: view })
      return
    }
    update({ resolution, index: i, art: arm ? armMark(i) : planar ? testMark(i) : placement(geometry, i) })
    setCamera({ index: arm ? (full(pattern(i)) ? 90 : armTests[i].u * 360) : planar ? 0 : i })
    setProbe(null)
  }

  function placeRegion(i: number) {
    const target = evalRegions[i]
    const next = nearestAnchor(geometry, localRegions[target.region], previous.current)
    previous.current = next
    setAnchor(next)
    setSurfaceArt(old => ({ ...old, art: { ...old.art, width: target.size, height: target.size * aspect, u: .5, v: .5 } }))
    setCamera({ index: 5 })
  }

  function placeRatio(i: number) {
    const test = ratioTests[i]
    const nextAspect = 1 / test.ratio
    setAspect(nextAspect)
    setUseImported(false)
    setMotif(test.name === 'Elongated botanical' ? 'botanical' : 'ratio')
    setSurfaceArt(old => ({
      ...old,
      art: { ...old.art, width: test.size, height: test.size * nextAspect, angle: 0 },
    }))
  }

  const liveArt: Artwork = surfacing || ((sleeving || torso) && useImported && imported)
    ? { ...art, height: artHeight(art), opacity: surfaceArt.art.opacity ?? 1, flipX: !!surfaceArt.art.flipX, flipY: !!surfaceArt.art.flipY }
    : art

  return <>
    <div className="hm-bar">
      <label>Mapping
        <select value={mapping} onChange={e => {
          const next = e.target.value
          setMapping(next)
          if (next === 'sleeve' && !arms) {
            const prepared = prepareArms(geometry)
            setArms(prepared)
            setSleeve({ resolution: 512, index: 0, art: sleeveMark(prepared.left, 0) })
          }
          if (next === 'shoulder') {
            const prepared = arms ?? prepareArms(geometry)
            if (!arms) setArms(prepared)
            const preparedShoulder = shoulder ?? prepareShoulder(geometry)
            setShoulder(preparedShoulder)
            geometry.computeBoundingSphere()
            setBridgeArt({ resolution: 512, index: 0, art: shoulderMark(preparedShoulder, 0) })
          }
          if (next === 'surface') {
            ensureLocalAttribute(geometry)
            prepareLocalMesh(geometry)
            const start = nearestAnchor(geometry, localTarget(0))
            previous.current = start
            setAnchor(start)
            setSurfaceArt(old => ({ resolution: old.resolution, index: 0, art: { ...old.art, u: .5, v: .5, width: useImported ? old.art.width : localTests[0].size, height: useImported ? old.art.width * aspect : localTests[0].size, angle: old.art.angle } }))
            setMethod('unfold')
            setInteract('place')
          }
          setCamera({ index: next === 'surface' || next === 'shoulder' || next === 'sleeve' ? 0 : next === 'torso' ? facing : next === 'arm' ? 90 : next === 'plane' ? 0 : native.index })
          setProbe(null)
          if (next === 'sleeve') face(0)
        }}>
          <option value="uv">Native UV</option>
          <option value="plane">Planar projection</option>
          <option value="arm">Cylindrical projection</option>
          <option value="torso">Torso 360</option>
          <option value="sleeve">Full Arm</option>
          <option value="shoulder">Shoulder Bridge</option>
          <option value="surface">Local Surface</option>
        </select>
      </label>
      {surfacing && <>
        <div className="hm-modes" role="group" aria-label="Interaction mode">
          {(['orbit', 'place', 'move'] as const).map(item => (
            <button key={item} aria-pressed={interact === item} onClick={() => setInteract(item)}>
              {item === 'orbit' ? 'Orbit' : item === 'place' ? 'Place' : 'Move'}
            </button>
          ))}
        </div>
        <label>Chart<select value={method} onChange={e => setMethod(e.target.value as LocalMethod)}>
          <option value="unfold">Local unfold</option>
          <option value="plane">Tangent plane</option>
        </select></label>
        <label><input type="checkbox" checked={visualize} onChange={e => setVisualize(e.target.checked)} /> Local mapping visualization</label>
      </>}
      <div className="hm-import">
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" hidden
          onChange={e => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
        <button type="button" onClick={() => fileRef.current?.click()}>{imported ? 'Replace image' : 'Import artwork'}</button>
        {imported && <button type="button" onClick={() => { releaseImported(imported); setImported(undefined); setUseImported(false); setAspect(1) }}>Remove artwork</button>}
        {imported && (sleeving || torso || surfacing) && <label><input type="checkbox" checked={useImported} onChange={e => setUseImported(e.target.checked)} /> Use imported artwork</label>}
      </div>
      {importError && <p className="hm-error" role="alert">{importError}</p>}
      {(arm || sleeving) && <label>Arm<select value={left ? 'left' : 'right'} onChange={e => setLeft(e.target.value === 'left')}>
        <option value="left">Left</option><option value="right">Right</option>
      </select></label>}
      <div className={`hm-presets${arm || torso || sleeving || bridging || surfacing ? ' hm-arm' : ''}`} role="group" aria-label="Placement presets">
        {(surfacing ? localTests : bridging ? shoulderTests : sleeving ? sleeveTests : torso ? torsoTests : arm ? armTests : planar ? tests : presets).map((p, i) => <button key={p.name} aria-pressed={index === i}
          onClick={() => choose(i)}>{p.name}</button>)}
      </div>
      {surfacing && <div className="hm-presets hm-arm" role="group" aria-label="Evaluation regions">
        {evalRegions.map((p, i) => <button key={p.name} onClick={() => placeRegion(i)}>{p.name}</button>)}
      </div>}
      {surfacing && <div className="hm-presets hm-arm" role="group" aria-label="Aspect ratio references">
        {ratioTests.map((p, i) => <button key={p.name} onClick={() => placeRatio(i)}>{p.name}</button>)}
      </div>}
      <label>Texture
        <select value={resolution} onChange={e => update({ index, art, resolution: Number(e.target.value) })}>
          {(planar || arm || torso || sleeving || bridging || surfacing ? [512, 1024, 2048] : [512, 1024, 2048]).map(n => <option key={n} value={n}>{n} px</option>)}
        </select>
      </label>
      {mapping === 'uv' && <label><input type="checkbox" checked={checker} onChange={e => setChecker(e.target.checked)} /> Checker</label>}
      <label><input type="checkbox" checked={stats} onChange={e => setStats(e.target.checked)} /> Stats</label>
    </div>
    {surfacing && report && <div className="hm-status" data-level={report.status} role="status">
      <strong>{report.status}</strong>
      <span>{report.reasons[0]}</span>
      <small>Chart {report.chart.inverted} inv / {report.chart.overlapping} ov · Footprint {report.footprint.inverted} inv / {report.footprint.overlapping} ov · Ink {report.ink.triangles} tris · coverage {(report.coverage * 100).toFixed(1)}% · ink {(report.inkCoverage * 100).toFixed(1)}% · {report.ms.toFixed(1)} ms</small>
      {report.discrepancy.map(item => <small key={item}>{item}</small>)}
      {report.reasons.slice(1).map(item => <small key={item}>{item}</small>)}
    </div>}
    <div className="hm-tabs">
      {['2D', '3D'].map(m => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
        {m === '2D' ? (surfacing ? '2D local chart' : bridging ? '2D shoulder' : arm || torso || sleeving ? '2D wrap' : planar ? '2D torso' : '2D atlas') : '3D preview'}
      </button>)}
    </div>
    <div className="hm-grid" data-view={mode}>
      {surfacing ? <LocalChart chart={chart} texture={texture} art={liveArt} /> : <AtlasEditor key={bridging ? mapping : limb ? `${mapping}-${left}` : arm || torso ? mapping : frame?.sign ?? 0} cylinder={arm || torso || limb ? kind : undefined}
        torso={torso ? profile : undefined} sleeve={limb} shoulder={bridging ? shoulder : undefined} facing={facing} face={face} plane={frame} geometry={geometry} texture={texture} art={liveArt} checker={checker}
        probe={probe} focus={probe ?? center} move={p => update(old => ({ ...old, art: { ...old.art, ...p } as Artwork }))} />}
      <section className="hm-pane">
        <header><h2>3D · Body</h2>
          <label><input type="checkbox" checked={wire} onChange={e => setWire(e.target.checked)} /> Wire</label>
          <select aria-label="Camera" value={cameraView.index} onChange={e => setCamera({ index: Number(e.target.value) })}>
            <option value="-1">{torso || sleeving || bridging || surfacing ? 'Full front' : 'Front'}</option><option value="-2">{torso || sleeving || bridging || surfacing ? 'Full back' : 'Back'}</option>
            {surfacing ? localViews.map((name, i) => <option key={name} value={i}>{name}</option>)
              : bridging ? shoulderViews.map((name, i) => <option key={name} value={i}>{name}</option>)
              : sleeving ? sleeveViews.map((name, i) => <option key={name} value={i}>{name}</option>)
              : torso ? landmarks.map((name, i) => <option key={name} value={i}>{name}</option>)
              : arm ? ['Seam', 'Outer', 'Side', 'Inner'].map((name, i) => <option key={name} value={i * 90}>{name} · {i * 90}°</option>)
              : (planar ? [{ name: 'Torso' }, { name: 'Oblique' }] : presets).map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
          </select>
          <button onClick={() => setCamera({ index: torso ? facing : arm ? 90 : sleeving || bridging || surfacing ? 0 : -1 })}>Reset</button>
        </header>
        <div className="hm-stage">
          <Viewer geometry={geometry} torso={torso} arm={arm} limb={limb} bridge={bridging} local={surfacing} placing={interact === 'place'} interact={surfacing ? interact : 'orbit'} chart={chart} localAnchor={anchor} left={left} kind={kind} frame={frame} art={liveArt} cameraView={cameraView} texture={texture} pick={setProbe} pickSurface={(faceIndex: number, point: Vector3) => placeAt(anchorFromHit(geometry, faceIndex, point, previous.current))} onMove={moveTo} onMoveEnd={() => setDragging(false)} stats={stats} wire={wire} />
        </div>
        <footer>{surfacing ? (interact === 'place' ? 'Place · Click or tap skin to put the artwork on the mannequin · Drag still orbits'
          : interact === 'move' ? 'Move · Drag the artwork across nearby skin · Leaving the body keeps the last valid placement'
          : 'Orbit · Inspect without changing placement')
          : bridging ? 'Drag to orbit · Shoulder cameras keep the transition visible · Full views show the complete mannequin'
          : sleeving ? 'Drag to orbit · Full views show the complete mannequin'
          : torso ? 'Drag to orbit · Torso cameras clip foreground arms · Full views show all surfaces'
          : arm ? 'Drag horizontally to orbit the forearm · Pinch or scroll to zoom'
          : planar ? 'Drag to orbit · Dashed box in 2D marks torso limits · Grazing surfaces clip'
          : probe ? `Surface · ${coords(probe)}` : 'Drag to orbit · Pinch or scroll to zoom · Tap skin to locate UV'}</footer>
      </section>
    </div>
    <div className="hm-adjust">
      <div><strong>{surfacing ? `Local Surface · ${method === 'plane' ? 'Tangent plane' : 'Unfold'}` : bridging ? 'Left shoulder · Local chart' : limb ? `${left ? 'Left' : 'Right'} · ${tiled ? '360°' : 'Local'}` : torso ? (tiled ? 'Full wrap' : 'Local') : arm ? `${left ? 'Left' : 'Right'} · ${tiled ? '360°' : 'Local'}` : 'Test mark'}</strong><small>{surfacing
        ? `${anchor ? `P ${anchor.point.x.toFixed(2)} ${anchor.point.y.toFixed(2)} ${anchor.point.z.toFixed(2)}` : 'No anchor'}   ${chart ? `${chart.triangles.length} tris · ${chart.ms.toFixed(1)} ms` : ''}${imported ? `   ${imported.name} ${imported.width}×${imported.height}` : ''}` : bridging
        ? `U ${art.u.toFixed(3)}   V ${art.v.toFixed(3)}` : limb
        ? `${(art.u * 100).toFixed(1)}% · C ≈ ${limb.perimeter(art.v).toFixed(2)} u` : torso
        ? `${(art.u * 100).toFixed(1)}% · C ≈ ${profile.perimeter(art.v).toFixed(2)} u` : arm
        ? `${Math.round(art.u * 360)}° · C ≈ ${perimeter(art.v).toFixed(2)} u` : frame
        ? `X ${(frame.sign * (art.u - .5) * span).toFixed(2)}   Y ${(midY + (art.v - .5) * span).toFixed(2)}` : coords(art)}</small></div>
      <label>{arm || tiled || limb ? 'Height' : 'Size'} <input type="range" min={surfacing ? 18 : arm || torso || limb ? 10 : 1} max={surfacing ? 180 : bridging ? 120 : arm || torso || limb ? maxSize * 100 : planar ? 80 : 30} step=".1" value={art.width * 100}
        onChange={e => {
          const width = Number(e.target.value) / 100
          if (surfacing) setSurfaceArt(old => ({ ...old, art: { ...old.art, width, height: width * aspect } }))
          else update({ index, resolution, art: { ...art, width } })
        }} />
        <span>{surfacing || arm || torso || limb ? `${art.width.toFixed(2)} u` : bridging ? `${art.width.toFixed(2)} chart` : planar ? `${(art.width * span).toFixed(2)} u` : `${(art.width * 100).toFixed(1)}%`}</span></label>
      <label>{tiled ? 'Phase' : 'Rotation'} <input type="range" min="-180" max="180" value={art.angle}
        onChange={e => surfacing ? setSurfaceArt(old => ({ ...old, art: { ...old.art, angle: Number(e.target.value) } })) : update({ index, resolution, art: { ...art, angle: Number(e.target.value) } })} />
        <span>{art.angle}°</span></label>
      {surfacing && <>
        <label>Opacity <input type="range" min="10" max="100" value={Math.round((surfaceArt.art.opacity ?? 1) * 100)}
          onChange={e => setSurfaceArt(old => ({ ...old, art: { ...old.art, opacity: Number(e.target.value) / 100 } }))} />
          <span>{Math.round((surfaceArt.art.opacity ?? 1) * 100)}%</span></label>
        <div className="hm-modes">
          <button aria-pressed={!!surfaceArt.art.flipX} onClick={() => setSurfaceArt(old => ({ ...old, art: { ...old.art, flipX: !old.art.flipX } }))}>Flip H</button>
          <button aria-pressed={!!surfaceArt.art.flipY} onClick={() => setSurfaceArt(old => ({ ...old, art: { ...old.art, flipY: !old.art.flipY } }))}>Flip V</button>
        </div>
      </>}
      <button onClick={() => choose(index)}>{surfacing ? 'Reset placement' : 'Reset mark'}</button>
    </div>
  </>
}

export default function Playground() {
  const [model, setModel] = useState<{ geometry: BufferGeometry; profile: Torso }>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let owned: BufferGeometry | undefined
    async function load() {
      const res = await fetch(modelUrl, { signal: controller.signal })
      if (!res.ok) throw new Error('Model download failed')
      const { scene } = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '')
      const mesh = scene.getObjectByName('Body')
      if (!(mesh instanceof Mesh)) throw new Error('Body missing')
      mesh.material.dispose()
      const body: BufferGeometry = mesh.geometry
      if (controller.signal.aborted) return body.dispose()
      owned = body
      if (body.index?.count !== 26756 * 3 || body.getAttribute('uv')?.count !== 14517)
        throw new Error('Unexpected HM08 topology')
      body.setAttribute('hmBridge', new Float32BufferAttribute(new Float32Array(body.getAttribute('position').count * 4), 4))
      body.setAttribute('hmLocal', new Float32BufferAttribute(new Float32Array(body.getAttribute('position').count * 4), 4))
      setModel({ geometry: body, profile: prepareTorso(body) })
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => { controller.abort(); owned?.dispose() }
  }, [])

  return <main className="hm-lab">
    <h1>Tattoo Playground <span>HM08 / Mapping lab</span></h1>
    {failed ? <p role="alert">Could not load the HM08 body. Check the model file and reload.</p>
      : model ? <Workspace {...model} /> : <p role="status">Loading HM08…</p>}
  </main>
}
