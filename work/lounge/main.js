// ラウンジの画面: アカウント(ゲスト登録・引き継ぎ)、アイテム一覧、試着・装備・取り消し・初期装備、展示エリアの切り替え。
// 所有と装備の確定はサーバー(/api)が決める。ここでの試着は画面の中だけで、保存されない。
import * as T from 'three'
import { LoungeScene, STATIONS } from './scene.js'
import { Avatar, EMOTE_OWN, SKIN, HAIR } from './avatar.js'
import { GuestAvatar, MASK } from './guest.js'
import { RigAvatar } from './rig-avatar.js'
import { loadRig, maskOf, MASK_NAMES, DYES } from '../avatar/noir-rig.mjs'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { chipStack, cardPair, pokerTable, frameModel, plate, trophy, FxPreview } from './props.js'
import { initMobile, server, renderScale, useShadows, level } from '../mobile.mjs'

initMobile()
const $ = id => document.getElementById(id)
const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const LS = localStorage, srv = server(), base = srv.app ? '' : '/'
const RAR = { COMMON: '#8d8f94', RARE: '#4f86d9', EPIC: '#9a63d6', LEGENDARY: '#d4ad62', MYTHIC: '#c9413e' }
const OBTAIN = { starter: '初期配布', free: 'ラウンジで受け取り', pass_free: 'シーズンパス(無料)', pass_premium: 'シーズンパス(プレミアム)', ranking: 'ランキング報酬', achievement: '実績', event: 'イベント' }

// 展示エリアごとに出す一覧(カテゴリー)
const PANELS = {
  avatar: [['avatars', '体']],
  closet: [['outfits', '衣装'], ['shoes', '靴'], ['hats', '帽子'], ['eyewear', 'サングラス'], ['watches', '時計'], ['rings', '指輪']],
  face: [['hairstyles', '髪型'], ['_custom', '顔・肌・体型']],
  frames: [['frames', 'フレーム'], ['nameplates', 'ネームプレート'], ['backgrounds', '背景']],
  vault: [['chips', 'チップ']],
  cards: [['cards', 'カード']],
  table: [['tables', 'テーブル']],
  trophies: [['titles', '称号']],
  stage: [['emotes', 'エモート'], ['winfx', '勝利演出'], ['allinfx', 'オールイン演出']],
}
// Rig の仮面の見本の色(一覧の色の帯)と、Rig の席の位置(会場の席の基準から前後に)
const MASK_SW = { horse: 'linear-gradient(135deg,#5a3a22,#d8c08a)', jackal: 'linear-gradient(135deg,#151518,#d8c08a)', owl: 'linear-gradient(135deg,#efe9dc,#d8c08a)', fox: 'linear-gradient(135deg,#b3202a,#efe9dc)' }
const RIG_SEAT_DZ = .2
const DYE_NAMES = ['そのまま', '黒', '炭', '紺', '深緑', '焦茶', 'ワイン', '生成り', '金茶']
const OPTIONAL = new Set(['hat', 'eyewear', 'watch', 'ring'])

let catalog = null, byId = new Map(), me = null, offline = false, token = LS.noirToken || null
let saved = {}, trial = {}, tab = null, avatarSettings = null

