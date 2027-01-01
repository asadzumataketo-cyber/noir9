// 操作2のチップの重さ(geki/heavy.mjs)の試験。node work/heavytest.mjs
// 見ること: 本物の重力で落ちる / ほとんど跳ねない / 布に沈まない・急に飛ばない / 最後は置き場所にぴったり / つまむ前は動かない / 離した時と飛び始めの速さがつながる
import {BEAT, GRAV, planSet, planThrow} from './geki/heavy.mjs'
import {CHIP, UNIT_PER_MM as U} from './geki/core/const.mjs'
let n = 0, bad = 0; const ok = (v, m) => { n++; if (!v) { bad++; if (bad < 12) console.log('  不合格', m) } }, H = CHIP.H * U, d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
let seed = 3; const r = () => (seed = seed * 48271 % 2147483647) / 2147483647
for (let k = 0; k < 400; k++) {
  const N = 1 + (k % 12), cols = Math.ceil(N / 8), at = {x: -2.4 + r() * 1.4, y: k % 3 ? 0 : r() * 0.3, z: 3.5 + r() * 0.9}, tp = k % 2 ? r() * 0.16 : 0, tl = tp ? BEAT.lift : Math.max(0.001, r() * BEAT.lift), short = k % 5 === 0
  const base = {...at}; if (!tp) at.y += BEAT.high * (1 - tl / BEAT.lift); const to = {x: -1 + r() * 3.5, z: 1.2 + r() * 1.8}
  const items = Array.from({length: N}, (_, i) => { const slot = {x: ((cols - 1) / 2 - (i / 8 | 0)) * 0.54, y: (i % 8) * H, z: 0}; return {slot, x: at.x + slot.x + (tp ? (i ? r() - 0.5 : 0) : 0), y: at.y + slot.y, z: at.z, ry0: r() * 6.28, ry: r() * 6.28, to: {x: to.x + (i % 3) * 0.54, y: (i / 3 | 0) * H, z: to.z}} }), m = planThrow({items, at, base, tp, tl, short, ok: (x, z) => z > 3.05 && x < 1})
  const name = k + ' 枚数' + N; ok(m.land < 0.75 && m.dur < 1, name + ' 長すぎる ' + m.dur.toFixed(2)); ok(m.speed > 3 && m.speed < 32, name + ' 速さ ' + m.speed)
  m.mv.forEach((v, i) => { const p = items[i], o = {}, was = {}; v.at(0, o); ok(d3(o, p) < 0.02, name + ' 始まりがずれる ' + d3(o, p).toFixed(3)); let jump = 0, low = 9; for (let t = 0; t <= v.dur + 0.02; t += 1 / 240) { Object.assign(was, o); v.at(t, o); jump = Math.max(jump, d3(o, was) * 240); low = Math.min(low, o.y); ok(Math.abs(Math.hypot(o.qx, o.qy, o.qz, o.qw) - 1) < 1e-6, name + ' 向き'); if (tp && i === 0 && t < tp) ok(d3(o, p) < 0.02, name + ' つまむ前に動く') }
    ok(low > -0.001, name + ' 布に沈む ' + low); ok(jump < 40, name + ' 急に飛ぶ ' + jump.toFixed(1)); v.at(v.dur, o); ok(d3(o, p.to) < 1e-9, name + ' 終わりの場所')
    const y = t => v.at(t, {}).y, a = (m.release + m.land) / 2, e = 0.008, g = (y(a + e) + y(a - e) - 2 * y(a)) / e / e; ok(Math.abs(g / -GRAV - 1) < 0.03, name + ' 重力 ' + (g / -GRAV).toFixed(2))
    let hop = 0; for (let t = m.land + 0.055; t < v.dur; t += 1 / 240) hop = Math.max(hop, y(t) - p.to.y); ok(hop < H * 1.3, name + ' 跳ねる ' + (hop / H).toFixed(2)) })
}
for (let k = 0; k < 300; k++) { const N = 1 + k % 7, lift = k % 2 ? 0.4 : 0, a = {x: -3 + r() * 2, y: r() * 0.3 + lift, z: 3.3 + r() * 1.5}, b = {x: -3 + r() * 2, y: r() * 0.35, z: 3.3 + r() * 1.5}, items = Array.from({length: N}, (_, i) => ({x: a.x, y: a.y + i * H, z: a.z, ry0: 0, ry: 0, to: {x: b.x, y: b.y + i * H, z: b.z}})), tp = lift ? 0 : 0.16, m = planSet({items, tp})
  m.mv.forEach((v, i) => { const o = {}, was = {}; v.at(0, o); ok(d3(o, items[i]) < 0.02, '置く ' + k + ' 始まり'); let jump = 0, low = 9; for (let t = 0; t < v.dur; t += 1 / 240) { Object.assign(was, o); v.at(t, o); jump = Math.max(jump, d3(o, was) * 240); low = Math.min(low, o.y) } ok(jump < 24, '置く ' + k + ' 急に飛ぶ ' + jump.toFixed(1)); ok(low > -0.001, '置く ' + k + ' 沈む'); v.at(v.dur, o); ok(d3(o, items[i].to) < 1e-9, '置く ' + k + ' 終わり') }); ok(m.dur < 0.85, '置く ' + k + ' 長い ' + m.dur) }
console.log(bad ? `不合格 ${bad}/${n}` : `合格 ${n} 件`); process.exit(bad ? 1 : 0)
