// 本人の NOIR9-Rig(着席の骨格つきキャラ)を読み込み、仮面と衣装を着せ替える部品。ラウンジと卓の両方から使う。
// 元は本人の assemble.mjs(Three.js r170 向け)。読み込み方と再バインドの手順はそのままで、次を足した:
//   - 画質ごとに1回だけ読み込む(loadRig の結果を使い回す)
//   - 動き(Idle 以外)は1回再生して Idle に戻る(README の「実戦では LoopOnce」)
//   - 帽子や王冠を付ける場所(頭の骨の子)を返す
// GLB の置き場所: サーバーの /avatars/、アプリでは avatars/ 。卓用は _lod 付き(1人約8,300三角形)。
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'

export const MASKS = ['horse', 'jackal', 'owl', 'fox']
export const CLOTHES = ['suit', 'jacket', 'tank']
export const MASK_NAMES = { horse: '馬', jackal: 'ジャッカル', owl: '白梟', fox: '紅狐' }
export const CLOTH_NAMES = { suit: 'スーツ', jacket: '立ち襟', tank: 'タンクトップ' }
export const CLIPS = ['Idle', 'Peek', 'Check', 'Bet', 'Fold', 'Win', 'Lose']
// 骨格の寸法は実物のメートル(卓面 0.744m)。会場(NOIR-Club)は卓面 1.103 なので、会場に置くときはこの倍率をかける
export const CLUB_SCALE = 1.103 / .744

const loaded = new Map()
// low=true で卓用(_lod)。base は GLB の置き場所('avatars/' か '/avatars/')
export function loadRig(base = 'avatars/', low = false) {
  const key = base + (low ? ':lod' : '')
  if (!loaded.has(key)) loaded.set(key, read(base, low).catch(e => { loaded.delete(key); throw e }))
  return loaded.get(key)
}
async function read(base, low) {
  const suffix = low ? '_lod' : '', loader = new GLTFLoader(), cache = {}, out = {}
  const names = ['body', ...MASKS.map(s => 'mask_' + s), ...CLOTHES.map(s => 'outfit_' + s), 'anim']
  await Promise.all(names.map(async name => {
    const file = base + name + (name === 'anim' ? '' : suffix) + '.glb'
    out[name] = await loader.loadAsync(file)
  }))
  // 同じ画質のアトラス(色・粗さ/金属)は1組だけ使う
  for (const name of names) out[name].scene.traverse(o => {
    if (!o.isSkinnedMesh) return
    const m = o.material
    for (const field of ['map', 'roughnessMap', 'metalnessMap']) {
      if (!m[field]) continue
      const k = field === 'map' ? 'color' : 'orm'
      if (!cache[k]) cache[k] = m[field]
      else if (m[field] !== cache[k]) { m[field].dispose(); m[field] = cache[k] }
    }
  })
  return out
}

// 1人分を作る。同じ data から何人でも作れる(9席なら9回)
export function createRig(data, mask = 'horse', outfit = 'suit') {
  const root = clone(data.body.scene), bones = {}
  let atlas
  root.traverse(o => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) { o.castShadow = true; o.frustumCulled = false; if (o.material.name === 'NOIR_Atlas') atlas = o.material } })
  const mixer = new T.AnimationMixer(root), clips = data.anim.animations
  let parts = [], active = null, dyeColor = null, now = { mask, outfit }
  function wear(head, dress) {
    for (const p of parts) p.removeFromParent()
    parts = []; now = { mask: head, outfit: dress }
    root.getObjectByName('BaseHead').visible = !head
    root.getObjectByName('BaseTorso').visible = !dress
    let dye
    for (const n of [head && 'mask_' + head, dress && 'outfit_' + dress].filter(Boolean)) {
      data[n].scene.updateMatrixWorld(true)
      data[n].scene.traverse(o => {
        if (!o.isSkinnedMesh) return
        const q = o.clone(false)
        if (q.material.name === 'NOIR_Atlas' && atlas) q.material = atlas
        if (q.material.name.startsWith('Dye')) q.material = dye ??= q.material.clone()
        q.matrix.copy(o.matrixWorld); q.matrix.decompose(q.position, q.quaternion, q.scale)
        q.bind(new T.Skeleton(o.skeleton.bones.map(b => bones[b.name]), o.skeleton.boneInverses), o.bindMatrix)
        q.castShadow = true; q.frustumCulled = false; q.userData.part = n
        parts.push(q); root.add(q)
      })
    }
    if (dyeColor) color(dyeColor)
  }
  // 動き: Idle はくり返し、ほかは1回で Idle に戻る
  function play(name, fade = .15) {
    const clip = T.AnimationClip.findByName(clips, name) || T.AnimationClip.findByName(clips, 'Idle')
    const act = mixer.clipAction(clip)
    act.setLoop(name === 'Idle' ? T.LoopRepeat : T.LoopOnce, Infinity); act.clampWhenFinished = name !== 'Idle'
    if (active && active !== act) active.fadeOut(fade)
    active = act.reset().fadeIn(fade).play()
    return active
  }
  mixer.addEventListener('finished', e => { if (e.action === active && e.action.getClip().name !== 'Idle') play('Idle', .3) })
  // 衣装の Dye_ の色だけを変える(null で元の色)
  function color(hex) { dyeColor = hex; for (const p of parts) if (p.material.name.startsWith('Dye')) { if (!p.userData.base) p.userData.base = p.material.color.clone(); hex ? p.material.color.set(hex) : p.material.color.copy(p.userData.base) } }
  wear(mask, outfit); play('Idle', 0)
  const head = bones.mixamorigHead || Object.values(bones).find(b => /Head$/.test(b.name))
  return { root, mixer, bones, head, clips, play, wear, color, get now() { return active?.getClip().name }, get current() { return { ...now } }, dispose() { mixer.stopAllAction(); root.removeFromParent() } }
}

// 台帳のアイテムから、仮面と衣装の型を選ぶ(アバター = 仮面、衣装の cut = 型)
export function maskOf(avatarLook = {}) { return avatarLook.mask && MASKS.includes(avatarLook.mask) ? avatarLook.mask : MASKS[(avatarLook.face ?? 0) % MASKS.length] }
export function clothOf(outfitLook = {}) {
  const c = outfitLook.cut
  if (outfitLook.rig && CLOTHES.includes(outfitLook.rig)) return outfitLook.rig
  return c === 'knit' ? 'tank' : c === 'jacket' || c === 'vest' ? 'jacket' : 'suit'
}

// 王冠(本人の Regalia、接地面が原点・幅約0.24m)を頭の骨に載せる位置: [x, y, z, 大きさ]。耳の間に収まるよう仮面ごとに合わせた
export const CROWN_FIT = { horse: [0, .2, -.02, .75], jackal: [0, .19, 0, .7], owl: [0, .2, .02, .95], fox: [0, .19, 0, .75] }
// 衣装の色(Dye_)。0 は衣装そのままの色
export const DYES = [null, '#141214', '#2b2a2c', '#1c2740', '#123b2e', '#4a3426', '#6e1f2a', '#e9e0cc', '#b08a4a']