const q = level()
const scene = new LoungeScene($('view'), { quality: q, scale: renderScale(false), shadows: useShadows(false) })
let avatar = new Avatar(); scene.podium.add(avatar.root)
// 画質「中」「高」: 本人の NOIR-Club を部屋に、本人の NOIR9-Rig(骨格つき・着席)を中央のアバターにする。
// Rig を読めないときは NOIR-Nine のキャラ(Guest 01)。画質「高」は更衣室用、「中」は卓用(_lod)の形を使う。
// 読めないとき(古い端末・通信の失敗)はコードで作った仮の部屋と人物のまま
if (q !== 'low') {
  const load = url => new Promise((ok, ng) => new GLTFLoader().load(url, g => ok(g.scene), undefined, ng))
  const rigData = loadRig('avatars/', q !== 'high').catch(e => { console.warn('Rig を読めませんでした', e); return null })
  Promise.all([load('noir-club.glb'), load('noir-guests.glb'), rigData]).then(([club, guests, rig]) => {
    scene.useClub(club)
    const glbCache = new Map(), loadGlb = url => { if (!glbCache.has(url)) glbCache.set(url, load(url)); return glbCache.get(url) }
    const ga = rig ? new RigAvatar(rig, { pos: [0, 0, scene.seatZ + RIG_SEAT_DZ], rotY: Math.PI }, loadGlb) : new GuestAvatar(guests, { pos: [0, 0, scene.seatZ], rotY: Math.PI }, loadGlb)
    scene.rigMode = !!rig
    // トロフィーの棚の真ん中に本人の Regalia のトロフィー(Open)を飾る
    loadGlb('regalia/Open.glb').then(o => {
      const g = new T.Group(), ped = new T.Mesh(new T.CylinderGeometry(.2, .24, .95, 40), new T.MeshStandardMaterial({ color: '#0d0c0e', roughness: .25, metalness: .3 }))
      ped.position.y = .475; ped.castShadow = ped.receiveShadow = true; const t = o.clone(true); t.position.y = .95; t.traverse(m => { if (m.isMesh) m.castShadow = true })
      g.add(ped, t); g.position.set(0, 0, .8); scene.furn.trophies.add(g)
    }).catch(() => {})
    avatar.root.removeFromParent(); scene.scene.add(ga.root); avatar = ga
    // 仮面の下の髪と顔は見えないので、「仮面と小物」の展示では帽子・サングラス・仮面の色を選ぶ
    PANELS.face = [['hats', '帽子'], ['eyewear', 'サングラス'], ['_custom', rig ? '衣装の色' : '仮面の色']]
    if (rig) {
      STATIONS.face.label = '帽子と色'; PANELS.avatar = [['avatars', '仮面']]
      // Rig は席が少し奥で、座ると頭が低い。仮面を選びやすいよう、腰から王冠の上までが入る距離まで寄せる
      const z = scene.seatZ + RIG_SEAT_DZ
      STATIONS.avatar.eye = [-.32, 2.2, z - 2.15]; STATIONS.avatar.at = [-.32, 1.8, z]
      if (scene.station === 'avatar') scene.go('avatar')
    }
    $('stations').querySelector('[data-k="face"]').textContent = STATIONS.face.label
    if (scene.station === 'face') openStation('face')
    if (me) wear(current())
  }).catch(e => console.warn('会場を読めませんでした', e))
}
const fx = new FxPreview(scene.scene, new T.Vector3(0, 1.2, 0))
scene.anims.add(dt => { avatar.update(dt); fx.update(dt) })
const fit = () => scene.resize(innerWidth, innerHeight); addEventListener('resize', fit); fit()

// 描画: 画面が裏に回ったら止める
let last = performance.now(), running = true
function frame(now) { if (!running) return; const d = (now - last) / 1000; scene.render(Math.min(.05, d), Math.min(.3, d)); last = now; requestAnimationFrame(frame) }
document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running) { last = performance.now(); requestAnimationFrame(frame) } })
requestAnimationFrame(frame)

// 操作: ドラッグで視点(アバターの前ではアバターを回す)、ピンチ・ホイールで拡大縮小
{
  const el = $('view'), pts = new Map(); let pinch = 0
  el.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId) })
  el.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); pts.set(e.pointerId, [e.clientX, e.clientY]); const [c, d] = [...pts.values()]; const d1 = Math.hypot(c[0] - d[0], c[1] - d[1]); if (pinch) scene.zoom(d0 / d1); pinch = 1; return }
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY])
    if (STATIONS[scene.station].spin && Math.abs(dx) > Math.abs(dy)) avatar.root.rotation.y += dx * .012
    else scene.drag(dx, dy)
  })
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0 }
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  el.addEventListener('wheel', e => { e.preventDefault(); scene.zoom(e.deltaY > 0 ? 1.08 : .93) }, { passive: false })
}

