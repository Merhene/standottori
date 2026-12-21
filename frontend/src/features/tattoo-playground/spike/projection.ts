import { Vector3, Vector4, type BufferGeometry, type MeshStandardMaterial } from 'three'
import { artHeight, type Artwork } from './atlas'
import { armFrame, full, length, profile, type Arm, type Pattern } from './forearm'
import { height, low } from './torsoGeometry'
import type { Limb } from './armGeometry'

// HM08 A-pose: +Y up, sternum +Z, spine -Z. Screen right reverses on the back.
export const span = 5
export const midY = 3.85
const halfWidth = 1.52
const bottom = 1.65
const top = 5.68
const depth = .78
const facing = .28

export const tests = [
  { name: 'Centered spine', x: 0, y: 3.67, width: 1.65 },
  { name: 'Upper back', x: 0, y: 4.49, width: 2.2 },
  { name: 'Left to right', x: -.84, y: 3.8, width: .88 },
  { name: 'Chest', x: 0, y: 4.32, width: 1.65, front: true },
  { name: 'Curvature', x: 1.27, y: 4.56, width: 1.26 },
]

export function testMark(index: number): Artwork {
  const { x, y, width } = tests[index]
  return { u: .5+x/span, v: .5+(y-midY)/span, width: width/span, angle: 0 }
}

export function torsoFrame(body: BufferGeometry, front: boolean) {
  const sign = front ? 1 : -1
  const positions = body.getAttribute('position')
  const normals = body.getAttribute('normal')
  const anchor = new Vector3()
  let best = Infinity
  for (let i = 0; i < positions.count; i++) {
    if (normals.getZ(i)*sign < .7) continue
    const distance = Math.hypot(positions.getX(i), positions.getY(i)-midY)
    if (distance < best) {
      best = distance
      anchor.fromBufferAttribute(positions, i)
    }
  }
  return { sign, anchor }
}

export type Frame = ReturnType<typeof torsoFrame>

// Orthographic silhouette, independent of UV splits. Box indicates the safety crop.
export function torsoPaths(body: BufferGeometry, { sign }: Frame) {
  const p = body.getAttribute('position')
  const indices = body.index!
  const fill = new Path2D()
  const outline = new Path2D()
  const x = (n: number) => .5+sign*n/span
  const y = (n: number) => .5-(n-midY)/span
  const point = (i: number) => new DOMPoint(x(p.getX(i)), y(p.getY(i)))
  const points = Array.from({ length: p.count }, (_, i) => point(i))
  for (let i = 0; i < indices.count; i += 3) {
    const a = points[indices.getX(i)], b = points[indices.getX(i+1)], c = points[indices.getX(i+2)]
    if (a.y < -.1 || a.y > 1.1 || Math.abs(a.x-.5) > .62) continue
    if ((b.x-a.x)*(c.y-a.y) >= (b.y-a.y)*(c.x-a.x)) continue
    fill.moveTo(a.x, a.y)
    fill.lineTo(b.x, b.y)
    fill.lineTo(c.x, c.y)
    fill.closePath()
  }
  outline.rect(.5-halfWidth/span, y(top), 2*halfWidth/span, (top-bottom)/span)
  outline.moveTo(.5, y(top))
  outline.lineTo(.5, y(bottom))
  return { fill, wire: fill, outline }
}

