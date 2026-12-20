import { Vector3, Vector4, type BufferGeometry, type MeshStandardMaterial } from 'three'
import type { Artwork } from './atlas'
import { armFrame, full, length, profile, type Arm, type Pattern } from './forearm'
import { height, low } from './torsoGeometry'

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
  const axes = armFrame(true)
  const compile: MeshStandardMaterial['onBeforeCompile'] = shader => {
    Object.assign(shader.uniforms, {
      hmMark: { value: mark }, hmSurface: { value: surface }, hmCrop: { value: crop },
      hmOrigin: { value: axes.origin }, hmUp: { value: axes.up }, hmOuter: { value: axes.outer },
      hmRight: { value: axes.right }, hmProfile: { value: profile },
    })
    const varyings = 'varying vec3 hmPosition; varying vec3 hmNormal; varying vec4 hmArc;\n'
    shader.vertexShader = 'attribute vec4 hmTrunk;\n' + varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      hmArc = hmTrunk;
      hmPosition = position;
      hmNormal = normal;
    `)
    // Insert after Three's map_pars_fragment so the map sampler is in scope.
    shader.fragmentShader = varyings + shader.fragmentShader.replace('void main() {', `
      uniform vec4 hmMark, hmSurface, hmCrop;
      uniform vec3 hmOrigin, hmUp, hmOuter, hmRight;
      uniform float hmProfile[7];
      void wrapInk(inout vec3 base) {
        vec3 p = hmPosition - hmOrigin;
        bool torso = hmSurface.x == 3.;
        float v = torso ? (hmPosition.y-${low.toFixed(1)})/hmSurface.y : dot(p,hmUp)/hmSurface.y;
        vec2 r = vec2(dot(p,hmOuter), dot(p,hmRight));
        float t = clamp(v,0.,1.)*6.;
        int i = min(int(t),5);
        float circumference = torso ? hmArc.z : mix(hmProfile[i],hmProfile[i+1],t-float(i));
        float turn = (torso ? atan(hmArc.y,hmArc.x)/6.28318530718 : atan(r.y,r.x)/6.28318530718 + .25) - hmMark.x;
        // Remove whole-turn jumps BEFORE computing texture footprints for mips.
        vec2 du = vec2(dFdx(turn),dFdy(turn));
        du -= round(du);
        vec2 dh = vec2(dFdx(v),dFdy(v))*hmSurface.y;
        vec2 dc = vec2(dFdx(circumference),dFdy(circumference));
        if (v < 0. || v > 1.) return;
        if (torso ? hmArc.w<.999 : (length(r) > circumference*.215 || length(r) < circumference*.1)) return;
        float y = (hmMark.y-v)*hmSurface.y/hmMark.z;
        if (hmSurface.z > .5) {
          vec2 uv = vec2(turn+.5-hmMark.w/6.28318530718, y+.5);
          if (abs(y)>.5) return;
          vec4 ink = textureGrad(map,uv,vec2(du.x,-dh.x/hmMark.z),vec2(du.y,-dh.y/hmMark.z));
          base *= mix(vec3(1.),ink.rgb,ink.a);
          return;
        }
        float c = cos(hmMark.w), s = sin(hmMark.w);
        mat2 inverseRotation = mat2(c,-s,s,c);
        float closest = turn-round(turn);
        // Long rotated artwork can intersect the next turn too.
        for (int k=-1;k<=1;k++) {
          if (k!=0 && hmSurface.w<.5) continue;
          float delta = closest+float(k);
          vec2 uv = inverseRotation*vec2(delta*circumference/hmMark.z,y);
          if (any(greaterThan(abs(uv),vec2(.5)))) continue;
          vec2 dx = du*circumference + delta*dc;
          vec4 ink = textureGrad(map,uv+.5,inverseRotation*vec2(dx.x,-dh.x)/hmMark.z,
            inverseRotation*vec2(dx.y,-dh.y)/hmMark.z);
          base *= mix(vec3(1.),ink.rgb,ink.a);
        }
      }
      void main() {
    `).replace('#include <map_fragment>', `
      float side = hmSurface.x;
      if (side >= 2.0) {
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
    update(frame: Frame | undefined, art: Artwork, arm: Arm | undefined, kind: Pattern, torso:boolean) {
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
