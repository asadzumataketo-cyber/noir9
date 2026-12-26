// 動いたチップだけ送る仕組み(light.mjs)の試験。乱数で動かし、送った所だけを写した控えが、いつも本物の行列と同じになること。
// 実行: node work/lighttest.mjs
import * as T from 'three'
import {light, putAt, sendAt} from './light.mjs'
let bad = 0, sent = 0, all = 0; const N = 60, o = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), N), gpu = new Float32Array(N * 16), at = Array.from({length: N}, () => [0, 0, 0]), m = new T.Matrix4(); o.count = 0
gpu.set(o.instanceMatrix.array); let ver = o.instanceMatrix.version
for (let k = 0; k < 5000; k++) {
  light.on = k % 50 !== 7; const n = k % 11 ? 40 + (k % 13) : 5, move = k % 3 ? 0 : 1 + (k % 5); for (let i = 0; i < move; i++) at[(k * 7 + i * 13) % N] = [Math.random(), Math.random(), Math.random()]
  let real = false; for (let i = 0; i < n; i++) { m.makeTranslation(...at[i]); const was = o.instanceMatrix.array.slice(i * 16, i * 16 + 16); putAt(o, i, m); if (m.elements.some((v, j) => Math.fround(v) !== was[j])) real = true }
  const changed = sendAt(o, n), a = o.instanceMatrix; if (real && !changed) bad++
  if (o.count !== n) bad++
  // 描くのは時々(描く前に何回か書いても、取りこぼさない)
  if (k % 4 === 0 && a.version !== ver) { ver = a.version; const rs = a.updateRanges.length ? a.updateRanges : [{start: 0, count: gpu.length}]; for (const r of rs) { gpu.set(a.array.subarray(r.start, r.start + r.count), r.start); sent += r.count } a.clearUpdateRanges(); for (let i = 0; i < n * 16; i++) if (gpu[i] !== a.array[i]) { bad++; break } }
  if (k % 4 === 0) all += gpu.length
}
console.log(bad ? '不合格 ' + bad : '合格', '送った量', (sent / all * 100).toFixed(0) + '%'); process.exit(bad ? 1 : 0)