// --- 通信 ---
async function api(path, body) {
  const r = await fetch(srv.http + '/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const e = new Error(j.error || '通信できませんでした'); e.status = r.status; e.offline = j.offline; throw e }
  return j
}
// エモートを選んだら、卓で相手に見えるのと同じスタンプをキャラの上に出す
function stickerPop(it) { const p = $('stkpop'); if (!it.thumbnail) return; p.hidden = true; p.src = it.thumbnail; void p.offsetWidth; p.hidden = false; clearTimeout(stickerPop.h); stickerPop.h = setTimeout(() => p.hidden = true, 2800) }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2600) }

// --- 装備を3Dに反映する ---
const L = id => byId.get(id)?.look || {}
function wear(eq) {
  const av = L(eq.avatar)
  avatar.setBody(avatarSettings || {}, av)
  avatar.setOutfit(L(eq.outfit)); avatar.setHair(L(eq.hair)); avatar.setShoes(eq.shoes ? L(eq.shoes) : null)
  avatar.setHat(eq.hat ? L(eq.hat) : null); avatar.setEyewear(eq.eyewear ? L(eq.eyewear) : null)
  avatar.setWatch(eq.watch ? L(eq.watch) : null); avatar.setRing(eq.ring ? L(eq.ring) : null)
  showcase(eq)
}
// 展示エリアの中身(初めて開いたときに作る。チップ・カード・テーブルは選んだスキン)
const built = {}
function showcase(eq) {
  const put = (slot, key, make) => {
    const holder = scene.slots[slot]; if (!holder) return
    if (built[slot]?.key === key) return
    if (built[slot]) built[slot].obj.removeFromParent()
    const obj = make(); holder.add(obj); built[slot] = { key, obj }
  }
  if (visited.has('vault')) put('vault', eq.chips, () => { const g = chipStack(byId.get(eq.chips), base); g.scale.setScalar(2.2); return g })
  if (visited.has('cards')) put('cards', eq.cards, () => { const g = cardPair(byId.get(eq.cards), base); g.rotation.x = -.2; g.scale.setScalar(2.6); return g })
  if (scene.clubMode) scene.tableSkin(byId.get(eq.table)?.look)
  else if (visited.has('table')) put('table', eq.table, () => pokerTable(byId.get(eq.table)))
  if (visited.has('frames')) put('frames', eq.frame + eq.nameplate + eq.background, () => shelfOf(['frames', 'nameplates', 'backgrounds'], eq))
  if (visited.has('trophies')) put('trophies', eq.title + (me?.inventory.length || 0), () => trophyShelf(eq))
}
function shelfOf(cats, eq) {
  const g = new T.Group(), owned = new Set(me?.inventory || [])
  const frames = catalog.items.filter(i => i.category === 'frames')
  frames.forEach((it, i) => { const f = frameModel(it); f.position.set((i % 6) * .27 - .68, 1.86 - Math.floor(i / 6) * .5 + .07, 0); f.scale.setScalar(it.id === eq.frame ? 1.25 : 1); if (!owned.has(it.id)) f.traverse(o => o.material && (o.material = o.material.clone(), o.material.color.multiplyScalar(.25))); g.add(f); if (f.userData.anim) scene.anims.add(dt => f.rotation.z += dt * (f.userData.anim === 'orbit' ? .8 : 0)) })
  const np = byId.get(eq.nameplate), bg = byId.get(eq.background)
  const a = plate(me?.name || 'GUEST', np?.look || {}, .5, .12, np?.name); a.position.set(-.35, .9, .05); g.add(a)
  const b = plate(bg?.name || '', bg?.look || {}, .5, .3); b.position.set(.35, .97, .04); g.add(b)
  return g
}
function trophyShelf(eq) {
  const g = new T.Group(), owned = new Set(me?.inventory || [])
  const list = catalog.items.filter(i => i.category === 'titles' && ['achievement', 'ranking'].includes(i.obtain.type)).slice(0, 15)
  list.forEach((it, i) => { const t = trophy(owned.has(it.id), RAR[it.rarity]); t.position.set((i % 5) * .32 - .64, .77 + Math.floor(i / 5) * .5, 0); g.add(t) })
  const tl = byId.get(eq.title); const p = plate('称号　' + (tl?.name || ''), { base: '#0d0d0f', text: '#d8c08a' }, .7, .1); p.position.set(0, 2.2, -.1); g.add(p)
  return g
}

