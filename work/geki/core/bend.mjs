// 札の曲げ。どの曲げ方も「伸びない」(札の中の長さが変わらない)。影と見た目と試験が同じ式を使う。
//
// 札の座標: 原点は札の中心、x は右、y は札の奥、z は裏面の向き(伏せて置くと上)。mm とラジアン。
// 曲げの指定 b = {kind, ax, ay, ang, p, q}
//   (ax, ay) 折り始めの線が通る点、ang 折り始めの線からめくる側へ向かう向き。めくる側だけが +z の側へ曲がる
//   kind 1 = 辺からめくる(モデルB: 根元55%が円弧、先端45%はまっすぐ)  p めくる長さ、q 先端の角度(負なら逆に曲がる)
//   kind 2 = 角をしぼる(モデルA: 円錐に巻きつく)                       p 円錐の頂点の位置(折り線の上)、q 半頂角(π/2 で平ら)
// 札を曲げる前のずらし pre = {ox, oy, oz, or}: 重ねた札を同じ折り線で一緒に曲げるため。oz は面に垂直な浮き
export const RMIN = 9                                   // これより小さく丸めると折り目がつく(0.3mm の PVC)
export const ZONE = 0.55
export const cardPose = () => ({x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, ox: 0, oy: 0, oz: 0, or: 0, kind: 0, ax: 0, ay: 0, ang: 0, p: 0, q: 0})
export const unbend = o => { o.kind = o.ax = o.ay = o.ang = o.p = o.q = 0; return o }

// モデルB。本人の資料の elastica2Zone に、負の角度(逆向きの曲げ)を足したもの
export function bendEdge(s, L, tip) {
  if (s <= 0 || Math.abs(tip) < 1e-4) return {x: s, z: 0, a: 0}
  const g = Math.sign(tip), Lb = ZONE * L, R = Math.max(Lb / Math.abs(tip), RMIN), A = Lb / R
  if (s <= Lb) return {x: R * Math.sin(s / R), z: g * R * (1 - Math.cos(s / R)), a: g * s / R}
  return {x: R * Math.sin(A) + (s - Lb) * Math.cos(A), z: g * (R * (1 - Math.cos(A)) + (s - Lb) * Math.sin(A)), a: g * A}
}
// モデルA(Hong ら 2006)。頂点が札より上にあるときは縦を裏返して計算する(そのまま使うと折り線でちぎれる)
// 返す e1, e2, n は、曲げたあとの x・y・裏面の向き
export function bendCone(x, y, apex, theta) {
  const m = apex > 0 ? -1 : 1, dy = m * (y - apex), R = Math.hypot(x, dy), al = Math.atan2(x, dy)
  const S = Math.sin(theta), C = Math.cos(theta), be = al / S, sb = Math.sin(be), cb = Math.cos(be), sa = Math.sin(al), ca = Math.cos(al)
  const er = [S * sb, C * C + S * S * cb, S * C * (1 - cb)], et = [cb, -S * sb, C * sb]
  return {
    pos: [R * er[0], apex + m * R * er[1], R * er[2]],
    e1: [sa * er[0] + ca * et[0], m * (sa * er[1] + ca * et[1]), sa * er[2] + ca * et[2]],
    e2: [m * (ca * er[0] - sa * et[0]), ca * er[1] - sa * et[1], m * (ca * er[2] - sa * et[2])],
    n: [-C * sb, m * S * C * (1 - cb), S * S + C * C * cb],
    slope: Math.acos(Math.max(-1, Math.min(1, S * S + C * C * cb))),
  }
}
// 札の上の点(x, y, 厚み方向 z)が、曲げたあとどこへ行くか(札の座標のまま)。n は裏面の向き
export function bendPoint(b, x, y, z = 0) {
  const co = Math.cos(b.or), so = Math.sin(b.or), u = x * co - y * so + b.ox, v = x * so + y * co + b.oy, w = z + b.oz
  if (!b.kind) return {x: u, y: v, z: w, n: [0, 0, 1]}
  const c = Math.cos(b.ang), s = Math.sin(b.ang), X = (u - b.ax) * c + (v - b.ay) * s, Y = -(u - b.ax) * s + (v - b.ay) * c
  if (X <= 0) return {x: u, y: v, z: w, n: [0, 0, 1]}
  let P, n
  if (b.kind === 1) { const e = bendEdge(X, b.p, b.q); P = [e.x, Y, e.z]; n = [-Math.sin(e.a), 0, Math.cos(e.a)] }
  else { const e = bendCone(X, Y, b.p, b.q); P = e.pos; n = e.n }
  P = P.map((k, i) => k + n[i] * w)
  return {x: P[0] * c - P[1] * s + b.ax, y: P[0] * s + P[1] * c + b.ay, z: P[2], n: [n[0] * c - n[1] * s, n[0] * s + n[1] * c, n[2]]}
}
export const rotate = (o, x, y, z) => {
  const {qx: a, qy: b, qz: c, qw: w} = o, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x)
  return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx]
}
export function worldPoint(o, x, y, z = 0) { const p = bendPoint(o, x, y, z), r = rotate(o, p.x, p.y, p.z); return [r[0] + o.x, r[1] + o.y, r[2] + o.z] }

