import { RepeatWrapping, Vector3 } from 'three'
import { artHeight, localTexture, makeTexture, type Artwork } from './atlas'

// HM08 Body: perimeter-weighted centers of transverse triangle cuts. +X is
// anatomical left. Stop before the palm flare and proximal elbow bend.
// Cuts at 0.1-unit intervals from (4.16,2.49,1.64) along (-1.14,1.07,-1.48).
// Representative min/max radii: wrist .176/.240, mid .276/.320, proximal .304/.381.
const wrist = new Vector3(4.190, 2.491, 1.618)
const elbow = new Vector3(3.236, 3.399, .390)
export const length = wrist.distanceTo(elbow)
export const sheet = 2.6
// Every third cut, wrist -> elbow. Interpolated identically in the shader.
export const profile = [1.301, 1.493, 1.696, 1.880, 2.044, 2.192, 2.192]
export function perimeter(v: number) {
  const t = Math.min(1, Math.max(0, v)) * (profile.length-1)
  const i = Math.min(Math.floor(t), profile.length-2)
  return profile[i] + (profile[i+1]-profile[i])*(t-i)
}

export function armFrame(left: boolean) {
  const mirror = new Vector3(left ? 1 : -1, 1, 1)
  const origin = wrist.clone().multiply(mirror)
  const up = elbow.clone().multiply(mirror).sub(origin).normalize()
  // Project the outer landmark normal (GPU vertex 11112) onto the radial plane.
  const outer = new Vector3(.3005,.8003,.5189).multiply(mirror).projectOnPlane(up).normalize()
  const right = up.clone().cross(outer)
  return { origin, up, outer, right }
}
export type Arm = ReturnType<typeof armFrame>
export const wrap = (u: number) => u-Math.floor(u)
export const armTests = [
  { name: 'Outer', u: .25, v: .5, size: .52 },
  { name: 'Inner', u: .75, v: .5, size: .52 },
  { name: 'Wrap seam', u: 0, v: .5, size: .54 },
  { name: 'Armband', u: .5, v: .5, size: .38 },
  { name: 'Wrist', u: .25, v: .16, size: .44 },
  { name: 'Elbow', u: .25, v: .84, size: .44 },
  { name: 'Longitudinal', u: .25, v: .5, size: 1.64 },
  { name: 'Grid', u: .5, v: .5, size: 1.76 },
]
export function armMark(i: number): Artwork {
  const {u,v,size} = armTests[i]
  return { u, v, width: size, angle: 0 }
}
export function pattern(i: number) {
  return i === 3 ? 'band' : i === 7 ? 'grid' : i === 6 ? 'vine' : 'mark'
}
export type Pattern = ReturnType<typeof pattern> | 'botanical' | 'sleeve' | 'spiral' | 'line' | 'scapula' | 'emblem' | 'cross' | 'diag' | 'type' | 'thin' | 'imported' | 'ratio'
export const full = (kind: Pattern) => kind === 'band' || kind === 'grid' || kind === 'spiral'
export function armTexture(size: number, kind: Pattern) {
  if (kind === 'mark') return localTexture(size)
  const texture = makeTexture(size)
  texture.anisotropy = 4
  if (full(kind)) texture.wrapS = RepeatWrapping
  const ctx: CanvasRenderingContext2D = texture.image.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0,0,size,size)
  ctx.scale(size/800,size/800)
  ctx.strokeStyle = '#19181c'
  ctx.fillStyle = '#bd163b'
  ctx.lineWidth = 6
  if (kind === 'band') {
    for (const y of [70,675]) ctx.fillRect(0,y,800,55)
    for (let x=0; x<800; x+=100) {
      ctx.save()
      ctx.translate(x,0)
      ctx.scale(1,5)
      ctx.fillStyle = '#19181c'
      ctx.fill(new Path2D('M10 40 L48 40 90 80 48 120 10 120 52 80Z'))
      ctx.restore()
    }
  } else if (kind === 'spiral') {
    ctx.lineWidth = 18
    ctx.beginPath()
    ctx.moveTo(-40,80)
    for (let x=-40;x<=840;x+=20) ctx.lineTo(x, 120+x*.72)
    ctx.stroke()
    ctx.strokeStyle = '#bd163b'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(-40,96)
    for (let x=-40;x<=840;x+=20) ctx.lineTo(x, 136+x*.72)
    ctx.stroke()
  } else if (kind === 'line') {
    ctx.fillRect(395,20,10,760)
    for (let y=80; y<760; y+=120) {
      ctx.fillRect(370,y,60,8)
    }
  } else if (kind === 'sleeve') {
    ctx.lineCap = 'round'
    ctx.fillStyle = ctx.strokeStyle = '#101010'
    ctx.lineWidth = 7
    ctx.stroke(new Path2D('M430 40 C360 180 490 300 400 430 S310 620 390 760'))
    ctx.lineWidth = 3
    ctx.stroke(new Path2D('M418 70 C390 200 470 320 392 450'))
    for (const [x,y,angle,len] of [
      [390,120,-40,70],[455,190,50,78],[360,280,-55,82],[430,360,42,74],
      [345,470,-48,70],[410,540,38,66],[370,640,-35,60],[400,710,30,52],
    ] as const) {
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(angle*Math.PI/180)
      ctx.scale(len/90,len/90)
      ctx.lineWidth = 3
      ctx.fill(new Path2D('M0 0 Q28 -22 70 -8 Q48 18 0 0'))
      ctx.restore()
    }
  } else if (kind === 'grid') {
    for (let y=0; y<800; y+=100) for (let x=0; x<800; x+=100) {
      ctx.strokeRect(x,y,100,100)
      ctx.beginPath()
      ctx.arc(x+50,y+50,31,0,2*Math.PI)
      ctx.fill()
    }
  } else {
    ctx.fillRect(395,20,10,760)
    for (let y=70; y<760; y+=94) {
      ctx.save()
      ctx.translate(400,y)
      ctx.stroke(new Path2D('M0 -46 L62 0 0 46 -62 0Z'))
      ctx.fill(new Path2D('M0 -25 L33 0 0 19 -33 0Z'))
      ctx.restore()
    }
  }
  return texture
}

