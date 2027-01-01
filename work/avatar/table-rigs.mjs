// 卓に座る対戦相手を本人の NOIR9-Rig(骨格つきキャラ)にする。読み込みと着せ替えはラウンジの共通部品 noir-rig.mjs をそのまま使う。
// 置き場所: NOIR-Nine の対戦相手(noir-guests.glb の Guest 01〜08)と同じ位置・向き。椅子は会場のもの。
// 卓用の軽い版(_lod、1人約8,300三角形)。画質「低」とシンプルモードでは作らず、今の人物のまま。
// 動き: 配られたら Peek、チェック Check、コール・ベット・レイズ・オールイン Bet、フォールド Fold、決着で勝ち Win・負け Lose。ほかは Idle。
// 手で掴んで投げる動き(本人 Dec 25「いいね」): 賭けるときはチップを掴んで放る(多いときは手で押す)、降りるときは札を掴んで捨てる。
//   中身は geki/three/hands.mjs。重いとき・画質「低」・シンプルモードでは使わず、今までの Bet と Fold の動きにする(ready が false)
// 描き直しは動きの間だけ続ける(待機中は止めて電池を減らさない)。影は落とさない(動くたびに影を描き直すと重いため)
import * as T from 'three'
import { loadRig, createRig, DYES, CLUB_SCALE } from './noir-rig.mjs'
import { FREE, TableHands } from '../geki/three/hands.mjs'
import { CheckMotionController } from '../geki/knock.mjs'
import { clearRail } from '../geki/three/rail.mjs'
import { BONES, FIDGET, LEAN, Sitter, choose, habit, solve } from './poses.mjs'
import { LOOK, person } from '../look.mjs'
import { level } from '../mobile.mjs'
import { TableTrinkets } from './trinkets.mjs'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// 1人は約22個の部品(同じ絵の素材)でできていて、そのままだと1人22回の描画になる。
// 同じ素材の部品を1つにまとめ、1人2〜3回にする(骨と動きはそのまま)。骨の基準がずれている部品はまとめずに残す
function mergeRig(root) {
  const meshes = []; root.traverse(o => { if (o.isSkinnedMesh && o.visible && o.parent?.visible !== false) meshes.push(o) })
  if (meshes.length < 2) return 0
  root.updateMatrixWorld(true)
  const bones = [], inv = [], at = new Map()
  const boneIx = (b, bi) => { let i = at.get(b.name); if (i == null) { i = bones.length; at.set(b.name, i); bones.push(b); inv.push(bi.clone()) } else if (!inv[i].equals(bi) && Math.max(...inv[i].elements.map((e, j) => Math.abs(e - bi.elements[j]))) > 1e-3) return -1; return i }
  const groups = new Map()
  for (const m of meshes) {
    const map = m.skeleton.bones.map((b, j) => boneIx(b, m.skeleton.boneInverses[j]))
    if (map.includes(-1)) continue
    const g = m.geometry.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k)
    for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k]
    if (!g.attributes.normal || !g.attributes.uv || !g.attributes.skinIndex) continue
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()])
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = si.count, idx = new Uint16Array(n * 4), w = new Float32Array(n * 4)
    for (let v = 0; v < n; v++) for (let c = 0; c < 4; c++) { idx[v * 4 + c] = Math.max(0, map[si.getComponent(v, c)]); w[v * 4 + c] = sw.getComponent(v, c) }
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(idx, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(w, 4))
    g.applyMatrix4(m.bindMatrix)
    const key = m.material.uuid; if (!groups.has(key)) groups.set(key, { mat: m.material, list: [], geos: [] })
    const G = groups.get(key); G.list.push(m); G.geos.push(g)
  }
  const skel = new T.Skeleton(bones, inv); let cut = 0
  for (const { mat, list, geos } of groups.values()) {
    if (list.length < 2) continue
    const geo = mergeGeometries(geos, false); if (!geo) continue
    const one = new T.SkinnedMesh(geo, mat); one.frustumCulled = false; one.castShadow = false; one.name = 'merged_' + mat.name
    root.add(one); one.bind(skel, new T.Matrix4())
    for (const m of list) { m.removeFromParent(); m.geometry !== geo && m.geometry.dispose?.() }
    cut += list.length - 1
  }
  return cut
}


