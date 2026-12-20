// Node 24: node src/features/tattoo-playground/spike/measureTorso.mjs
import { readFileSync } from 'node:fs'
import { Vector3, Vector4 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { prepareTorso, sections, contour, low, height } from './torsoGeometry.ts'

const bytes = readFileSync(new URL('./body.glb',import.meta.url))
const {scene} = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
const body = scene.getObjectByName('Body').geometry
const torso = prepareTorso(body)
const position = body.attributes.position
const attr = body.attributes.hmTrunk
const heights = [1.001,1.32,2,2.68,3.2,3.6,3.98,4.2,4.399]
const round = n=>Number(n.toFixed(3))
// Integrate the surface arc covered by a 1-unit-wide centered mark. Sample
// interpolated GPU attributes every <= .001 u, including on disconnected limbs.
sections(body,heights).forEach((loops,k)=>{
  const y = heights[k]
  const row = contour(loops.find(loop=>loop.some(p=>p.x<0)&&loop.some(p=>p.x>0)))
  const widths = [0,0,0,0], planar = [0,0]
  let total = 0
  const centers = widths.map((_,i)=>torso.guide(i,(y-low)/height))
  for (let i=0;i<body.index.count;i+=3) {
    const cuts = []
    for (let j=0;j<3;j++) {
      const a = body.index.getX(i+j), b = body.index.getX(i+(j+1)%3)
      const ya = position.getY(a), yb = position.getY(b)
      if ((ya>y)===(yb>y)) continue
      const t = (y-ya)/(yb-ya)
      cuts.push({
        p:new Vector3().fromBufferAttribute(position,a).lerp(new Vector3().fromBufferAttribute(position,b),t),
        uv:new Vector4().fromBufferAttribute(attr,a).lerp(new Vector4().fromBufferAttribute(attr,b),t),
      })
    }
    if (!cuts.length) continue
    const [a,b] = cuts
    const length = a.p.distanceTo(b.p), n = Math.ceil(length*1000)
    for (let j=0;j<n;j++) {
      const f = (j+.5)/n
      const uv = a.uv.clone().lerp(b.uv,f)
      if (uv.w<.999) continue
      total+=length/n
      const u = Math.atan2(uv.y,uv.x)/(2*Math.PI)
      centers.forEach((c,index)=>{
        if (Math.abs(u-c-Math.round(u-c))*uv.z<=.5) widths[index]+=length/n
      })
      const point = a.p.clone().lerp(b.p,f)
      if (Math.abs(point.x)<=.5) planar[Number(point.z>row.center)]+=length/n
    }
  }
  console.log(y,'loops',loops.length,'XZ bounds, center Z, perimeter, mapped',
    [row.right,row.left,row.back,row.front,row.center,row.circumference,total].map(round),
    'back/right/front/left',widths.map(round),'planar X span back/front',planar.map(round))
})