// --- 一覧 ---
const visited = new Set(['avatar'])
function openStation(key) {
  scene.go(key); visited.add(key)
  for (const b of $('stations').children) b.classList.toggle('on', b.dataset.k === key)
  const tabs = PANELS[key]; tab = tabs[0][0]
  $('tabs').innerHTML = tabs.map(([c, n]) => '<button data-c="' + c + '"' + (c === tab ? ' class="on"' : '') + '>' + n + '</button>').join('')
  list(); showcase(current())
}
const current = () => ({ ...saved, ...trial })
function list() {
  const box = $('items'); box.onclick = null   // 「顔・肌・体型」の操作を外してから一覧を出す
  if (tab === '_custom') return custom(box)
  const items = catalog.items.filter(i => i.category === tab), owned = new Set(me?.inventory || []), eq = current()
  box.innerHTML = items.map(it => {
    const on = it.slot === 'emote' ? (eq.emotes || []).includes(it.id) : eq[it.slot] === it.id
    return '<button class="item' + (on ? ' on' : '') + (owned.has(it.id) ? '' : ' locked') + '" data-id="' + esc(it.id) + '" style="--r:' + RAR[it.rarity] + '">' +
      (it.slot === 'emote' && it.thumbnail ? '<img class="sw" src="' + esc(it.thumbnail) + '" alt="" loading="lazy" decoding="async">' : '<span class="sw" style="background:' + swatch(it) + '"></span>') + '<b>' + esc(it.name) + (scene.rigMode && it.category === 'avatars' ? '<i class="mk">' + MASK_NAMES[maskOf(it.look)] + '</i>' : '') + '</b><small>' + it.rarity + (owned.has(it.id) ? '' : '　🔒 ' + OBTAIN[it.obtain.type]) + '</small>' +
      (it.art === 'placeholder' ? '<i class="tmp">仮</i>' : '') + '</button>'
  }).join('')
  if (OPTIONAL.has(items[0]?.slot)) box.insertAdjacentHTML('afterbegin', '<button class="item" data-none="' + items[0].slot + '"><span class="sw"></span><b>付けない</b><small>　</small></button>')
  updateBar()
}
function swatch(it) {
  const l = it.look || {}, c = l.base || l.color || l.metal || l.body || l.back || l.felt || l.a || l.lens || l.case || l.tint
  if (it.category === 'avatars') return scene.rigMode ? MASK_SW[maskOf(l)] : SKIN[l.skin] || '#888'
  if (c && c !== 'current') return 'linear-gradient(135deg,' + c + ',' + (l.accent || l.edge || l.rim || l.b || l.text || c) + ')'
  return 'linear-gradient(135deg,#1f5a45,#d8c08a)'
}
$('items').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return
  if (b.dataset.none) { trial[b.dataset.none] = null; wear(current()); return list() }
  const it = byId.get(b.dataset.id); if (!it) return
  if (it.slot === 'emote') { avatar.play(it.look.anim); stickerPop(it); if (!scene.rigMode && !EMOTE_OWN.has(it.look.anim)) toast('体の動きは仮の動きです(スタンプの絵は完成)'); return toggleEmote(it) }
  if (it.slot === 'winfx' || it.slot === 'allinfx') { scene.go('stage'); fx.play(it.look, RAR[it.rarity]); toast(it.art === 'game' ? '今の演出の簡易プレビューです' : '仮の演出プレビューです') }
  trial[it.slot] = it.id; wear(current()); list()
  if (it.slot === 'cards' && built.cards) shuffle()
})
function toggleEmote(it) {
  const owned = new Set(me?.inventory || []); if (!owned.has(it.id)) return
  const cur = [...(current().emotes || [])], i = cur.indexOf(it.id)
  if (i >= 0) cur.splice(i, 1); else { if (cur.length >= 4) cur.shift(); cur.push(it.id) }
  trial.emotes = cur; list()
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.c; for (const x of $('tabs').children) x.classList.toggle('on', x === b); list() })
$('stations').innerHTML = Object.entries(STATIONS).map(([k, s]) => '<button data-k="' + k + '"' + (k === 'avatar' ? ' class="on"' : '') + '>' + s.label + '</button>').join('')
$('stations').addEventListener('click', e => { const b = e.target.closest('button'); if (b) openStation(b.dataset.k) })