// 同じ計算の GLSL 版。bendCard(位置, 法線) で両方を1度に書き換える。uPre=(ox,oy,oz,or) uB0=(kind,ax,ay,ang) uB1=(p,q)
export const BEND_GLSL = `
uniform vec4 uPre, uB0; uniform vec2 uB1;
void bendCard(inout vec3 pos, inout vec3 nor) {
  float co = cos(uPre.w), so = sin(uPre.w);
  vec2 uv0 = vec2(pos.x * co - pos.y * so, pos.x * so + pos.y * co) + uPre.xy; float w = pos.z + uPre.z;
  nor = vec3(nor.x * co - nor.y * so, nor.x * so + nor.y * co, nor.z);
  pos = vec3(uv0, w);
  if (uB0.x < .5) return;
  float c = cos(uB0.w), s = sin(uB0.w); vec2 d = uv0 - uB0.yz; float X = d.x * c + d.y * s, Y = -d.x * s + d.y * c;
  if (X <= 0.) return;
  vec3 P, e1, e2, n;
  if (uB0.x < 1.5) {
    if (abs(uB1.y) < 1e-4) return;
    float g = sign(uB1.y), Lb = ${ZONE} * uB1.x, R = max(Lb / abs(uB1.y), ${RMIN}.), a = min(X, Lb) / R, ds = max(0., X - Lb);
    P = vec3(R * sin(a) + ds * cos(a), Y, g * (R * (1. - cos(a)) + ds * sin(a)));
    e1 = vec3(cos(a), 0., g * sin(a)); e2 = vec3(0., 1., 0.); n = vec3(-g * sin(a), 0., cos(a));
  } else {
    float m = uB1.x > 0. ? -1. : 1., dy = m * (Y - uB1.x), R = length(vec2(X, dy)), al = atan(X, dy), S = sin(uB1.y), C = cos(uB1.y);
    float be = al / S, sb = sin(be), cb = cos(be), sa = sin(al), ca = cos(al);
    vec3 er = vec3(S * sb, C * C + S * S * cb, S * C * (1. - cb)), et = vec3(cb, -S * sb, C * sb);
    P = vec3(R * er.x, uB1.x + m * R * er.y, R * er.z);
    e1 = (sa * er + ca * et) * vec3(1., m, 1.); e2 = (ca * er - sa * et) * vec3(m, 1., m); n = vec3(-C * sb, m * S * C * (1. - cb), S * S + C * C * cb);
  }
  P += n * w;
  vec2 q = vec2(nor.x * c + nor.y * s, -nor.x * s + nor.y * c); vec3 N = q.x * e1 + q.y * e2 + nor.z * n;
  pos = vec3(P.x * c - P.y * s + uB0.y, P.x * s + P.y * c + uB0.z, P.z);
  nor = normalize(vec3(N.x * c - N.y * s, N.x * s + N.y * c, N.z));
}`
