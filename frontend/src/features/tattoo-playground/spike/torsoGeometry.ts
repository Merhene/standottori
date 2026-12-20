import { Float32BufferAttribute, Vector2, type BufferGeometry } from 'three'

export const low = 1
export const high = 4.4
export const height = high-low
export const landmarks = ['Back','Right flank','Front','Left flank']
export const waist = (2.68-low)/height
export const hips = (1.32-low)/height

// Weld by position, not GPU index: coincident native UV boundaries split the GLB.
export function sections(body: BufferGeometry, heights: number[]) {
  const p = body.getAttribute('position')
  const idx = body.index!
  const welded = new Map<string,number>()
  const ids = Array.from({length:p.count}, (_,i) => {
    const key = `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`
    if (!welded.has(key)) welded.set(key,i)
    return welded.get(key)!
  })
  return heights.map(y => {
    const nodes = new Map<number,Vector2>()
    const edges = new Map<number,number[]>()
    for (let i=0;i<idx.count;i+=3) {
      const hits: number[] = []
      for (let j=0;j<3;j++) {
        const a = ids[idx.getX(i+j)], b = ids[idx.getX(i+(j+1)%3)]
        const ya = p.getY(a), yb = p.getY(b)
        if ((ya>y)===(yb>y)) continue
        const key = Math.min(a,b)*p.count+Math.max(a,b)
        if (!nodes.has(key)) {
          const t = (y-ya)/(yb-ya)
          nodes.set(key,new Vector2(p.getX(a),p.getZ(a)).lerp(new Vector2(p.getX(b),p.getZ(b)),t))
          edges.set(key,[])
        }
        hits.push(key)
      }
      if (hits.length) {
        const [a,b] = hits
        edges.get(a)!.push(b)
        edges.get(b)!.push(a)
      }
    }
    const loops: Vector2[][] = []
    for (const start of nodes.keys()) {
      const loop: Vector2[] = []
      let current = start
      do {
        loop.push(nodes.get(current)!)
        nodes.delete(current)
        const neighbors = edges.get(current)!
        if (neighbors.length!==2) throw new Error('Non-manifold HM08 contour')
        current = neighbors.find(k=>nodes.has(k)) ?? start
      } while (current!==start)
      loops.push(loop)
    }
    return loops
  })
}

// Bake periodic coordinates once. Interpolate unit vectors, never scalar turns
// across 0/1. The same position gets identical coordinates on both UV islands.
export function prepareTorso(body: BufferGeometry) {
  const count = 68
  const rows = sections(body,Array.from({length:count+1},(_,i)=>low+i*height/count+1e-6))
    .map(loops=>{
      const central = loops.filter(loop=>loop.some(p=>p.x<0) && loop.some(p=>p.x>0))
      if (central.length!==1) throw new Error('Expected one isolated HM08 trunk')
      const row = contour(central[0])
      if (row.left>1.8 || row.right< -1.8) throw new Error('Joined arm contour')
      return row
    })
  function sample(v:number) {
    const f = Math.max(0,Math.min(1,v))*count
    const i = Math.min(count-1,Math.floor(f))
    return { a:rows[i], b:rows[i+1], t:f-i }
  }
  function perimeter(v:number) {
    const {a,b,t} = sample(v)
    return a.circumference*(1-t)+b.circumference*t
  }
  function guide(index:number,v:number) {
    const {a,b,t} = sample(v)
    return a.landmarks[index]*(1-t)+b.landmarks[index]*t
  }
  const positions = body.getAttribute('position')
  const attr = new Float32BufferAttribute(new Float32Array(positions.count*4),4)
  for (let i=0;i<positions.count;i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
    if (y<low-.45 || y>high+.45) continue
    const v = (y-low)/height
    const {a,b,t} = sample(v)
    const start = a.project(x,z), end = b.project(x,z)
    if (Math.min(start.error,end.error)>.32**2) continue
    const delta = end.u-start.u
    const angle = 2*Math.PI*(start.u+t*(delta-Math.round(delta)))
    attr.setXYZW(i,Math.cos(angle),Math.sin(angle),perimeter(v),1)
  }
  body.setAttribute('hmTrunk',attr)
  return {perimeter,guide}
}
export type Torso = ReturnType<typeof prepareTorso>

// XZ outline. Start at the posterior sagittal intersection, moving toward
// anatomical right (-X), so a right-pointing arrow reads correctly from behind.
export function contour(points: Vector2[]) {
  const bounds = (axis: 'x'|'y') => {
    const values = points.map(p=>p[axis])
    return [Math.min(...values),Math.max(...values)]
  }
  const [right,left] = bounds('x'), [back,front] = bounds('y')
  const distance = [0]
  points.forEach((p,i)=>distance.push(distance[i]+p.distanceTo(points[(i+1)%points.length])))
  const circumference = distance[points.length]
  function nearest(x: number,z: number) {
    let error = Infinity, arc = 0
    points.forEach((a,i)=>{
      const b = points[(i+1)%points.length], dx = b.x-a.x, dz = b.y-a.y
      const t = Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.y)*dz)/(dx*dx+dz*dz || 1)))
      const d = (x-a.x-t*dx)**2+(z-a.y-t*dz)**2
      if (d<error) {
        error=d
        arc=distance[i]+t*(distance[i+1]-distance[i])
      }
    })
    return {arc,error}
  }
  const center = (front+back)/2
  const crossing = (axis: 'x'|'y', value: number) => {
    const hits: {arc:number;other:number}[] = []
    points.forEach((a,i)=>{
      const b = points[(i+1)%points.length]
      if ((a[axis]>value)===(b[axis]>value)) return
      const t = (value-a[axis])/(b[axis]-a[axis])
      const other = axis==='x'?'y':'x'
      hits.push({arc:distance[i]+t*(distance[i+1]-distance[i]),other:a[other]+t*(b[other]-a[other])})
    })
    if (hits.length!==2) throw new Error('Ambiguous torso landmarks')
    return hits.sort((a,b)=>a.other-b.other)
  }
  const [spine,sternum] = crossing('x',0)
  const [r,l] = crossing('y',center)
  const forward = ((r.arc-spine.arc)/circumference+1)%1<.5 ? 1 : -1
  const turn = (arc:number) => (1+forward*(arc-spine.arc)/circumference)%1
  return { right,left,back,front,center,circumference, landmarks:[0,turn(r.arc),turn(sternum.arc),turn(l.arc)],
    project(x:number,z:number) {
      const {arc,error} = nearest(x,z)
      return {u:turn(arc),error}
    } }
}