// 顔・肌・髪色・体型・表情・ひげ(サーバーに範囲の確認あり)
const CUSTOM = [['face', '顔', 6], ['skin', '肌の色', 6], ['hairColor', '髪の色', 8], ['build', '体型', 3], ['mood', '表情', 5], ['beard', 'ひげ', 5]]
const NAMES = { build: ['細身', '標準', 'がっしり'], mood: ['ふつう', '笑顔', '自信', '真剣', '驚き'], beard: ['なし', '口ひげ', '短いひげ', '口ひげ+ひげ', '長いひげ'] }
function custom(box) {
  const s = avatarSettings
  if (scene.rigMode) {
    const d = s.dye || 0
    box.innerHTML = '<div class="dyes">' + DYES.map((c, i) => '<button data-dye="' + i + '" aria-label="' + DYE_NAMES[i] + '"' + (i === d ? ' class="on"' : '') + '><i class="dot" style="background:' + (c || 'linear-gradient(135deg,#333,#d8c08a)') + '"></i>' + DYE_NAMES[i] + '</button>').join('') + '</div><p class="note">衣装の布の色を変えます。金具や襟の色は変わりません。</p>'
    box.onclick = e => { const b = e.target.closest('button[data-dye]'); if (!b) return; s.dye = Number(b.dataset.dye); trial._avatar = true; wear(current()); custom(box); updateBar() }
    return updateBar()
  }
  if (scene.clubMode) {
    box.innerHTML = '<div class="step"><span>仮面の色</span><button data-k="skin" data-d="-1">‹</button><b><i class="dot" style="background:' + MASK[s.skin % MASK.length] + '"></i></b><button data-k="skin" data-d="1">›</button></div><p class="note">仮面の縁の金属は、選んだアバターで変わります。</p>'
    box.onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; s.skin = (s.skin + Number(b.dataset.d) + MASK.length) % MASK.length; trial._avatar = true; wear(current()); custom(box); updateBar() }
    return updateBar()
  }
  box.innerHTML = CUSTOM.map(([k, n, max]) => '<div class="step"><span>' + n + '</span><button data-k="' + k + '" data-d="-1">‹</button><b>' +
    (k === 'skin' ? '<i class="dot" style="background:' + SKIN[s[k]] + '"></i>' : k === 'hairColor' ? '<i class="dot" style="background:' + HAIR[s[k]] + '"></i>' : NAMES[k]?.[s[k]] || (s[k] + 1)) +
    '</b><button data-k="' + k + '" data-d="1">›</button></div>').join('') + '<p class="note">体型と肌の色は、選んだアバターの設定より優先されます。</p>'
  box.onclick = e => {
    const b = e.target.closest('button[data-k]'); if (!b) return
    const [, , max] = CUSTOM.find(c => c[0] === b.dataset.k); s[b.dataset.k] = (s[b.dataset.k] + Number(b.dataset.d) + max) % max
    trial._avatar = true; wear(current()); custom(box); updateBar()
  }
  updateBar()
}

