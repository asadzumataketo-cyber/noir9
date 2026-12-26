// 自分の手札をのぞく(本人が選んだ Claude 版): 引いた分だけ2枚の角が一緒に曲がり、数字が2つ並んで見える。もっと引くか、タップで全部開く。
// cards.js が決めた「伏せた位置」と「開いた位置」の間を、引いた量 amt(0〜1)だけで決める。離せば伏せた位置へ戻る。
import * as T from 'three'
import {CARD} from './core/const.mjs'
import {clamp, smooth} from './core/math.mjs'
import {cardPose, unbend} from './core/bend.mjs'
import {peekPose} from './core/peek.mjs'
import {BendCard} from './three/card.mjs'
export const OPEN = 0.62                       // ここから先は、角をのぞくのをやめて全部開く
// amt から {gather 2枚を寄せる, peel 角の曲がり, open 開き具合}
export function peekStage(amt) { const open = smooth((amt - OPEN) / (1 - OPEN)); return {gather: smooth(amt / 0.14) * (1 - open), peel: clamp((amt - 0.04) / 0.5) * (1 - smooth(open * 1.6)), open} }
export function handPeek(scene, map) {
  const finish = {roughness: 0.55, specularIntensity: 0.22, emissive: 0xffffff, emissiveIntensity: 0.48, envMapIntensity: 0.12, clearcoat: 0}
  const flip = new T.Quaternion(0, 1, 0, 0), q = new T.Quaternion(), c = new T.Vector3(), v = new T.Vector3(), up = new T.Vector3(), a = new T.Quaternion(), lay = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2), o = cardPose()
  let cards = null, shown = ''
  const make = () => { cards = [0, 1].map(() => { const k = new BendCard({back: map('?'), face: map('?'), edge: 0xf3e6cc, finish}); k.mesh.castShadow = k.mesh.receiveShadow = false; k.mesh.visible = false; k.mesh.material[2].emissiveIntensity = 0.2; scene.add(k.mesh); return k }) }
  const hide = () => { if (cards) for (const k of cards) k.mesh.visible = false }
  return {
    // list: 手札2枚(base: 開いた位置 {p, q, s} を持つもの)。描いたときは true
    update(list, amt, bias = 0) {
      if (list.length !== 2 || list.some(p => !p.base || !p.o.visible || p.c === '?') || amt <= 0.001 || amt >= 0.999) { hide(); return false }
      if (!cards) make()
      const S = peekStage(amt), [A, B] = list.map(p => p.base), k = A.s / CARD.W, key = list.map(p => p.c).join()
      cards.forEach((m, i) => { const f = map(list[i].c), b = map('?'), M = m.mesh.material; if (M[1].map !== f) M[1].map = M[1].emissiveMap = f; if (M[0].map !== b || !M[0].emissiveMap) M[0].map = M[0].emissiveMap = b }); shown = key
      a.copy(A.q).slerp(B.q, 0.5); up.set(0, 1, 0).applyQuaternion(a); const lift = 0.3 * CARD.L / CARD.W * A.s
      c.copy(A.p).lerp(B.p, 0.5).addScaledVector(up, lift * (1 - S.open))
      list.forEach((p, i) => {
        const b = p.base, m = cards[i].mesh; peekPose(i, S.peel, bias, {x: 0, z: 0}, 0, o)
        // 伏せた位置 → 2枚を寄せた位置(角を曲げる) → 開いた位置
        // のぞく間は、卓に置いた札を斜め上から見る角度まで寝かせる(角の数字がこちらを向く)
        v.copy(b.p).addScaledVector(up, lift * (1 - S.open)).lerp(c, S.gather).addScaledVector(up, -lift * 0.95 * S.gather)
        q.copy(b.q).slerp(a, S.gather).multiply(a2.setFromAxisAngle(X, -LEAN * S.gather)); const turn = Math.PI * S.open, g = S.gather
        o.ox *= g; o.oy *= g; o.oz *= g; o.or *= g
        cards[i].set(o, k * (1 + 0.3 * S.gather))
        m.position.copy(v); m.quaternion.copy(q); if (turn) m.quaternion.multiply(a2.setFromAxisAngle(Y, turn))
        v.set(0, 0, (0.4 + (S.gather ? 0 : i * 0.3)) * k + Math.sin(turn) * CARD.W * k * 0.5).applyQuaternion(q); m.position.add(v)
        m.visible = true; p.o.visible = false
      })
      return true
    }, hide, warm() { if (!cards) make() }, each(f) { if (cards) for (const k of cards) f(k.mesh) },
  }
}
const LEAN = 0.95, X = new T.Vector3(1, 0, 0), a2 = new T.Quaternion(), Y = new T.Vector3(0, 1, 0)
