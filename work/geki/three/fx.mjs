// 演出の見た目: チップの金色の軌跡、上っていく金粉。値は director.now から受け取る
import * as T from 'three'
import {rng} from '../core/math.mjs'
const add = {transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false}
export function trail(width) {
  const g = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m = new T.ShaderMaterial({...add, side: T.DoubleSide, uniforms: {k: {value: 0}}, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float k;varying vec2 v;void main(){float e=1.-abs(v.x-.5)*2.,line=.35+.65*pow(abs(sin(v.x*28.)),6.);gl_FragColor=vec4(vec3(1.,.52,.12)*k*pow(v.y,1.6)*smoothstep(0.,.35,e)*line,1.);}'})
  const o = new T.Mesh(g, m); o.frustumCulled = false; o.visible = false
  // a は今いる所、b は尾の先(卓の座標)
  return {mesh: o, set(a, b, k, y) { const dx = a.x - b.x, dz = a.z - b.z, l = Math.hypot(dx, dz); o.visible = k > 0.004 && l > 0.05; m.uniforms.k.value = k; o.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2); o.rotation.y = Math.atan2(-dx, -dz); o.scale.set(width, 1, Math.max(l, 0.01)) }}
}
export function dust(n, box, size, seed = 9) {
  const r = rng(seed), p = new Float32Array(n * 3), s = new Float32Array(n * 4); for (let i = 0; i < n; i++) { p.set([(r() - 0.5) * box[0], 0, (r() - 0.5) * box[2]], i * 3); s.set([r(), 0.45 + r() * 0.75, r() * 6.28, 0.4 + r()], i * 4) }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('seed', new T.BufferAttribute(s, 4))
  const m = new T.ShaderMaterial({...add, uniforms: {t: {value: 0}, k: {value: 0}, h: {value: box[1]}, px: {value: size}},
    vertexShader: 'attribute vec4 seed;uniform float t,h,px;varying float a;void main(){float u=fract(seed.x+t*.32*seed.y);vec3 p=position;p.y=u*h;p.x+=sin(t*1.3+seed.z+u*5.)*h*.05;p.z+=cos(t*1.1+seed.z*2.)*h*.04;a=smoothstep(0.,.12,u)*(1.-smoothstep(.55,1.,u))*(.55+.45*sin(t*9.*seed.y+seed.z*3.));vec4 q=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=px*seed.w/-q.z;}',
    fragmentShader: 'uniform float k;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.74,.32)*(exp(-d*d*5.)-.007)*a*k*1.6,1.);}'})
  const o = new T.Points(g, m); o.frustumCulled = false; o.visible = false
  return {mesh: o, set(t, k) { o.visible = k > 0.004; m.uniforms.t.value = t; m.uniforms.k.value = k }, scale(v) { m.uniforms.px.value = v }}
}
// 札のふちから広がる金の光。札の裏側に重ねる(白い面を光らせず、ふちだけを光らせる)
export function halo(w, h, pad) {
  const g = new T.PlaneGeometry(w + pad * 2, h + pad * 2), m = new T.ShaderMaterial({...add, side: T.DoubleSide, uniforms: {k: {value: 0}, s: {value: new T.Vector2(w / 2, h / 2)}, p: {value: pad}, c: {value: 0}}, vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float k,p,c;uniform vec2 s;varying vec2 v;void main(){vec2 q=abs(v)-s+p*.25;float d=length(max(q,0.))-p*.25;float a=exp(-max(d,0.)/p*5.)*(1.-smoothstep(p*.75,p*.98,d));float run=.6+.4*sin(atan(v.y/s.y,v.x/s.x)+c);gl_FragColor=vec4(vec3(1.,.66,.22)*a*k*run*2.6,1.);}'})
  const o = new T.Mesh(g, m); o.visible = false; o.frustumCulled = false
  return {mesh: o, set(p, unit, k, t) { o.visible = k > 0.004; m.uniforms.k.value = k; m.uniforms.c.value = t * 3.5; o.quaternion.set(p.qx, p.qy, p.qz, p.qw); o.position.set(0, 0, 0.7 * unit).applyQuaternion(o.quaternion); o.position.x += p.x * unit; o.position.y += p.y * unit; o.position.z += p.z * unit }}
}
// 当たった瞬間に布の上を広がる金の輪
export function ring(size) {
  const m = new T.ShaderMaterial({...add, side: T.DoubleSide, uniforms: {u: {value: 0}, k: {value: 0}}, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float u,k;varying vec2 v;void main(){float d=length(v),r=.12+.82*u;float a=exp(-pow((d-r)/(.02+.05*u),2.))+.35*exp(-pow((d-r*.8)/.12,2.))*step(d,r);gl_FragColor=vec4(vec3(1.,.5,.1)*a*k*(1.-smoothstep(.9,1.,d)),1.);}'})
  const o = new T.Mesh(new T.PlaneGeometry(size * 2, size * 2).rotateX(-Math.PI / 2), m); o.visible = false; o.frustumCulled = false
  return {mesh: o, set(x, z, u, y) { o.visible = u > 0 && u < 1; o.position.set(x, y, z); m.uniforms.u.value = 1 - (1 - u) ** 2.2; m.uniforms.k.value = 1.0 * (1 - u) ** 1.6 }}
}