// 装備の確定・取り消し・初期装備
function updateBar() {
  const owned = new Set(me?.inventory || []), changes = Object.entries(trial).filter(([k]) => k !== '_avatar')
  const notOwned = changes.filter(([k, v]) => v && k !== 'emotes' && !owned.has(v))
  $('save').disabled = !changes.length && !trial._avatar
  $('save').textContent = notOwned.length ? '持ち物を装備' : '装備する'
  $('cancel').disabled = !changes.length && !trial._avatar
  $('status').textContent = notOwned.length ? '試着中: ' + notOwned.map(([, v]) => byId.get(v)?.name).join('・') + '(持っていないので装備できません)' : changes.length || trial._avatar ? '試着中' : ''
}
$('cancel').onclick = () => { trial = {}; avatarSettings = { ...me.avatar }; wear(saved); list() }
$('save').onclick = async () => {
  const owned = new Set(me.inventory), change = {}
  for (const [k, v] of Object.entries(trial)) if (k !== '_avatar' && (v === null || k === 'emotes' || owned.has(v))) change[k] = v
  try {
    if (offline) throw Object.assign(new Error('お試しモードなので保存できません'), { offline: true })
    if (Object.keys(change).length) me = await api('equip', { change })
    if (trial._avatar) me = await api('avatar', { settings: avatarSettings })
    saved = me.equipment; avatarSettings = { ...me.avatar }; trial = {}; wear(saved); list(); toast('装備しました')
  } catch (e) { toast(e.message) }
}
$('reset').onclick = () => {
  // 初期装備: 初期配布のアイテムに戻す(試着の状態になるので、装備するで確定)
  const st = catalog.starters
  trial = { avatar: saved.avatar, outfit: st.outfit[0], hair: st.hair[0], hat: null, eyewear: null, watch: null, ring: null }
  for (const it of catalog.items) if (it.starter && ['frame', 'chips', 'cards', 'table', 'nameplate', 'title', 'background', 'winfx', 'allinfx', 'shoes'].includes(it.slot) && !trial[it.slot]) trial[it.slot] = it.id
  wear(current()); list()
}
$('camreset').onclick = () => { scene.reset(); avatar.root.rotation.y = 0 }
$('play').onclick = () => { location.href = srv.app ? 'index.html' : '/' }
$('account').onclick = accountDialog

// カードのシャッフル(展示用の簡単な動き)
function shuffle() {
  const cards = built.cards?.obj.userData.cards; if (!cards) return
  let t = 0; const f = dt => { t += dt; cards.forEach((c, i) => { c.position.y = Math.sin(Math.min(1, t / .8) * Math.PI) * .05 * (i ? 1 : -1); c.rotation.y = Math.min(1, t / .8) * Math.PI * 2 * (i ? 1 : -1) }); if (t > .8) scene.anims.delete(f) }
  scene.anims.add(f)
}
// 回転プレビュー(チップとカード)
scene.anims.add(dt => { if (built.vault) built.vault.obj.rotation.y += dt * .4; if (built.cards && scene.station === 'cards') built.cards.obj.rotation.y = Math.sin(performance.now() / 1600) * .5 })

