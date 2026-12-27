// 描く重さを減らす工夫(Dec 26)をまとめて切り替える所。いつもは on。iPhone で前と後を比べる時(bench.mjs)だけ、途中で切り替える
export const light = {on: typeof localStorage === 'undefined' || localStorage.noirLight !== '0', shadows: 0, sends: 0}

// ---- 動いたチップだけ送る ----
// InstancedMesh の i 番目に行列を書く。前と同じ値なら何もしない(その金種のデータを画面カードへ送り直さない)
const f = new Float32Array(16)
export function putAt(o, i, m) {
  const a = o.instanceMatrix, x = a.array, k = i * 16; f.set(m.elements); let j = 0
  if (light.on) { while (j < 16 && x[k + j] === f[j]) j++; if (j === 16) return }
  x.set(f, k); const d = o.userData; if (d.lo === undefined || i < d.lo) d.lo = i; if (d.hi === undefined || i > d.hi) d.hi = i
}
// 書き終わったあと。変わった所だけを送る。変わっていれば true
export function sendAt(o, n) {
  const d = o.userData, a = o.instanceMatrix, count = o.count !== n; o.count = n
  if (!light.on) { d.lo = d.hi = undefined; a.clearUpdateRanges(); a.addUpdateRange(0, a.array.length); a.needsUpdate = true; light.sends++; return true }
  if (d.lo === undefined) return count
  if (a.updateRanges.length > 6) { a.clearUpdateRanges(); a.addUpdateRange(0, a.array.length) } else a.addUpdateRange(d.lo * 16, (d.hi - d.lo + 1) * 16)
  d.lo = d.hi = undefined; a.needsUpdate = true; light.sends++; return true
}

// ---- 骨の行列を、描き始める前にまとめて送る ----
// three は描いている途中で人ごとに骨の絵を送る。iPhone の画面カードは描く途中の送り物が苦手とされるので(手元では計れない)、先に全部送り、動いていない人の分は送らない
const own = new Map()
export function sendBones(r, scene) {
  if (!light.on) return
  const seen = new Set()
  scene.traverseVisible(o => {
    const s = o.isSkinnedMesh && o.skeleton; if (!s || seen.has(s)) return
    seen.add(s); let p = own.get(s); if (!p) { own.set(s, p = {old: null, ready: false}); s.update = () => { if (!p.ready) proto(s) } }
    p.ready = false; if (!s.boneTexture) s.computeBoneTexture()
    const v = s.boneTexture.version; proto(s); const b = s.boneMatrices; let same = !!p.old && p.old.length === b.length
    for (let i = 0; same && i < b.length; i++) if (p.old[i] !== b[i]) same = false
    if (same) s.boneTexture.version = v; else { p.old = b.slice(); r.initTexture(s.boneTexture) }
    p.ready = true
  })
  return () => { for (const s of seen) own.get(s).ready = false }
}
const proto = s => Object.getPrototypeOf(s).update.call(s)