export function projectionShader() {
  const mark = new Vector4()
  const surface = new Vector4()
  const crop = new Vector4(halfWidth, bottom, top, facing)
  const ink = new Vector4(0, 1, 0, 0)
    const axes = armFrame(true)
    const limbProfile = Array.from({ length: 49 }, () => 1)
    const side = { value: 1 }
    const compile: MeshStandardMaterial['onBeforeCompile'] = shader => {
    Object.assign(shader.uniforms, {
      hmMark: { value: mark }, hmSurface: { value: surface }, hmCrop: { value: crop },
      hmOrigin: { value: axes.origin }, hmUp: { value: axes.up }, hmOuter: { value: axes.outer },
      hmRight: { value: axes.right }, hmProfile: { value: profile },
      hmLimbProfile: { value: limbProfile }, hmSide: side, hmInk: { value: ink },
    })
    const varyings = 'varying vec3 hmPosition; varying vec3 hmNormal; varying vec4 hmArc; varying vec4 hmArm; varying vec4 hmShoulder; varying vec4 hmPatch;\n'
    shader.vertexShader = 'attribute vec4 hmTrunk;\nattribute vec4 hmLimb;\nattribute vec4 hmBridge;\nattribute vec4 hmLocal;\n' + varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      hmArc = hmTrunk;
      hmArm = hmLimb;
      hmShoulder = hmBridge;
      hmPatch = hmLocal;
      hmPosition = position;
      hmNormal = normal;
    `)
    // Insert after Three's map_pars_fragment so the map sampler is in scope.
    shader.fragmentShader = varyings + shader.fragmentShader.replace('void main() {', `
      uniform vec4 hmMark, hmSurface, hmCrop;
      uniform vec3 hmOrigin, hmUp, hmOuter, hmRight;
      uniform float hmProfile[7];
      uniform float hmLimbProfile[49];
      uniform float hmSide;
      uniform vec4 hmInk;
      void wrapInk(inout vec3 base) {
        vec3 p = hmPosition - hmOrigin;
        bool torso = hmSurface.x == 3.;
        bool sleeve = hmSurface.x == 4.;
        bool bridge = hmSurface.x == 5.;
        vec4 arc = bridge ? hmShoulder : sleeve ? hmArm : hmArc;
        if (sleeve && abs(arc.w-hmSide)>.1) return;
        float v = (sleeve || bridge) ? arc.z : torso ? (hmPosition.y-${low.toFixed(1)})/hmSurface.y : dot(p,hmUp)/hmSurface.y;
        vec2 r = vec2(dot(p,hmOuter), dot(p,hmRight));
        float t = clamp(v,0.,1.)*(sleeve ? 48. : 6.);
        int i = min(int(t), sleeve ? 47 : 5);
        float circumference = sleeve ? mix(hmLimbProfile[i],hmLimbProfile[i+1],t-float(i))
          : torso ? arc.z : mix(hmProfile[i],hmProfile[i+1],t-float(i));
        float turn = ((torso || sleeve || bridge) ? atan(arc.y,arc.x)/6.28318530718 : atan(r.y,r.x)/6.28318530718 + .25) - hmMark.x;
        // Remove whole-turn jumps BEFORE computing texture footprints for mips.
        vec2 du = vec2(dFdx(turn),dFdy(turn));
        du -= round(du);
        vec2 dh = vec2(dFdx(v),dFdy(v))*hmSurface.y;
        vec2 dc = vec2(dFdx(circumference),dFdy(circumference));
        if (bridge ? (v < -.04 || v > 1.16) : (v < 0. || v > 1.)) return;
        if (bridge ? arc.w<.999 : sleeve ? arc.w<.999 : torso ? arc.w<.999 : (length(r) > circumference*.215 || length(r) < circumference*.1)) return;
        float artW = hmMark.z;
        float artH = hmInk.x > 0. ? hmInk.x : hmMark.z;
        float y = bridge ? (hmMark.y-v)/artH : (hmMark.y-v)*hmSurface.y/artH;
        if (hmSurface.z > .5) {
          vec2 uv = vec2(turn+.5-hmMark.w/6.28318530718, y+.5);
          if (abs(y)>.5) return;
          vec4 sampleInk = textureGrad(map,uv,vec2(du.x,-dh.x/artH),vec2(du.y,-dh.y/artH));
          base *= mix(vec3(1.),sampleInk.rgb,sampleInk.a*hmInk.y);
          return;
        }
        float c = cos(hmMark.w), s = sin(hmMark.w);
        mat2 inverseRotation = mat2(c,-s,s,c);
        float closest = turn-round(turn);
        // Long rotated artwork can intersect the next turn too.
        for (int k=-1;k<=1;k++) {
          if (k!=0 && hmSurface.w<.5 && !sleeve && !bridge) continue;
          float delta = closest+float(k);
          vec2 local = inverseRotation*vec2(bridge ? delta : delta*circumference, y * artH);
          vec2 uv = vec2(local.x/artW, local.y/artH);
          if (any(greaterThan(abs(uv),vec2(.5)))) continue;
          vec2 sampleUv = uv + .5;
          if (hmInk.z > .5) sampleUv.x = 1. - sampleUv.x;
          if (hmInk.w > .5) sampleUv.y = 1. - sampleUv.y;
          vec2 dx = bridge ? du : du*circumference + delta*dc;
          vec4 sampleInk = textureGrad(map,sampleUv,inverseRotation*vec2(dx.x,-dh.x)/vec2(artW,artH),
            inverseRotation*vec2(dx.y,-dh.y)/vec2(artW,artH));
          base *= mix(vec3(1.),sampleInk.rgb,sampleInk.a*hmInk.y);
        }
      }
      void localInk(inout vec3 base) {
        if (hmPatch.z < .999) return;
        float c = cos(hmMark.w), s = sin(hmMark.w);
        vec2 q = vec2(c*hmPatch.x + s*hmPatch.y, -s*hmPatch.x + c*hmPatch.y);
        float artW = hmSurface.y;
        float artH = hmSurface.z;
        if (abs(q.x) > artW * .5 || abs(q.y) > artH * .5) return;
        vec2 uv = vec2(q.x/artW + .5, .5 - q.y/artH);
        if (hmMark.x > .5) uv.x = 1. - uv.x;
        if (hmMark.y > .5) uv.y = 1. - uv.y;
        vec2 dx = vec2(dFdx(q.x)/artW, -dFdx(q.y)/artH);
        vec2 dy = vec2(dFdy(q.x)/artW, -dFdy(q.y)/artH);
        if (hmMark.x > .5) { dx.x = -dx.x; dy.x = -dy.x; }
        if (hmMark.y > .5) { dx.y = -dx.y; dy.y = -dy.y; }
        vec4 sampleInk = textureGrad(map, uv, dx, dy);
        base *= mix(vec3(1.), sampleInk.rgb, sampleInk.a * hmSurface.w);
      }
      void main() {
    `).replace('#include <map_fragment>', `
      float side = hmSurface.x;
      if (side == 6.0) {
        localInk(diffuseColor.rgb);
      } else if (side >= 2.0) {
        wrapInk(diffuseColor.rgb);
      } else if (side == 0.0) {
        #include <map_fragment>
      } else {
        vec2 delta = (vec2(side * hmPosition.x, hmPosition.y) - hmMark.xy) / hmMark.z;
        float c = cos(hmMark.w), s = sin(hmMark.w);
        vec2 coord = vec2(0.5) + mat2(c, -s, -s, -c) * delta;
        vec4 ink = texture2D(map, coord);
        if (abs(hmPosition.x) <= hmCrop.x && hmPosition.y >= hmCrop.y && hmPosition.y <= hmCrop.z
            && abs(hmPosition.z - hmSurface.y) <= hmSurface.z
            && normalize(hmNormal).z * side >= hmCrop.w
            && all(lessThanEqual(abs(coord - 0.5), vec2(0.5)))) {
          diffuseColor.rgb *= mix(vec3(1.0), ink.rgb, ink.a);
        }
      }
    `)
  }
  return {
    compile,
    update(frame: Frame | undefined, art: Artwork, arm: Arm | undefined, kind: Pattern, torso:boolean, limb?: Limb, left=true, bridge=false, local=false) {
      ink.set(artHeight(art), art.opacity ?? 1, art.flipX ? 1 : 0, art.flipY ? 1 : 0)
      if (local) {
        surface.set(6, art.width, artHeight(art), art.opacity ?? 1)
        mark.set(art.flipX ? 1 : 0, art.flipY ? 1 : 0, art.width, art.angle*Math.PI/180)
        return
      }
      if (bridge) {
        surface.set(5,1,0,1)
        mark.set(art.u,art.v,art.width,art.angle*Math.PI/180)
        return
      }
      if (limb) {
        surface.set(4,limb.length,Number(full(kind)),Number(kind==='line'||kind==='sleeve'))
        mark.set(art.u,art.v,art.width,art.angle*Math.PI/180)
        side.value = left ? 1 : 2
        for (let i=0;i<=48;i++) limbProfile[i] = limb.perimeter(i/48)
        return
      }
      if (torso) {
        surface.set(3,height,Number(full(kind)),0)
        mark.set(art.u,art.v,art.width,art.angle*Math.PI/180)
        return
      }
      if (arm) {
        axes.origin.copy(arm.origin)
        axes.up.copy(arm.up)
        axes.outer.copy(arm.outer)
        axes.right.copy(arm.right)
        surface.set(2, length, Number(full(kind)), Number(kind==='vine'))
        mark.set(art.u, art.v, art.width, art.angle*Math.PI/180)
        return
      }
      surface.set(frame?.sign ?? 0, frame?.anchor.z ?? 0, depth, 0)
      mark.set((art.u-.5)*span, midY+(art.v-.5)*span, art.width*span, art.angle*Math.PI/180)
    },
  }
}