// サーバーが姿を送らない古い版や練習モード用: 名前から毎回同じ姿にする
const fallback = name => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return { mask: ['horse', 'jackal', 'owl', 'fox'][h % 4], cloth: ['suit', 'jacket', 'tank'][(h >>> 4) % 3], dye: 1 + ((h >>> 8) % 8), base: null, auto: true } }
const MERGE = typeof localStorage === 'undefined' || localStorage.noirRigMerge !== '0'   // 比較用に 0 でまとめない
const FWD = .24   // 会場の座標(m)で前へ出す量
const MASK4 = ['horse', 'jackal', 'owl', 'fox']
// 仮面を選んでいない人(BOTも)は、同じ仮面が卓に偏らないよう並べ替える。
// 自分で選んだ仮面はそのまま。それ以外は本来の仮面を優先し、すでに多い仮面なら一番少ない仮面に替える(席の順で決まるので毎回同じ)
function spread(s) {
  const out = new Map(), count = { horse: 0, jackal: 0, owl: 0, fox: 0 }, auto = []
  const seats = s.seats.filter(p => p.seat !== s.me).sort((a, b) => ((a.seat - s.me + 9) % 9) - ((b.seat - s.me + 9) % 9))
  for (const p of seats) { const l = { ...(p.rig || fallback(p.name || String(p.seat))) }; out.set(p.seat, l); if (l.auto) auto.push(l); else count[l.mask]++ }
  const cap = Math.ceil(seats.length / 4)
  for (const l of auto) {
    if (count[l.mask] >= cap) l.mask = MASK4.reduce((m, x) => count[x] < count[m] ? x : m, MASK4[(MASK4.indexOf(l.mask) + 1) % 4])
    count[l.mask]++
  }
  return out
}
// 会場の照明は上と奥からなので、卓の向こうの人物の顔が暗く沈む。卓用に絵の素材だけ少し明るくする(更衣室には影響しない)
const LIFT = { color: 1.45, glow: .22 }, lifted = new Map()
function lift(root) {
  root.traverse(o => {
    if (!o.isMesh || !o.material || o.material.name.startsWith('Dye')) return
    const m = o.material; let b = lifted.get(m.uuid)
    if (!b) { b = m.clone(); b.color?.multiplyScalar(LIFT.color); if (b.emissive && b.map) { b.emissive.setScalar(LIFT.glow); b.emissiveMap = b.map } lifted.set(m.uuid, b); lifted.set(b.uuid, b) }
    o.material = b
  })
}
// 画質「高」: 平らな発光をやめ、灯り・照り返し・縁の光で立体に見せる(work/look.mjs)。「中」は今までの lift のまま
const lookOf = new Map()
function dress(root) {
  lift(root); if (!LOOK) return
  root.traverse(o => {
    if (!o.isMesh || !o.material) return
    const dye = o.material.name.startsWith('Dye')
    // 卓の衣装だけに適用し、共有の素体や着せ替え用の材質には書き込まない。
    const m0 = dye ? o.material.clone() : o.material
    if (dye) { m0.metalness = 0; m0.roughness = .88; m0.envMapIntensity = .58 }
    let m = dye ? null : lookOf.get(m0.uuid)
    if (!m) { m = m0.clone(); m.name = m0.name; if (!dye) m.color.setScalar(1); person(m, dye ? { cloth: .92, fold: .0045, gain: .70 } : { cloth: .24, gain: .84 }); m.envMapIntensity = dye ? .58 : 1.55; if (!dye) lookOf.set(m0.uuid, m) }
    o.userData.lk = { hi: m, mid: m0, base: dye ? m0.color.clone() : null }; o.material = level() === 'high' ? m : m0
  })
}
// 正面に見える4席(k=3〜6)だけは、しわとカフスの形が残っている細かい版(_seat、本人の Rig を tools/mid.mjs で軽くしたもの)にする。画質「高」だけ。
// 絵(アトラス)は卓用の1枚をそのまま使う。先に卓用で座らせておき、届いたら着替えさせる
const FRONT = k => k >= 3 && k <= 6
async function loadSeat(base, data) {
  const out = { ...data }, L = new GLTFLoader()
  await Promise.all(Object.keys(data).filter(n => /^(mask|outfit)_/.test(n)).map(async n => {
    const g = await L.loadAsync(base + n + '_seat.glb'), dye = {}
    data[n].scene.traverse(o => { if (o.isMesh && o.material.name.startsWith('Dye')) dye.m = o.material })
    g.scene.traverse(o => { if (o.isMesh && o.material.name.startsWith('Dye') && dye.m) o.material = dye.m })
    out[n] = g
  }))
  return out
}
export const masksOf = spread   // 名札の丸い絵を、卓に座っている姿の仮面とそろえる
export function tableRigs({ scene, base, K, light = () => false }) {
  let data = null, loading = null, rigs = [], on = false, busyUntil = 0, prev = { no: null, labels: {}, phase: null }
  const tmpP = new T.Vector3(), tmpQ = new T.Quaternion()
  const trinkets = new TableTrinkets(scene, () => kick())   // 腕時計とピン(着けている人がいる時だけ)
  let hands = null, wait = new Map(), fine = null, fineTry = false, onFine = () => {}
  const wantFine = k => FRONT(k) && fine && LOOK && level() === 'high'
  const getFine = () => { if (fineTry || !LOOK || level() !== 'high' || !data) return; fineTry = true; loadSeat(base, data).then(d => { fine = d; onFine() }, e => console.warn('NOIR seat', e)) }
  const usable = () => !!hands && on && !light() && (typeof localStorage === 'undefined' || localStorage.noirHands !== '0')
  function load() { return loading ??= loadRig(base, true).then(d => { data = d; setTimeout(() => { try { hands = new TableHands({ anim: d.anim, unit: CLUB_SCALE * K }) } catch (e) { console.warn('NOIR hands', e) } }, 300); return d }) }
  // 人ごとの投げ方の癖(名前から決めるので、同じ人は同じ投げ方になる)
  const CARD_STYLES = ['spin', 'slide', 'muck2']
  function throwStyle(name, kind, count = 1) {
    let h = 11; for (const c of String(name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0
    if (kind === 'card') return CARD_STYLES[h % CARD_STYLES.length]
    if (kind === 'chip') return count === 1 ? (h & 1 ? 'flick' : 'toss') : count >= 4 ? 'drop' : 'toss'
    return null
  }
  // k 番目の人が、手で掴む動きを始める。始められないとき(人物がいない・動作中・重い)は null。呼んだ側は今までの動きにする
  function hand(k, o, now = performance.now()) {
    const r = rigs[k]; if (!usable() || !r?.p.root.visible || r.act && (now - r.act.t0) / 1000 < r.act.release + .05) return null
    const prevName = r.sit?.name ?? r.lastPose ?? null
    const tap = r.knock?.on ? hands.now(rigOf(r)) : null, was = r.sit?.drop(); r.knock?.stop(); put(r); let before = was || (r.act || tap ? hands.now(rigOf(r)) : null), a = null
    if (tap) for (const n in tap) if (/^(Right|Left)/.test(n)) before[n] = tap[n]                 // 叩いている途中なら、その手の形から次の動きへ
    const opt = o.style ? o : { ...o, style: throwStyle(r.name, o.kind, o.from?.length || 1) }
    try { r.act = null; a = hands.start(rigOf(r), opt, now) } catch (e) { console.warn('NOIR hand', e) }
    if (!a) return null
    a.before = before
    // 初期ポーズに戻さず、投げ・押しのフォロースルーから直接つぎの座り姿勢へつなぐ
    if (sits()) {
      const h = r.habit ??= habit(r.name, r.p.current?.mask), next = choose(h, prevName, watch != null && mate(k) === watch)
      if (next?.name) {
        const nextShape = shape(r, next.name, next.m)
        a.after = { name: next.name, m: next.m, shape: nextShape, qMap: Object.fromEntries(BONES.map((n, i) => [n, nextShape.q[i]])) }
      }
    }
    r.act = a; wait.delete(k); clearTimeout(r.later); if (!a.after) rest(k, a.dur * 1000 + 400 + Math.random() * 1200)
    if (o.kind === 'push') r.tension = 1
    if (gazeOn()) aim(k, o.kind === 'push' ? 'board' : o.kind === 'fold' ? 'own' : Math.random() < .55 ? 'board' : 'own', 0)
    if (r.p.now !== 'Idle') r.p.play('Idle', .2)
    busyUntil = Math.max(busyUntil, now + a.dur * 1000 + 300); kick(); return a
  }
  // となりの席との境(ひじが当たらないように)。左どなりは k+1、右どなりは k-1。人がいない側は null
  const wall = (k, n, side) => { const a = rigs[k], b = rigs[n]; if (!b?.p.root.visible) return null; const p = a.p.root.position, q = b.p.root.position, dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1; return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, nx: dx / l, nz: dz / l, busy: () => b.act ? hands.holding(b.act, side, performance.now()).busy : 0 } }
  const walls = k => (rigs[k].walls ??= { Left: wall(k, k + 1, 'Right'), Right: wall(k, k - 1, 'Left') })
  const rigOf = r => ({ root: r.p.root, bones: r.p.bones })
  // mixer は、手で書きかえた骨を自分では戻さない。次のコマの前に、mixer が書いた値へ戻しておく
  const put = r => { if (r.keep) { for (const [b, q] of r.keep) b.quaternion.copy(q); r.keep = null } r.sit?.put() }
  // k: 名前の枠の番号(1〜8)。guest: その席の Guest 0n の節(位置と向きを借りる)
  function ensure(k, guest, look) {
    if (!data || !guest) return null
    let r = rigs[k]; const seat = r?.act ? r.seat : !!wantFine(k), src = seat ? fine : data, key = (look ? look.mask + '/' + look.cloth : 'horse/suit') + (seat ? '/seat' : '')
    if (!r) {
      const p = createRig(src, look?.mask || 'horse', look?.cloth || 'suit')
      p.root.traverse(o => { if (o.isMesh) o.castShadow = false })
      guest.updateWorldMatrix(true, false); guest.matrixWorld.decompose(tmpP, tmpQ, new T.Vector3())
      p.root.position.copy(tmpP); p.root.quaternion.copy(tmpQ); p.root.scale.setScalar(CLUB_SCALE * K)
      p.root.translateZ(FWD * K)   // Guest より腕が短いので、手が卓のふちに届くよう少し前へ
      scene.add(p.root); r = rigs[k] = { p, key: null, dye: undefined }
    }
    if(r.pov!==guest.userData.pov){
      guest.updateWorldMatrix(true,false)
      guest.matrixWorld.decompose(tmpP,tmpQ,new T.Vector3())
      r.p.root.position.copy(tmpP);r.p.root.quaternion.copy(tmpQ)
      r.p.root.translateZ(FWD*K)
      r.pov=guest.userData.pov;r.walls=null;r.act=null;r.sit=null
    }
    if (look && r.key !== key) {
      if (r.key) { const old = r.p, p = createRig(src, look.mask, look.cloth); p.root.position.copy(old.root.position); p.root.quaternion.copy(old.root.quaternion); p.root.scale.copy(old.root.scale); p.root.visible = old.root.visible; old.root.removeFromParent(); old.dispose?.(); scene.add(p.root); r.p = p; r.dye = undefined }
      else r.p.wear(look.mask, look.cloth)
      r.p.root.traverse(o => { if (o.isMesh) o.castShadow = false })
      if (MERGE) mergeRig(r.p.root)
      dress(r.p.root)
      r.key = key; r.seat = seat; r.keep = null
    }
    const c = look ? (DYES[look.dye] || look.base || null) : null
    if (r.dye !== c) { r.p.color(c); r.dye = c; r.p.root.traverse(o => { const l = o.userData.lk; if (l?.base) for (const m of [l.hi, l.mid]) c ? m.color.set(c) : m.color.copy(l.base) }) }
    return r
  }
  function cue(k, clip, delay = 0) {
    const r = rigs[k]; if (!r?.p.root.visible) return
    const left = () => r.act ? r.act.t0 + r.act.dur * 1000 - performance.now() : 0   // 手の動きの途中なら、終わってから
    const len = { Peek: 2, Check: 1.2, Bet: 1.6, Fold: 1.3, Win: 2.3, Lose: 2.5 }[clip] || 1
    const go = () => { if (!r.p.root.visible) return; if (left() > 0) return void setTimeout(go, left() + 30); r.p.play(clip); r.clip = performance.now() + len * 1000; sitUp(k, .35); rest(k, len * 1000 + 600 + Math.random() * 5200); busyUntil = Math.max(busyUntil, performance.now() + len * 1000 + 400); kick() }
    if (delay > 800) setTimeout(() => sitUp(k, .7), delay - 550)   // 札を見る前に、先に座り直しておく
    delay ? setTimeout(go, delay) : go()
  }
  // ---- 待っている間の姿勢(poses.mjs)。番の人は、ふつうの座り方へ戻って動きを待つ。選ぶのに使うのは名前と時間だけ ----
  // 動いた人から順に、少しずつ時間をずらして楽な姿勢へ移る。ときどき1人だけ姿勢を変える(change。目線を変える時に合わせるので、描く時間はほとんど増えない)
  const HOLD = 9500; let lastMove = 0
  const sits = () => !!hands && on && !light() && (typeof localStorage === 'undefined' || localStorage.noirSit !== '0')
  const sitter = r => r.sit?.root === r.p.root ? r.sit : (r.sit = new Sitter(r.p.root, r.p.bones))
  const shape = (r, name, m) => { const key = name + m, c = r.shapes?.at === r.p.root.position.x ? r.shapes : (r.shapes = { at: r.p.root.position.x }); return c[key] ??= solve(hands, r.p.root, name, m) }
  function pose(k, name, m = 1, sec = 1.5, now = performance.now(), fromMap = null) {   // name が null なら、ふつうの座り方へ
    const r = rigs[k]; if (!r?.p.root.visible || !hands || r.act) return false; const s = sitter(r); if (!name && !s.on) return false
    s.go(name, name ? shape(r, name, m) : null, lean => shape(r, lean ? 'tuck' : 'lift', 1), sec, now, fromMap); if (name) r.lastPose = name; r.since = lastMove = now; busyUntil = Math.max(busyUntil, now + sec * 1000 + 80); kick(); return true
  }
  // 初期ポーズ(null)へは戻さず、後傾姿勢のときだけ前のめりの待機姿勢(prowl / side / clasp)へ滑らかに移す
  const READY = ['prowl', 'side', 'clasp', 'steeple']
  const sitUp = (k, sec) => {
    const r = rigs[k], s = r?.sit; clearTimeout(r?.later)
    if (!s?.name || !LEAN.has(s.name)) return
    const h = r.habit ??= habit(r.name, r.p.current?.mask), pick = h.like.find(n => !LEAN.has(n)) || READY[k % READY.length]
    pose(k, pick, h.m, sec)
  }
  function rest(k, ms) {   // ms ミリ秒たったら楽な姿勢へ。ほかの人と動き始めが重なる時は、少し待つ
    const r = rigs[k]; if (!r) return; clearTimeout(r.later)
    r.later = setTimeout(function go() { const now = performance.now(), gap = lastMove + 700 - now; if (!sits() || !r.p.root.visible || r.act || k === watch) return; if (gap > 0 || now < (r.clip || 0)) return void (r.later = setTimeout(go, Math.max(gap, 200) + Math.random() * 300)); relax(k, now) }, ms)
  }
  // すぐとなりの席(奥の2人組)。となりの番が来たら、ついていたひじを引いて場所をあける
  const mate = k => [k - 1, k + 1].find(j => rigs[j]?.p.root.visible && rigs[k] && rigs[j].p.root.position.distanceTo(rigs[k].p.root.position) < 4.1)
  function relax(k, now) { const r = rigs[k], h = r.habit ??= habit(r.name, r.p.current?.mask), c = choose(h, r.sit?.name ?? r.lastPose ?? null, watch != null && mate(k) === watch); pose(k, c.name, c.m, (r.sit?.name ? 1.9 : 1.5) * h.slow, now) }
  function change(k, now) { if (!sits() || now - (rigs[k].since ?? 0) < HOLD || rigs[k].act || now < (rigs[k].clip || 0)) return false; relax(k, now); return true }
  // ---- 視線(首と頭だけ。手・腕・腰は動かさないので、掴む・投げる動きの位置は変わらない) ----
  // 番の人の方を見る。ときどき隣や自分の札、場の札に目をやる。人ごとに始まる時刻・速さ・首のかしげ方を少しずつ変える
  const H = 1.25 - .744, gv = new T.Vector3(), gq = new T.Quaternion(), gp = new T.Quaternion(), ge = new T.Euler(), rq = new T.Quaternion()
  let watch = null
  const headAt = k => k === 0 ? gv.set(0, 1.7, 7.4) : rigs[k] ? gv.copy(rigs[k].p.root.position).setY(H * CLUB_SCALE * K) : gv.set(0, 0, -.4)
  const rnd = (k, n) => { const x = Math.sin(k * 91.7 + n * 47.3) * 43758.5; return x - Math.floor(x) }
  function aim(k, at, delay = 0) {   // at: 席の番号、または 'board' / 'own'
    const r = rigs[k]; if (!r) return; const p = r.p.root.position, u = CLUB_SCALE * K
    if (at === 'own') gv.set(p.x * .62, 0, p.z * .62); else if (at === 'board') gv.set((rnd(k, 3) - .5) * 1.5, 0, .4); else headAt(at)
    gv.sub(p); gv.y -= H * u; gv.applyQuaternion(gq.copy(r.p.root.quaternion).invert())
    const g = r.g ??= { y: 0, p: 0 }; g.next = { y: Math.max(-.9, Math.min(.9, Math.atan2(gv.x, gv.z) * .82)), p: Math.max(-.12, Math.min(.42, -Math.atan2(gv.y, Math.hypot(gv.x, gv.z)) * .55)), t: performance.now() + delay }
    busyUntil = Math.max(busyUntil, g.next.t + 750); kick()
  }
  const gazeOn = () => LOOK && on && !!data && !light()
  function gaze(k) { const old = watch; watch = k; if (k) { sitUp(k, .7); const j = mate(k), n = rigs[j]?.sit?.name; if (n && !LEAN.has(n) && !rigs[j].act) pose(j, 'back', 1, .95) } if (old && old !== k) rest(old, 1400 + Math.random() * 2600); if (!gazeOn()) return; for (let i = 1; i < 9; i++) if (rigs[i]?.p.root.visible) aim(i, k == null || i === k ? (i === k ? 'own' : 'board') : rnd(i, k) < .72 ? k : 'board', 80 + rnd(i, k + 5) * 520) }
  // 待っている間の小さな動き(1〜2人が目線を変え、少しして戻る)。呼ぶ間隔は table.js が決める
  function life(n) {
    if (!gazeOn()) return 0; const list = []; for (let k = 1; k < 9; k++) if (rigs[k]?.p.root.visible && !rigs[k].act && k !== watch) list.push(k)
    for (let i = 0; i < 2 && list.length; i++) { const k = list.splice(Math.floor(Math.random() * list.length), 1)[0], c = Math.random(), nb = k + (Math.random() < .5 ? -1 : 1); aim(k, c < .35 ? 'own' : c < .6 ? 'board' : c < .85 && rigs[nb]?.p.root.visible ? nb : watch ?? 'board', i * 350); if (!i && Math.random() < .5 && change(k, performance.now())) return 1700 }   // 姿勢を変えた時は、動いているのを1人だけにし、次までの間も空ける(描く時間を増やさない)
  }
  function turn(r, k, dt, now) {
    const g = r.g; if (!g) return; if (g.next && now >= g.next.t) { g.ty = g.next.y; g.tp = g.next.p; g.next = null }
    if (g.ty != null) { const e = 1 - Math.exp(-Math.min(dt, .1) / (.13 + rnd(k, 1) * .09)); g.y += (g.ty - g.y) * e; g.p += (g.tp - g.p) * e }
    const w = r.act ? .45 : r.sit?.look ?? 1, roll = (rnd(k, 2) - .5) * .1; r.keep ??= []
    for (const [name, m] of [['mixamorigNeck', .38], ['mixamorigHead', .62]]) {
      const b = r.p.bones[name]; if (!b) continue; if (!r.keep.some(x => x[0] === b)) r.keep.push([b, b.quaternion.clone()])
      b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(gp); rq.copy(r.p.root.quaternion)
      gq.copy(rq).multiply(tmpQ.setFromEuler(ge.set(g.p * m * w, g.y * m * w, roll * m, 'YXZ'))).multiply(rq.invert())   // 人物の向きを基準にした回転
      b.quaternion.premultiply(tmpQ.copy(gp).invert().multiply(gq).multiply(gp))
    }
  }
  // ---- チェックで卓を2回叩く(geki/knock.mjs)。動きの部品が決めた量を、今の姿勢の右腕に足す。onTap(何打目, 叩いた所) ----
  const ARM_AT = BONES.map((n, i) => n.startsWith('Right') ? i : -1).filter(i => i >= 0), X = new T.Vector3(1, 0, 0), kq = new T.Quaternion()
  function knock(k, onTap) {
    const r = rigs[k]; if (!usable() || !r?.p.root.visible || r.act) return false
    const c = r.knock ??= new CheckMotionController({ isThirdPerson: true }); c.onTap = n => { const b = r.p.bones.mixamorigRightHandMiddle2; b.updateWorldMatrix(true, false); onTap(n, b.getWorldPosition(new T.Vector3())) }
    shape(r, 'knock', 1); c.play(); sitUp(k, .45); rest(k, 900 + Math.random() * 1800); busyUntil = Math.max(busyUntil, performance.now() + 750); kick(); return true
  }
  function tapping(r, dt) {
    const o = r.knock.update(dt), K = shape(r, 'knock', 1), B = r.p.bones; if (!o.reach) return
    for (const i of ARM_AT) { const b = B['mixamorig' + BONES[i]]; if (!b) continue; if (!r.keep.some(x => x[0] === b)) r.keep.push([b, b.quaternion.clone()]); b.quaternion.slerp(K.q[i], o.reach) }
    turnBone(r, B.mixamorigRightForeArm, kq.setFromAxisAngle(X, -Math.asin(Math.min(.9, o.lift / .235)) - o.pitch * Math.PI / 180)); turnBone(r, B.mixamorigRightHand, kq.setFromAxisAngle(X, -(o.wrist + 5.4 * o.reach) * Math.PI / 180))   // 叩く形は、手首 -5° の時に布へ着く
  }
  // ---- 呼吸と体の揺れ(背骨だけ。腕の付け根で打ち消すので、手はほとんど動かない)。人の質感の担当が作った動き(people-look)から、座り直しを除いて使っている ----
  // 描いている間だけ進む自分の時計(r.bt)を使う。呼吸のために描く回数は増やさない。周期と始まりは人ごとに変え、手の動きの間は弱める
  const bq = new T.Quaternion(), bAll = new T.Quaternion(), bRoot = new T.Quaternion(), sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x) }
  function turnBone(r, b, q) {   // 人物の向きを基準にした回転 q を、骨 b に足す
    if (!r.keep.some(x => x[0] === b)) r.keep.push([b, b.quaternion.clone()])
    b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(gp); bRoot.copy(r.p.root.quaternion)
    gq.copy(bRoot).multiply(q).multiply(bRoot.invert()); b.quaternion.premultiply(tmpQ.copy(gp).invert().multiply(gq).multiply(gp))
  }
  function breathe(r, k, dt, now) {
    const step = Math.min(dt, .1), ten = r.tension = r.tension ? (r.tension *= Math.exp(-step / 7)) < .01 ? 0 : r.tension : 0
    const pace = (r.habit?.slow || 1) / (1 + ten * .22)
    r.bt = (r.bt ?? rnd(k, 12) * 9) + step / pace; const calm = !r.act && now > (r.clip || 0); r.bw = (r.bw ?? 0) + ((calm ? 1 : 0) - (r.bw ?? 0)) * (1 - Math.exp(-step / (calm ? .5 : .12))); if (r.bw < .01) return
    const t = r.bt, u = (t / (3.3 + rnd(k, 11) * 1.5)) % 1, br = u < .4 ? sm(u / .4) : 1 - sm((u - .4) / .6)
    const s1 = Math.sin(t * 6.2832 / (7.5 + 4 * rnd(k, 13)) + k * 2.1)
    const s2 = Math.sin(t * 6.2832 / (11.7 + 3.2 * rnd(k, 14)) + k * 1.3)
    const S = r.p.bones, w = r.bw, brW = w * (1 + ten * .55), lk = r.sit ? r.sit.look : 1
    // 胸の呼吸 + 腕を戻して手先を卓に固定
    bq.setFromEuler(ge.set(-(.017 + .008 * rnd(k, 16)) * br * brW, .007 * s1 * w, -.003 * s1 * w, 'YXZ')); turnBone(r, S.mixamorigSpine2, bq); bAll.copy(bq).invert()
    for (const n of ['mixamorigLeftArm', 'mixamorigRightArm']) turnBone(r, S[n], bAll)
    // 肩のわずかな呼吸連動
    if (S.mixamorigLeftShoulder) { bq.setFromEuler(ge.set(0, 0, .011 * br * brW, 'YXZ')); turnBone(r, S.mixamorigLeftShoulder, bq) }
    if (S.mixamorigRightShoulder) { bq.setFromEuler(ge.set(0, 0, -.011 * br * brW, 'YXZ')); turnBone(r, S.mixamorigRightShoulder, bq) }
    // 腰の低周波な重心揺れ + 頭の微細な生体ゆらぎ
    if (S.mixamorigSpine) { bq.setFromEuler(ge.set(.006 * s2 * w, .008 * s1 * w, .005 * s2 * w, 'YXZ')); turnBone(r, S.mixamorigSpine, bq) }
    if (S.mixamorigHead && lk > .05) { bq.setFromEuler(ge.set(.008 * br * brW * lk, .011 * s2 * w * lk, .006 * s1 * w * lk, 'YXZ')); turnBone(r, S.mixamorigHead, bq) }
    // ---- 待機中の落ち着かない仕草(チップスタック弄り・トランプの角触り・指先トントン) ----
    const fg = FIDGET[r.sit?.name]
    if (fg && !r.knock?.on && !r.sit?.moving && w > .2) {
      const fw = w * (1 + ten * .35), ph = k * 1.9 + rnd(k, 17) * 6.28
      const rotLocal = (b, rx, ry, rz) => {
        if (!b) return
        if (!r.keep.some(x => x[0] === b)) r.keep.push([b, b.quaternion.clone()])
        b.quaternion.multiply(bq.setFromEuler(ge.set(rx, ry, rz, 'XYZ')))
      }
      // チップ遊び: スタックの上で手首を細かく揺らし、指先でチップを割る/転がす/トントン叩く
      const playChips = side => {
        const pfx = 'mixamorig' + side + 'Hand', sg = side === 'Right' ? 1 : -1
        const burst = Math.pow(Math.max(0, Math.sin(t * .78 + ph)), 2) // ときどき集中してシャッフルする緩急
        const f1 = Math.sin(t * 5.2 + ph) * (.35 + .65 * burst) * fw
        const f2 = Math.sin(t * 7.8 + ph + 1.1) * (.3 + .7 * burst) * fw
        rotLocal(S[pfx], f1 * .065, 0, sg * f2 * .055)
        rotLocal(S[pfx + 'Index1'], f1 * .16, 0, 0); rotLocal(S[pfx + 'Index2'], f2 * .14, 0, 0)
        rotLocal(S[pfx + 'Middle1'], -f2 * .15, 0, 0); rotLocal(S[pfx + 'Middle2'], f1 * .13, 0, 0)
        rotLocal(S[pfx + 'Ring1'], f1 * .12, 0, 0)
        rotLocal(S[pfx + 'Thumb1'], sg * f2 * .11, 0, sg * f1 * .09)
      }
      // トランプ触り: 伏せ札の角をそっと押さえ、軽くめくりかけては戻す落ち着かない仕草
      const touchCards = side => {
        const pfx = 'mixamorig' + side + 'Hand', sg = side === 'Right' ? 1 : -1
        const peekWave = Math.pow(Math.max(0, Math.sin(t * 1.45 + ph)), 3) * fw
        const tap = Math.sin(t * 4.4 + ph + .6) * fw
        rotLocal(S[pfx], -peekWave * .09 + tap * .03, sg * peekWave * .05, sg * tap * .035)
        rotLocal(S[pfx + 'Index1'], -peekWave * .18 + tap * .06, 0, 0)
        rotLocal(S[pfx + 'Index2'], peekWave * .15, 0, 0)
        rotLocal(S[pfx + 'Middle1'], -peekWave * .12 - tap * .05, 0, 0)
        rotLocal(S[pfx + 'Thumb1'], 0, 0, sg * peekWave * .14)
      }
      if (fg === 'chips') playChips('Right')
      else if (fg === 'chipsL') playChips('Left')
      else if (fg === 'cards') touchCards('Right')
      else if (fg === 'both') { playChips('Right'); touchCards('Left') }
      else if (fg === 'fingers') {
        const tap = Math.sin(t * 4.8 + ph) * fw
        rotLocal(S.mixamorigRightHandIndex1, tap * .13, 0, 0); rotLocal(S.mixamorigLeftHandIndex1, -tap * .13, 0, 0)
        rotLocal(S.mixamorigRightHandMiddle1, -tap * .09, 0, 0); rotLocal(S.mixamorigLeftHandMiddle1, tap * .09, 0, 0)
      }
    }
  }
  let kick = () => {}
  return {
    get active() { return on && !!data },
    get loaded() { return !!data },
    // 名前の枠を顔に重ねないため: k 番目の席の人物(出ていなければ null)
    rigOf(k) { const r = rigs[k]; return on && r && r.p.root.visible ? r.p.root : null },
    fidgetOf(k) { const r = rigs[k]; return on && r && r.p.root.visible && !r.act && !r.sit?.moving ? FIDGET[r.sit?.name] || null : null },
    load,
    hand,
    get hands() { return usable() },
    actOf(k, kind) { const a = rigs[k]?.act; return a && a.kind === kind ? a : null },
    // 賭けた人のうち、チップを手で掴まなかった人は、今までの動きにする(table.js がチップを並べたあとに呼ぶ)
    flush() { for (const [k, clip] of wait) cue(k, clip); wait.clear() },
    onKick(fn) { kick = fn },
    onFine(fn) { onFine = fn },
    gaze, life, pose,
    // 相手がチェックした。手で叩けない時(重い・画質「低」)は、今までの Check の動きにして false を返す(波紋と音は table.js が鳴らす)
    check(k, onTap) { if (!on || !data) return false; if (knock(k, onTap)) return true; cue(k, 'Check'); return false },
    // 画質や会場の切り替え。false の間は Guest(今の人物)を出す
    enable(v) { on = v; for (const r of rigs) if (r) r.p.root.visible = r.p.root.visible && v; if (!v) trinkets.wear([]) },
    // 席の状態から人物を出し入れし、動きを決める。guests[k] は会場の Guest 節、occ は埋まっている枠
    update(s, guests, spotOf, muck) {
      if (!on || !data || !s?.seats || s.me == null) return
      getFine()
      const seen = new Set(), looks = spread(s)
      for (const p of s.seats) {
        const k = ((p.seat - s.me) % 9 + 9) % 9; if (!k) continue
        seen.add(k); const r = ensure(k, guests?.[k], looks.get(p.seat)); if (r) { if (!r.p.root.visible || r.name !== p.name) { r.name = p.name; r.habit = null; if (k !== watch) rest(k, 160 + k * 140) } r.p.root.visible = true }
      }
      for (let k = 1; k < 9; k++) if (rigs[k] && !seen.has(k)) rigs[k].p.root.visible = false
      for (const r of rigs) if (r) r.walls = null
      trinkets.wear(s.seats.flatMap(p => { const r = rigs[((p.seat - s.me) % 9 + 9) % 9], l = p.seat !== s.me && p.rig, c = l?.cloth || r?.p.current?.cloth; return r && r.p.root.visible && (l?.watch || l?.pin || c === 'suit') ? [{ bones: r.p.bones, watch: l?.watch, pin: l?.pin, cloth: c }] : [] }))
      const fresh = s.no !== prev.no
      for (const p of s.seats) {
        const k = ((p.seat - s.me) % 9 + 9) % 9; if (!k) continue
        const old = prev.labels[p.seat]; prev.labels[p.seat] = p.label
        if (fresh) { if (prev.no != null && !p.fold) cue(k, 'Peek', 1200 + k * 90); continue }
        if (old === p.label || !p.label) continue
        if (p.label === 'FOLD') { const h = spotOf?.(k), yaw = h && (h.yaw ?? Math.atan2(h.x, h.z)); if (!h || !hand(k, { kind: 'card', from: [{ x: h.x, z: h.z, yaw }], to: muck })) cue(k, 'Fold') }
        else if (/^(CALL|BET|RAISE|ALL IN)/.test(p.label)) wait.set(k, 'Bet')
      }
      if (s.phase === 'end' && prev.phase !== 'end' && !fresh) {
        const won = new Set((s.pots || []).filter(x => !x.refund).flatMap(x => x.winners || []))
        for (const p of s.seats) { const k = ((p.seat - s.me) % 9 + 9) % 9; if (k && !p.fold) cue(k, won.has(p.name) ? 'Win' : 'Lose', 300) }
      }
      prev.no = s.no; prev.phase = s.phase
    },
    // 毎コマ: 動きの間だけ true を返して描き直しを続ける
    step(dt, now = performance.now()) {
      if (!on || !data) return false
      const look = gazeOn()
      for (let k = 1; k < rigs.length; k++) { const r = rigs[k]; if (!r?.p.root.visible) continue
        put(r); r.p.mixer.update(dt)
        if (r.act) {
          r.keep = hands.bones(rigOf(r))
          if (!hands.step(rigOf(r), r.act, now)) {
            const next = r.act.after
            put(r); r.act = null
            if (next?.shape) { sitter(r).hold(next.name, next.shape); r.lastPose = next.name; r.since = now }
          }
        }
        const s = r.sit; if (s && (s.on || s.slide)) s.save()
        if (!s?.to || s.moving) { const a = r.act, b = r.p.bones; r.keep ??= []; r.deep = clearRail(b, s => a ? hands.holding(a, s, now) : FREE, o => { if (!r.keep.some(x => x[0] === o)) r.keep.push([o, o.quaternion.clone()]) }, walls(k)) }   // 前腕を木枠の上に通す
        if (s && (s.on || s.slide)) s.write(now, dt)
        r.keep ??= []; if (look) breathe(r, k, dt, now)
        if (r.knock?.on) tapping(r, dt)
        if (look) turn(r, k, dt, now)
      }
      return performance.now() < busyUntil
    },
    // 試験用: 各席の腰と右手の位置(卓面 y=0、卓の中心が原点)
    probe() { const v = new T.Vector3(); return rigs.map((r, k) => r && { k, root: r.p.root.position.toArray().map(x => +x.toFixed(2)), hand: (r.p.bones.mixamorigRightHand?.getWorldPosition(v).toArray() || []).map(x => +x.toFixed(2)) }).filter(Boolean) },
    meshes() { const r = rigs.find(Boolean); const out = []; r?.p.root.traverse(o => { if (o.isMesh) out.push([o.name, o.visible, o.material.name, (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3]) }); return out },
    // 試験用: 全員に同じ動きをさせる
    test(clip) { for (let k = 1; k < 9; k++) cue(k, clip) },
    stats() { let n = 0, tris = 0; for (const r of rigs) if (r?.p.root.visible) { n++; r.p.root.traverse(o => { if (o.isMesh && o.visible) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 }) } return { seats: n, tris } }
  }
}
