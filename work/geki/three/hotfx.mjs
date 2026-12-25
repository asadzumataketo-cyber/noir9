// 「激アツ」版の、画面の手前を舞うもの: 金の紙ふぶきと、チップの雨。どちらもカメラに付けて描く(卓の上のチップとは混ざらない。演出用で、金額とは関係ない)
import * as T from 'three'
import {lerp, rng, tilt, pose} from '../core/math.mjs'
// size: 画角の広い画面では大きくする。over: 卓の物より必ず手前に描く
export function confetti(n = 260, seed = 5, {size = 1, over = false} = {}) {
  const r = rng(seed), g = new T.InstancedBufferGeometry(), b = new T.PlaneGeometry(0.42 * size, 0.28 * size); g.index = b.index; g.setAttribute('position', b.attributes.position)
  const a = new Float32Array(n * 4), c = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a.set([r(), r() * 2 - 1, r(), r()], i * 4); c.set([r() * 6.28, 3 + r() * 7, r() * 6.28, r()], i * 4) }
  g.setAttribute('sa', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('sb', new T.InstancedBufferAttribute(c, 4)); g.instanceCount = n
  const m = new T.ShaderMaterial({side: T.DoubleSide, depthTest: !over, depthWrite: !over, transparent: over, uniforms: {t: {value: 0}, len: {value: 2}, k: {value: 0}, half: {value: new T.Vector2(1, 1)}, rainbow: {value: 0}},
    vertexShader: `attribute vec4 sa, sb; uniform float t, len, k, rainbow; uniform vec2 half_; varying vec3 col; varying float hide;
      mat3 rot(vec3 a, float s) { a = normalize(a); float c = cos(s), i = 1. - c, d = sin(s); return mat3(a.x*a.x*i+c, a.x*a.y*i+a.z*d, a.x*a.z*i-a.y*d, a.x*a.y*i-a.z*d, a.y*a.y*i+c, a.y*a.z*i+a.x*d, a.x*a.z*i+a.y*d, a.y*a.z*i-a.x*d, a.z*a.z*i+c); }
      void main() { float born = sa.x * len, life = mix(1.5, 2.5, sa.w), u = (t - born) / life, z = mix(13., 44., sa.z); hide = u < 0. || u > 1. || fract(sa.x * 97.) > k ? 1. : 0.;
        float pop = 1. - exp(-(t - born) * 3.); vec3 p = vec3(sa.y * half_.x * z * 1.1 + sin(t * 2.2 + sb.x) * .8, (mix(1.15, -1.25, pow(u, 1.15))) * half_.y * z, -z);
        vec3 ax = vec3(cos(sb.z), .35, sin(sb.z)); mat3 R = rot(ax, sb.x + t * sb.y); vec3 nn = R * vec3(0., 0., 1.); float gl = pow(abs(dot(nn, normalize(vec3(.25, .75, .6)))), 5.);
        vec3 gold = mix(vec3(.55, .27, .035), vec3(1., .66, .16), sb.w); vec3 rb = .5 + .5 * cos(6.28 * (sb.w + vec3(0., .33, .67))); col = mix(gold, rb * rb, rainbow * step(.45, fract(sb.w * 7.3))) * (.35 + .5 * abs(nn.z)) + vec3(1., .85, .5) * gl * 1.9;
        gl_Position = projectionMatrix * vec4(p + R * position * mix(.75, 1.25, sa.w), 1.); }`.replace(/half_/g, 'halfV'),
    fragmentShader: 'varying vec3 col; varying float hide; void main() { if (hide > .5) discard; gl_FragColor = vec4(col, 1.); }'})
  m.uniforms.halfV = m.uniforms.half; const o = new T.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 5
  return {mesh: o, set(t, k, len, rainbow = 0) { o.visible = k > 0.01 && t > 0; const u = m.uniforms; u.t.value = t; u.k.value = k; u.len.value = Math.max(0.3, len); u.rainbow.value = rainbow }, frame(cam) { const h = Math.tan(cam.fov * Math.PI / 360); m.uniforms.half.value.set(h * cam.aspect, h) }}
}
// 何枚目が t 秒にどこにいるか。カメラの座標で mm。見えないものは null
export function rainPlan(n = 54, seed = 8) {
  const r = rng(seed), list = Array.from({length: n}, () => ({b: r(), x: r() * 2 - 1, z: lerp(190, 420, r() ** 0.8), v: lerp(0.5, 0.9, r()), a: r() * 6.28, w: lerp(3, 9, r()) * (r() < 0.5 ? -1 : 1), y: r() * 6.28, d: r() * 7 | 0}))
  return {count: n, layer: i => list[i].d, sample(i, t, len, half, o = pose()) {
    const k = list[i], u = t - k.b * len; if (u < 0) return null
    const m = Math.min(2.6, Math.max(0.35, 0.56 / half[0])), z = k.z * m // 縦に細い画面では遠くへ、画角の広い画面では近くへ
    const top = half[1] * z + 30, y = top - (420 * k.v * u + 620 * u * u) * m; if (y < -top - 40) return null
    tilt(o, k.y, k.a + k.w * u, k.y + u * 2); o.x = k.x * half[0] * z * 1.02; o.y = y; o.z = -z; return o
  }}
}
