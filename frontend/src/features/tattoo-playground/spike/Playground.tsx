import { useEffect, useMemo, useState } from 'react'
import { Mesh, type BufferGeometry } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import modelUrl from './body.glb?url'
import AtlasEditor from './AtlasEditor'
import Viewer from './Viewer'
import { localTexture, makeTexture, placement, presets, type Point } from './atlas'
import { midY, span, testMark, tests, torsoFrame } from './projection'
import { armFrame, armMark, armTests, armTexture, full, pattern, perimeter } from './forearm'
import { botanical, torsoMark, torsoTests } from './torso'
import { landmarks, prepareTorso, type Torso } from './torsoGeometry'
import './spike.css'

function coords({ u, v }: Point) {
  return `U ${u.toFixed(4)}   V ${v.toFixed(4)}`
}

function Workspace({ geometry,profile }: { geometry: BufferGeometry; profile:Torso }) {
  const [mapping, setMapping] = useState('uv')
  const planar = mapping === 'plane'
  const cylindrical = mapping === 'arm'
  const torso = mapping==='torso'
  const [facing,face] = useState(3)
  const [trunk,setTrunk] = useState(()=>({index:0,art:torsoMark(profile,0),resolution:1024}))
  const [left,setLeft] = useState(true)
  const arm = useMemo(() => cylindrical ? armFrame(left) : undefined, [cylindrical,left])
  const [native, setNative] = useState(() => ({ index: 0, art: placement(geometry, 0), resolution: 1024 }))
  const [local, setLocal] = useState(() => ({ index: 0, art: testMark(0), resolution: 512 }))
  const [wrap,setWrap] = useState(() => ({ index: 0, art: armMark(0), resolution: 512 }))
  const { index, art, resolution } = torso ? trunk : arm ? wrap : planar ? local : native
  const update = torso ? setTrunk : arm ? setWrap : planar ? setLocal : setNative
  const kind = torso ? torsoTests[index].kind : pattern(wrap.index)
  const tiled = (arm || torso) && full(kind)
  const maxSize = torso ? (kind==='botanical' ? 5.9 : 4.2) : kind==='mark' ? .88 : kind==='band' ? 1 : 1.8
  const front = !!tests[local.index].front
  const frame = useMemo(() => planar ? torsoFrame(geometry, front) : undefined, [geometry, planar, front])
  const [cameraView, setCamera] = useState({ index: 0 })
  const [probe, setProbe] = useState<Point | null>(null)
  const [mode, setMode] = useState('2D')
  const [checker, setChecker] = useState(false)
  const [wire, setWire] = useState(false)
  const [stats, setStats] = useState(false)
  const texture = useMemo(() => kind==='botanical' ? botanical(resolution) : cylindrical || torso ? armTexture(resolution,kind)
    : planar ? localTexture(resolution) : makeTexture(resolution), [resolution, planar, cylindrical, kind,torso])
  const center = useMemo(() => ({ u: .5, v: .5 }), [])

  function choose(i: number) {
    if (torso) {
      const view = torsoTests[i].view
      setTrunk({resolution,index:i,art:torsoMark(profile,i)})
      face(view)
      setCamera({index:view})
      return
    }
    update({ resolution, index: i, art: arm ? armMark(i) : planar ? testMark(i) : placement(geometry, i) })
    setCamera({ index: arm ? (full(pattern(i)) ? 90 : armTests[i].u*360) : planar ? 0 : i })
    setProbe(null)
  }
  return <>
    <div className="hm-bar">
      <label>Mapping
        <select value={mapping} onChange={e => {
          const next = e.target.value
          setMapping(next)
          setCamera({ index: next==='torso' ? facing : next === 'arm' ? 90 : next==='plane' ? 0 : native.index })
          setProbe(null)
        }}>
          <option value="uv">Native UV</option>
          <option value="plane">Planar projection</option>
          <option value="arm">Cylindrical projection</option>
          <option value="torso">Torso 360</option>
        </select>
      </label>
      {arm && <label>Forearm<select value={left?'left':'right'} onChange={e => setLeft(e.target.value==='left')}>
        <option value="left">Left</option><option value="right">Right</option>
      </select></label>}
      <div className={`hm-presets${arm || torso ? ' hm-arm' : ''}`} role="group" aria-label="Placement presets">
        {(torso ? torsoTests : arm ? armTests : planar ? tests : presets).map((p, i) => <button key={p.name} aria-pressed={index === i}
          onClick={() => choose(i)}>{p.name}</button>)}
      </div>
      <label>Texture
        <select value={resolution} onChange={e => update({ index, art, resolution: Number(e.target.value) })}>
          {(planar || arm || torso ? [256, 512, 1024] : [512, 1024, 2048]).map(n => <option key={n} value={n}>{n} × {n}</option>)}
        </select>
      </label>
      {mapping==='uv' && <label><input type="checkbox" checked={checker} onChange={e => setChecker(e.target.checked)} /> Checker</label>}
      <label><input type="checkbox" checked={stats} onChange={e => setStats(e.target.checked)} /> Stats</label>
    </div>
    <div className="hm-tabs">
      {['2D', '3D'].map(m => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
        {m === '2D' ? (arm || torso ? '2D wrap' : planar ? '2D torso' : '2D atlas') : '3D preview'}
      </button>)}
    </div>
    <div className="hm-grid" data-view={mode}>
      <AtlasEditor key={arm || torso ? mapping : frame?.sign ?? 0} cylinder={arm || torso ? kind : undefined}
        torso={torso ? profile : undefined} facing={facing} face={face} plane={frame} geometry={geometry} texture={texture} art={art} checker={checker}
        probe={probe} focus={probe ?? center} move={p => update(old => ({ ...old, art: { ...old.art, ...p } }))} />
      <section className="hm-pane">
        <header><h2>3D · Body</h2>
          <label><input type="checkbox" checked={wire} onChange={e => setWire(e.target.checked)} /> Wire</label>
          <select aria-label="Camera" value={cameraView.index} onChange={e => setCamera({ index: Number(e.target.value) })}>
            <option value="-1">{torso?'Full front':'Front'}</option><option value="-2">{torso?'Full back':'Back'}</option>
            {torso ? landmarks.map((name,i)=><option key={name} value={i}>{name}</option>)
              : arm ? ['Seam','Outer','Side','Inner'].map((name,i) => <option key={name} value={i*90}>{name} · {i*90}°</option>)
              : (planar ? [{ name: 'Torso' }, { name: 'Oblique' }] : presets).map((p,i) => <option key={p.name} value={i}>{p.name}</option>)}
          </select>
          <button onClick={() => setCamera({ index: torso ? facing : arm ? 90 : -1 })}>Reset</button>
        </header>
        <div className="hm-stage">
          <Viewer geometry={geometry} torso={torso} arm={arm} kind={kind} frame={frame} art={art} cameraView={cameraView} texture={texture} pick={setProbe} stats={stats} wire={wire} />
        </div>
        <footer>{torso ? 'Drag to orbit · Torso cameras clip foreground arms · Full views show all surfaces'
          : arm ? 'Drag horizontally to orbit the forearm · Pinch or scroll to zoom'
          : planar ? 'Drag to orbit · Dashed box in 2D marks torso limits · Grazing surfaces clip'
          : probe ? `Surface · ${coords(probe)}` : 'Drag to orbit · Pinch or scroll to zoom · Tap skin to locate UV'}</footer>
      </section>
    </div>
    <div className="hm-adjust">
      <div><strong>{torso ? (tiled?'Full wrap':'Local') : arm ? `${left?'Left':'Right'} · ${tiled?'360°':'Local'}` : 'Test mark'}</strong><small>{torso
        ? `${(art.u*100).toFixed(1)}% · C ≈ ${profile.perimeter(art.v).toFixed(2)} u` : arm
        ? `${Math.round(art.u*360)}° · C ≈ ${perimeter(art.v).toFixed(2)} u` : frame
        ? `X ${(frame.sign*(art.u-.5)*span).toFixed(2)}   Y ${(midY+(art.v-.5)*span).toFixed(2)}` : coords(art)}</small></div>
      <label>{arm || tiled ? 'Height' : 'Size'} <input type="range" min={arm || torso ? 10 : 1} max={arm || torso ? maxSize*100 : planar ? 80 : 30} step=".1" value={art.width*100}
        onChange={e => update({ index, resolution, art: { ...art, width: Number(e.target.value)/100 } })} />
        <span>{arm || torso ? `${art.width.toFixed(2)} u` : planar ? `${(art.width*span).toFixed(2)} u` : `${(art.width*100).toFixed(1)}%`}</span></label>
      <label>{tiled?'Phase':'Rotation'} <input type="range" min="-180" max="180" value={art.angle}
        onChange={e => update({ index, resolution, art: { ...art, angle: Number(e.target.value) } })} />
        <span>{art.angle}°</span></label>
      <button onClick={() => choose(index)}>Reset mark</button>
    </div>
  </>
}

export default function Playground() {
  const [model, setModel] = useState<{geometry:BufferGeometry;profile:Torso}>()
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
      if (body.index?.count !== 26756*3 || body.getAttribute('uv')?.count !== 14517)
        throw new Error('Unexpected HM08 topology')
      setModel({geometry:body,profile:prepareTorso(body)})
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
