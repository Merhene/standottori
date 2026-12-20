import { makeTexture, type Artwork } from './atlas'
import { wrap, type Pattern } from './forearm'
import { height, hips, landmarks, waist, type Torso } from './torsoGeometry'

export const torsoTests = [
  {name:'Left botanical',view:3,kind:'botanical',v:.45,size:5.35,angle:8},
  {name:'Right botanical',view:1,kind:'botanical',v:.45,size:5.35,angle:-8},
  {name:'Waist band',view:2,kind:'band',v:waist,size:.65},
  {name:'Spine',view:0,kind:'mark',v:.59,size:1.65},
  {name:'Lateral ribs',view:3,kind:'vine',v:.68,size:2.1},
  {name:'Diagonal',view:1,kind:'mark',v:.52,size:1.85,angle:45},
  {name:'Grid',view:2,kind:'grid',v:.5,size:height},
  {name:'Lower abdomen',view:2,kind:'mark',v:.12,size:1.12},
] satisfies {name:string;view:number;kind:Pattern;v:number;size:number;angle?:number}[]

export function torsoMark(profile:Torso,i:number): Artwork {
  const {view,v,size,angle} = torsoTests[i]
  return {u:profile.guide(view,v),v,width:size,angle:angle??0}
}

export function botanical(size:number) {
  const texture = makeTexture(size)
  texture.anisotropy = 4
  const ctx:CanvasRenderingContext2D = texture.image.getContext('2d')!
  ctx.scale(size/1000,size/1000)
  ctx.lineCap='round'
  ctx.fillStyle=ctx.strokeStyle='#101010'
  ctx.fill(new Path2D('M18 546 C210 255 337 708 551 501 S817 346 982 498 C816 356 757 318 557 508 S207 278 18 546'))
  ctx.lineWidth=4
  ctx.stroke(new Path2D('M18 546 C210 255 337 708 551 501 S817 346 982 498'))
  ctx.lineWidth=2
  ctx.stroke(new Path2D('M51 523 C215 318 360 710 546 522 S841 326 956 488'))
  // Alternating lanceolate leaves, with negative-space midribs and fine veins.
  for (const [x,y,angle,len,bend] of [
    [83,472,-68,93,1],[123,451,137,106,-1],[173,446,-41,135,-1],
    [207,455,103,119,1],[259,482,-57,97,1],[299,506,126,148,-1],
    [350,535,-78,144,-1],[392,551,55,107,1],[452,556,-103,131,1],
    [494,542,17,161,-1],[555,497,-108,119,1],[610,447,28,160,1],
    [665,405,-123,115,-1],[712,378,65,110,1],[771,364,-46,106,1],
    [827,376,69,113,-1],[889,416,-18,87,-1],
  ]) {
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(angle*Math.PI/180)
    ctx.scale(len/120,bend*len/120)
    ctx.lineWidth=3
    ctx.stroke(new Path2D('M-5 0 Q15 0 39 -7'))
    ctx.fill(new Path2D('M19 -3 Q40 -34 78 -23 Q101 -17 120 -39 Q85 18 19 -3'))
    ctx.globalCompositeOperation='destination-out'
    ctx.lineWidth=1.9
    ctx.stroke(new Path2D('M24 -4 Q68 -17 86 -18 L108 -28 M43 -9 L57 -20 M60 -13 L78 -22 M55 -12 L69 -8'))
    ctx.restore()
  }
  ctx.lineWidth=2
  ctx.stroke(new Path2D('M343 532 Q327 425 246 432 M570 483 Q703 538 772 494 M736 370 Q687 272 589 325'))
  for (const [x,y] of [[246,432],[235,435],[772,494],[784,487],[589,325],[576,332]]) {
    ctx.beginPath()
    ctx.arc(x,y,4,0,Math.PI*2)
    ctx.fill()
  }
  return texture
}

export const torsoSheet = 10.6
export function drawTorso(ctx:CanvasRenderingContext2D, scale:number, profile:Torso, center:number) {
  const x = (v:number,u:number) => .5+u*profile.perimeter(v)/torsoSheet
  const y = (v:number) => .5+(.5-v)*height/torsoSheet
  ctx.fillStyle='#efd5d4'
  ctx.fillRect(0,-1,1,1+y(1))
  ctx.fillRect(0,y(0),1,1+y(1))
  ctx.beginPath()
  for (let i=0;i<=68;i++) ctx.lineTo(x(i/68,-.5),y(i/68))
  for (let i=68;i>=0;i--) ctx.lineTo(x(i/68,.5),y(i/68))
  ctx.closePath()
  ctx.fillStyle='#fff'
  ctx.fill()
  ctx.strokeStyle='#41545f'
  ctx.lineWidth=1.5/scale
  ctx.stroke()
  ctx.setLineDash([4/scale,4/scale])
  ctx.strokeStyle='#52697788'
  ctx.lineWidth=1/scale
  ctx.fillStyle='#313d46'
  ctx.font=`600 ${14/scale}px system-ui`
  ctx.textAlign='center'
  for (const [i,name] of landmarks.entries()) {
    const u = (v:number)=>wrap(profile.guide(i,v)-center+.5)-.5
    ctx.beginPath()
    let last = u(1)
    for (let j=68;j>=0;j--) {
      const v=j/68, next=u(v)
      if (Math.abs(last-next)>.5) ctx.moveTo(x(v,next),y(v))
      else ctx.lineTo(x(v,next),y(v))
      last=next
    }
    ctx.stroke()
    const margin = ctx.measureText(name).width/2+4/scale
    ctx.fillText(name,Math.max(margin,Math.min(1-margin,x(1,u(1)))),y(1)-9/scale)
  }
  for (const [v,name] of [[waist,'Waist'],[hips,'Upper hips']] as const) {
    ctx.beginPath()
    ctx.moveTo(x(v,-.5),y(v))
    ctx.lineTo(x(v,.5),y(v))
    ctx.stroke()
    if (v===waist) ctx.fillText(name,x(v,-.5)-25/scale,y(v)-4/scale)
    else {
      ctx.beginPath()
      ctx.moveTo(x(v,-.5),y(v))
      ctx.lineTo(.13,y(0)+7/scale)
      ctx.stroke()
      ctx.fillText(name,.13,y(0)+21/scale)
    }
  }
}