// --- アカウント ---
function dialog(html) { const d = $('modal'); d.innerHTML = html; if (!d.open) d.showModal(); return d }
function accountDialog() {
  if (offline) return dialog('<h2>お試しモード</h2><p>アカウントの保存先につながらないため、ここでの装備は保存されません。卓での対戦は今まで通りできます。</p><button id="x">閉じる</button>').querySelector('#x').onclick = () => $('modal').close()
  const d = dialog('<h2>アカウント</h2><p>名前: <b>' + esc(me.name) + '</b>　所持アイテム ' + me.inventory.length + ' 種</p>' +
    '<p>別の端末で同じアカウントを使うときは、引き継ぎコードを作って、もう一方の端末のラウンジで入力します(10分間・1回だけ有効)。</p>' +
    '<button id="mk">引き継ぎコードを作る</button><p id="code"></p><div class="row"><input id="in" maxlength="8" placeholder="コードを入力" autocomplete="off"><button id="go">この端末で使う</button></div><button id="x">閉じる</button>')
  d.querySelector('#x').onclick = () => d.close()
  d.querySelector('#mk').onclick = async () => { try { const r = await api('transfer', {}); d.querySelector('#code').innerHTML = '引き継ぎコード: <b class="big">' + esc(r.code) + '</b>' } catch (e) { toast(e.message) } }
  d.querySelector('#go').onclick = () => redeem(d.querySelector('#in').value.trim())
}
async function redeem(code) {
  try {
    const r = await fetch(srv.http + '/api/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }).then(async x => { const j = await x.json(); if (!x.ok) throw new Error(j.error); return j })
    token = r.token; LS.noirToken = token; start(r.me); $('modal').close(); toast('この端末でアカウントを使えるようになりました')
  } catch (e) { toast(e.message) }
}
// 初回: 3つの候補からアバター・衣装・髪型を選ぶ(全員が同じ見た目にならないように)
function onboarding() {
  const ch = catalog.starters, sel = { avatar: ch.avatar[0], outfit: ch.outfit[0], hair: ch.hair[0] }
  const row = (slot, n) => '<p>' + n + '</p><div class="pick" data-s="' + slot + '">' + ch[slot].map(id => '<button data-id="' + id + '"' + (sel[slot] === id ? ' class="on"' : '') + '><span class="sw" style="background:' + swatch(byId.get(id)) + '"></span>' + esc(byId.get(id).name) + '</button>').join('') + '</div>'
  const d = dialog('<h2>ようこそ、NOIR 9 のラウンジへ</h2>' + row('avatar', 'アバター') + row('outfit', '衣装') + row('hair', '髪型') + '<button id="ok" class="gold">この見た目で始める</button><button id="have">引き継ぎコードを持っている</button>')
  const preview = () => { saved = { ...saved, ...sel }; wear(saved) }
  d.onclick = e => { const b = e.target.closest('.pick button'); if (!b) return; sel[b.parentElement.dataset.s] = b.dataset.id; for (const x of b.parentElement.children) x.classList.toggle('on', x === b); preview() }
  d.querySelector('#ok').onclick = async () => {
    try { const r = await api('register', { picks: sel }); token = r.token; LS.noirToken = token; d.close(); start(r.me); toast('アカウントを作りました') }
    catch (e) { if (e.offline || e.status === 503) { d.close(); goOffline(sel) } else toast(e.message) }
  }
  d.querySelector('#have').onclick = () => { const x = dialog('<h2>引き継ぎコード</h2><input id="in" maxlength="8" placeholder="8文字のコード"><button id="go" class="gold">この端末で使う</button><button id="back">戻る</button>'); x.querySelector('#go').onclick = () => redeem(x.querySelector('#in').value.trim()); x.querySelector('#back').onclick = onboarding }
  preview()
}
function goOffline(picks = {}) {
  offline = true
  const inv = catalog.items.filter(i => i.starter).map(i => i.id)
  const eq = { emotes: catalog.items.filter(i => i.slot === 'emote' && i.starter).map(i => i.id).slice(0, 4) }
  for (const it of catalog.items) if (it.starter && it.slot !== 'emote' && !eq[it.slot]) eq[it.slot] = it.id
  start({ id: 'guest', name: 'GUEST', inventory: inv, equipment: { ...eq, ...picks }, avatar: { face: 0, skin: 1, hairColor: 0, build: 1, mood: 0, beard: 0 } })
  $('offline').hidden = false
}
function start(m) {
  me = m; saved = m.equipment; avatarSettings = { ...m.avatar }; trial = {}
  $('who').textContent = m.name + (offline ? '(お試し)' : '')
  wear(saved); openStation(scene.station || 'avatar')
}

// 起動
;(async () => {
  try { catalog = await api('catalog') } catch { $('who').textContent = 'サーバーにつながりません'; return }
  byId = new Map(catalog.items.map(i => [i.id, i]))
  $('count').textContent = catalog.items.length + ' 種(仮素材 ' + catalog.items.filter(i => i.art === 'placeholder').length + ')'
  if (!token) return onboarding()
  try { start(await api('me')) }
  catch (e) {
    if (e.status === 401) { token = null; delete LS.noirToken; return onboarding() }
    if (e.status === 503) return goOffline()
    toast(e.message); goOffline()
  }
})()