export function drawSheet(ctx: CanvasRenderingContext2D, scale: number) {
  const edge = (u: number, v: number) => [.5+(u-.5)*perimeter(v)/sheet,.5+(.5-v)*length/sheet] as const
  ctx.fillStyle = '#fafbfc'
  ctx.strokeStyle = '#536879'
  ctx.lineWidth = 1.5/scale
  ctx.beginPath()
  for (let i=0;i<=6;i++) ctx.lineTo(...edge(0,i/6))
  for (let i=6;i>=0;i--) ctx.lineTo(...edge(1,i/6))
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#273643'
  ctx.font = `600 ${13/scale}px system-ui`
  ctx.fillText('ELBOW',.5,.075)
  ctx.fillText('WRIST',.5,.95)
  ctx.setLineDash([4/scale,5/scale])
  ctx.lineWidth = 1/scale
  for (const [i,label] of ['0°','Outer','Inner','360°'].entries()) {
    const u = [0,.25,.75,1][i]
    ctx.fillText(label,edge(u,1)[0],.13)
    if (i===0 || i===3) continue
    ctx.beginPath()
    for (let j=0;j<=6;j++) ctx.lineTo(...edge(u,j/6))
    ctx.stroke()
  }
}

// Rasterize one logical stamp in horizontal strips at the section's circumference.
// Clip on physical pixel boundaries to avoid hairlines between adjacent rows.
export const forearmSurface = {sheet,length,perimeter}
export function drawWrap(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, art: Artwork, kind: Pattern,
  surface = forearmSurface) {
  const {sheet,length,perimeter} = surface
  const ghost = surface!==forearmSurface
  const t = ctx.getTransform()
  const mid = t.f+t.a*.5
  const px = t.a/sheet
  const h = px*length
  const end = ghost ? ctx.canvas.height : Math.min(ctx.canvas.height,Math.round(mid+h/2))
  const repeat = full(kind)
  const angle = art.angle*Math.PI/180
  const size = art.width*px
  const sizeH = artHeight(art)*px
  const center = repeat ? wrap(art.u+art.angle/360) : art.u
  const centerY = mid+(.5-art.v)*h
  const extent = Math.max(size, sizeH)*(repeat ? .5 : Math.SQRT1_2)
  ctx.save()
  ctx.resetTransform()
  ctx.translate(t.e+t.a*.5,0)
  if (repeat) ctx.fillStyle = ctx.createPattern(image,'repeat-x')!
  for (let y=ghost ? 0 : Math.max(0,Math.round(mid-h/2));y<end;y+=2) {
    if (Math.abs(y+1-centerY)>extent+1) continue
    const v = .5+(mid-y-1)/h
    const width = perimeter(v)*px
    ctx.save()
    if (v<0 || v>1) ctx.globalAlpha=.38
    ctx.beginPath()
    ctx.rect(-width/2,y,width,Math.min(2,end-y))
    ctx.clip()
    if (repeat) {
      ctx.translate((center-1)*width,centerY-size/2)
      ctx.scale(width/image.width,size/image.height)
      ctx.fillRect(-image.width,0,3*image.width,image.height)
    } else {
      for (let k=-1;k<=1;k++) {
        const x = (center-.5+k)*width
        if (Math.abs(x)>width/2+extent) continue
        ctx.save()
        ctx.translate(x,centerY)
        ctx.rotate(angle)
        ctx.drawImage(image,-size/2,-sizeH/2,size,sizeH)
        ctx.restore()
      }
    }
    ctx.restore()
  }
  ctx.restore()
}

export function hitsWrap(x: number, y: number, art: Artwork, kind: Pattern, surface=forearmSurface) {
  const {length,perimeter} = surface
  const v = .5-y/length
  const width = perimeter(v)
  if (((v<0 || v>1) && surface===forearmSurface) || Math.abs(x)>width/2+.04) return false
  const dy = (art.v-v)*length
  if (full(kind)) return Math.abs(dy)<=art.width/2
  const a = art.angle*Math.PI/180
  return [-1,0,1].some(k => {
    const dx = x-(art.u-.5+k)*width
    return Math.abs(dx*Math.cos(a)+dy*Math.sin(a)) <= art.width*(kind==='vine'||kind==='line'?.11:.5)+.04
      && Math.abs(dy*Math.cos(a)-dx*Math.sin(a))<=art.width*(kind==='botanical'||kind==='sleeve'?.46:.5)+.04
  })
}
