// ラウンジの画面: アカウント(ゲスト登録・引き継ぎ)、アイテム一覧、試着・装備・取り消し・初期装備、展示エリアの切り替え。
// 所有と装備の確定はサーバー(/api)が決める。ここでの試着は画面の中だけで、保存されない。
import * as T from 'three'
import { LoungeScene, STATIONS } from './scene.js'
import { Extras } from './avatar.js'
import { RigAvatar } from './rig-avatar.js'
import { lookKey, plain, stock, savePortrait, readPortrait } from '../mine.mjs'
import { takePortrait, SHOT } from './portrait.js'
import { loadRig, maskOf, MASKS, MASK_NAMES, DYES } from '../avatar/noir-rig.mjs'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { StillLife, FxPreview } from './props.js'
import { chairStyle } from './fabric.js'
import { initMobile, server, renderScale, level } from '../mobile.mjs'
import { keepGear } from '../season/link.mjs'
import { changeSession } from '../account/session.mjs'
import { friendHome } from '../account/return.mjs'
import { bindAccount, bindWays, DONE } from '../account/entry.mjs'
import { wayButtons, card, page, link } from '../account/gate.mjs'
import { ways, googleReturn } from '../account/methods.mjs'
import { stopHTML } from '../stopnote.mjs'
import { chips } from '../money.mjs'
import { leave } from '../shop/client.mjs'

initMobile()
const $ = id => document.getElementById(id)
const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const LS = localStorage, srv = server(), base = srv.app ? '' : '/'
const RAR = { COMMON: '#8d8f94', RARE: '#4f86d9', EPIC: '#9a63d6', LEGENDARY: '#d4ad62', MYTHIC: '#c9413e' }

// 展示エリアごとに出す一覧(カテゴリー)。絵や形がまだ仮の物は並べない(本人の決定 2026-12-26。持ち物の記録はそのまま残る)。
// 並べられる物が1つもない欄は、欄ごと出さない。物ができて real() が真になれば、欄も自動で出る。
// 並べて確かめたいときは、住所に ?temp=1 を付けるか localStorage.noirTemp='1'
const TEMP = new URLSearchParams(location.search).get('temp') === '1' || LS.noirTemp === '1'
const PANELS = {
  avatar: [['avatars', '仮面']],
  closet: [['outfits', '衣装'], ['_custom', '布の色'], ['gloves,cuffs', '手袋と袖口'], ['eyewear', 'サングラス'], ['watches', '時計'], ['pins', 'ピン'], ['rings', '指輪']],
  crown: [['hats', '王冠']],
  table: [['cards,chips,tables', 'カードとチップ'], ['frames', 'フレーム'], ['nameplates', '名札'], ['backgrounds', '背景'], ['titles', '称号']],
  stage: [['emotes', 'エモート'], ['winfx', '勝利の光'], ['allinfx', 'オールイン']],
}
// 並べてよい物か: 本物の形と質感で見せられるもの。衣装は、いまの3つの型(タキシード・立ち襟・タンク)で名前どおりに見えるものだけ
const OUTFIT_OK = new Set(['suit', 'tux', 'jacket']), OUTFIT_NG = new Set(['outfits.knit-blazer', 'outfits.marble-suit'])
const real = it => it.look?.pic || it.id === 'titles.founder' ? !!me?.inventory.includes(it.id) :   // シーズンと古参の報酬は、持っている人にだけ並べる
   it.id === 'cards.classic-4' || it.starter && (it.slot === 'winfx' || it.slot === 'allinfx') ? false : it.category === 'avatars' ? true :   // 4色の札は卓でまだ使えないので出さない。元からの光は「付けない」で戻せる
   it.category === 'outfits' ? OUTFIT_OK.has(it.look.cut) && !OUTFIT_NG.has(it.id) : it.art === 'game'
// 仮の物でも、いま着けている物は、外したり替えたりできるように本人にだけ並べる。替えて装備すると一覧から消える
const worn = it => !it.starter && saved[it.slot] === it.id
const shown = c => {
  const cs = c.split(','), all = catalog.items.filter(i => cs.includes(i.category)), l = all.filter(i => TEMP || real(i) || worn(i))
  return l.length && l.every(worn) && !OPTIONAL.has(l[0].slot) ? all.filter(i => worn(i) || i.starter) : l   // 外せない部位は、元の物に戻せるように最初の物も出す
}
// 実物を撮った小さな画像(作り方は noir9/home/tools/thumbs.cjs)
const pic = n => base + 'art/home/lg-' + n + '.webp'
const thumb = it => it.look?.pic ? base + 'art/season/' + it.look.pic + '.webp' : it.category === 'avatars' ? pic('mask-' + maskOf(it.look)) : it.category === 'emotes' ? base + it.thumbnail : real(it) ? pic(it.id.split('.')[1]) : null
const DYE_NAMES = ['そのまま', '黒', '炭', '紺', '深緑', '焦茶', 'ワイン', '生成り', '金茶']
const RAR_JA = { COMMON: 'コモン', RARE: 'レア', EPIC: 'エピック', LEGENDARY: 'レジェンド', MYTHIC: 'ミシック' }
const OPTIONAL = new Set(['hat', 'eyewear', 'watch', 'ring', 'gloves', 'cuffs', 'winfx', 'allinfx', 'background', 'title', 'pin', 'frame'])

let catalog = null, byId = new Map(), me = null, offline = false, token = LS.noirToken || null
let saved = {}, trial = {}, tab = null, avatarSettings = null

const q = level()
const scene = new LoungeScene($('view'), { quality: q, scale: Math.max(1.5, renderScale(false)) })
let avatar = new Extras()   // 人物が届くまでは誰も座らせない
// 人物の代わりの絵: 仮面と衣装ごとに用意した、ホームと同じ絵。3Dの人物が届くまでの間と、3Dを描けない機械で使う
const flat = $('flat'), stand = eq => { const it = STATIONS[scene.station].item, on = scene.flat || !avatar.rig; flat.hidden = !on || !!it && !scene.flat; flat.className = it ? 'item' : ''; if (on) { const u = it ? pic((eq.cards || '').split('.')[1] || 'noir-club') : base + stock(maskOf(L(eq.avatar)), eq.outfit); if (flat.getAttribute('src') !== u) flat.src = u } }
// 人物はどの画質でも、本人の NOIR9-Rig の細かい形(1人だけなので軽い)。部屋は絵なので、読み込むのは人物と椅子だけ。
// 読めないときは「もう一度読み込む」を出す。代わりの人形は出さない
const load = url => new Promise((ok, ng) => new GLTFLoader().load(url, g => ok(g.scene), undefined, ng))
const glbCache = new Map(), loadGlb = url => { if (!glbCache.has(url)) { const p = load(url); glbCache.set(url, p); p.catch(() => glbCache.delete(url)) } return glbCache.get(url) }
const again = (f, n) => f().catch(e => { if (!n) throw e; return new Promise(r => setTimeout(r, 1500)).then(() => again(f, n - 1)) })
async function seat() {
  if (scene.flat) return
  const w = $('wait'); w.hidden = false; w.disabled = true; w.textContent = '席を用意しています'
  try {
    const [rig, chair, suit, jacket] = await Promise.all([again(() => loadRig('avatars/', false), 2), ...['armchair', 'lounge_suit', 'lounge_jacket'].map(n => again(() => load('avatars/' + n + (q === 'high' || n === 'armchair' ? '' : '_lite') + '.glb'), 2))])
    chairStyle(chair)
    const ga = new RigAvatar(rig, { pos: [0, 0, 0], rotY: 0, scale: 1 }, loadGlb, { suit, jacket })
    scene.turn.add(chair, ga.root); avatar = ga; stand({}); scene.gleam(); ga.onReady = () => kick()   // 時計とピンが届いたら描き直す
    wear(me ? current() : saved)
    w.hidden = true
    if (scene.turn.visible) scene.yaw = SHOT.yaw; kick(1500)   // 代わりの絵と同じ向きから始めるので、絵が立体に入れ替わって動き出したように見える
  } catch (e) { console.warn('人物を読めませんでした', e); w.disabled = false; w.textContent = 'もう一度読み込む' }
}
$('wait').onclick = seat; seat()
{ const r = $('room'), bl = $('blur'); scene.onView = (c, k, b) => { r.style.transform = 'translate3d(' + (-c.x * k).toFixed(1) + 'px,' + (-c.y * k).toFixed(1) + 'px,0) scale(' + k.toFixed(4) + ')'; bl.style.opacity = b.toFixed(3) } }   // 部屋の絵を、人物と同じ寄り方で動かす。寄るほど奥をぼかす
const still = scene.flat ? { show() {} } : new StillLife(scene.items, base)
if (new URLSearchParams(location.search).has('shoot')) window.__shoot = { T, STATIONS, scene, still, loadGlb, takePortrait, get avatar() { return avatar }, get byId() { return byId } }   // 一覧の小さな画像を撮るとき用
const fx = new FxPreview(scene.scene, new T.Vector3(0, 1.25, .1))
scene.anims.add(dt => { avatar.update(dt); fx.update(dt) })
const fit = () => { const a = document.querySelector('aside').getBoundingClientRect(); scene.free = a.left / innerWidth; document.documentElement.style.setProperty('--mid', a.left / 2 + 'px'); scene.resize(innerWidth, innerHeight) }; addEventListener('resize', () => { fit(); kick() }); fit()

// 描画: 動いている間(試着、回転、ズーム、寄り、エモート)は画面と同じ速さで描く。止まったら、人物は呼吸の分だけゆっくり描き、
// 品物だけの画面は描くのをやめる。次に描く予約はいつも1つだけで、裏に回ったら予約ごと消す(消さないと、戻るたびに二重に描く)
const REST = 80   // 止まっている間の間隔(ミリ秒)
let last = performance.now(), raf = 0, timer = 0, awake = 0, calm = 0
const busy = () => performance.now() < awake || scene.moving || (!STATIONS[scene.station].item && avatar.moving) || fx.parts.length > 0
const covered = () => $('modal').open && $('modal').className === 'gate'   // 会員証の画面が上をおおっている間は、見えない人物の呼吸を描かない
const cancel = () => { cancelAnimationFrame(raf); clearTimeout(timer); raf = timer = 0 }
function frame(now) {
  raf = 0
  const d = Math.max(0, now - last) / 1000, quick = busy(); last = now; calm = quick ? 0 : calm + 1
  scene.render(Math.min(.12, d), Math.min(.3, d), calm % 4 > 0)   // 止まっている間は、影の描き直しも4回に1回
  if (document.hidden || raf) return
  if (busy()) raf = requestAnimationFrame(frame)
  else if (!covered() && !STATIONS[scene.station].item && avatar.rig) timer = setTimeout(() => { timer = 0; raf = requestAnimationFrame(frame) }, REST)
}
// 何かが変わったとき: すぐ描き、しばらく速いままにする
function kick(ms = 400) {
  awake = Math.max(awake, performance.now() + ms); if (document.hidden || raf) return
  if (!timer) last = Math.max(last, performance.now() - 50)
  cancel(); raf = requestAnimationFrame(frame)
}
const wake = () => { cancel(); if (!document.hidden) { last = performance.now(); kick() } }
document.addEventListener('visibilitychange', wake); addEventListener('pageshow', e => { if (e.persisted) wake() }); $('modal').addEventListener('close', wake)
for (const t of ['pointerdown', 'click', 'keydown']) document.addEventListener(t, () => kick(), true)
{ const m = T.DefaultLoadingManager; m.onProgress = m.onLoad = () => kick() }   // 絵や形が届いたら描き直す
still.changed = kick
kick()
// ホームに出す自分の姿: 装備が決まって人物が落ち着いたら、1枚だけ撮って端末に残す。試着中の姿は撮らない
let shotFor = '', shotTimer = 0
async function portrait(wait = 1200) {
  clearTimeout(shotTimer); if (offline || !me || !LS.noirToken || plain(saved, me.avatar)) return
  const key = lookKey(saved, me.avatar); if (shotFor === key) return
  if ((await readPortrait())?.key === key) return void (shotFor = key)
  shotTimer = setTimeout(async () => {
    if (document.hidden || !avatar?.rig || busy() || Object.keys(trial).length || key !== lookKey(saved, me.avatar)) return portrait()
    try { const b = await takePortrait(scene); if (b) { await savePortrait(key, b); shotFor = key } } catch (e) { console.warn('姿を撮れませんでした', e); shotFor = key }
  }, wait)
}

// 操作: ドラッグで視点(部屋は絵なので、人物と品物が回る)、ピンチ・ホイールで拡大縮小
{
  const el = $('view'), pts = new Map(); let pinch = 0
  el.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId) })
  el.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); pts.set(e.pointerId, [e.clientX, e.clientY]); const [c, d] = [...pts.values()]; const d1 = Math.hypot(c[0] - d[0], c[1] - d[1]); if (pinch) scene.zoom(d0 / d1); pinch = 1; return kick() }
    const dx = e.clientX - p[0]; pts.set(e.pointerId, [e.clientX, e.clientY])
    scene.drag(dx); kick(150)
  })
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0 }
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  el.addEventListener('wheel', e => { e.preventDefault(); scene.zoom(e.deltaY > 0 ? 1.08 : .93); kick() }, { passive: false })
}

// --- 通信 ---
async function api(path, body) {
  const r = await fetch(srv.http + '/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const e = new Error(j.error || '通信できませんでした'); e.status = r.status; e.offline = j.offline; e.stopped = j.stopped; throw e }
  return j
}
// エモートを選んだら、卓で相手に見えるのと同じスタンプをキャラの上に出す
function stickerPop(it) { const p = $('stkpop'); if (!it.thumbnail) return; p.hidden = true; p.src = it.thumbnail; void p.offsetWidth; p.hidden = false; clearTimeout(stickerPop.h); stickerPop.h = setTimeout(() => p.hidden = true, 2800) }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2600) }

// --- 装備を3Dに反映する ---
const L = id => byId.get(id)?.look || {}
function wear(eq) {
  stand(eq); if (scene.flat) return showcase(eq), kick()
  if (avatar.root) avatar.root.visible = !!eq.outfit   // 装備が届くまでは、いすだけを見せる
  const av = L(eq.avatar)
  avatar.setBody(avatarSettings || {}, av)
  avatar.setOutfit(L(eq.outfit), eq.outfit)
  avatar.setHat(eq.hat ? L(eq.hat) : null); avatar.setEyewear(eq.eyewear ? L(eq.eyewear) : null)
  avatar.setGear({ gloves: eq.gloves, cuffs: eq.cuffs }); avatar.setWatch(eq.watch ? L(eq.watch) : null); avatar.setRing(eq.ring ? L(eq.ring) : null); avatar.setPin(eq.pin ? L(eq.pin) : null)
  showcase(eq); kick()
}
// カードとチップと卓の布(開いたときに作る)
function showcase(eq) { stand(eq); if (STATIONS[scene.station].item) still.show(eq); ringShow(eq) }
// 枠の試着: 卓の名札に出るのと同じ、丸い絵と枠を大きく見せる
function ringShow(eq) {
  const on = tab === 'frames', r = L(eq.frame).ring; $('ring').hidden = !on; scene.items.visible = !!STATIONS[scene.station].item && !on; if (!on) return
  $('ring').innerHTML = '<img src="' + esc(pic('mask-' + maskOf(L(eq.avatar)))) + '" alt="">' + (r ? '<img class="r" src="' + base + 'art/season/' + esc(r) + '.webp" alt="">' : '')
}

// --- 一覧 ---
function openStation(key) {
  if (!catalog) return
  scene.go(key); kick()
  for (const b of $('stations').children) b.classList.toggle('on', b.dataset.k === key)
  tab = null; picked.id = null; list(); showcase(current())
}
// 欄: 並べられる物がある欄だけ
function tabBar() {
  const tabs = PANELS[scene.station].filter(([c]) => c === '_custom' || shown(c).length); if (!tabs.some(([c]) => c === tab)) tab = tabs[0][0]
  $('tabs').hidden = tabs.length < 2
  $('tabs').innerHTML = tabs.map(([c, n]) => '<button data-c="' + c + '"' + (c === tab ? ' class="on"' : '') + '>' + n + '</button>').join('')
}
const current = () => ({ ...saved, ...trial })
const LOCK = '<svg class="lk" viewBox="0 0 24 24"><path d="M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9.5h-13z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'
const tile = (cls, attr, img, name, extra = '') => '<button class="item' + cls + '" ' + attr + '><span class="ph">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" decoding="async">' : extra) + '</span><b>' + esc(name) + '</b></button>'
function list() {
  const box = $('items'); box.onclick = null   // 「布の色」の操作を外してから一覧を出す
  tabBar()
  if (tab === '_custom') return custom(box)
  const owned = new Set(me?.inventory || []), eq = current(), isOn = it => it.slot === 'emote' ? (eq.emotes || []).includes(it.id) : eq[it.slot] === it.id
  let items = shown(tab)
  // 仮面は4種。名前が違っても見た目が同じものは1つにまとめ、着けているもの、持っているものの順で代表にする
  if (tab === 'avatars' && !TEMP) items = MASKS.map(m => { const l = items.filter(i => maskOf(i.look) === m); return l.find(isOn) || l.find(i => owned.has(i.id)) || l[0] }).filter(Boolean)
  box.className = tab === 'avatars' && !TEMP ? 'big' : ''
  const none = s => OPTIONAL.has(s) ? tile(eq[s] && items.some(i => eq[s] === i.id) ? '' : ' on', 'data-none="' + s + '"', null, s === 'gloves' ? '元の手袋' : s === 'cuffs' ? '元の袖口' : '付けない', '<i class="none"></i>') : ''
  box.innerHTML = items.map((it, n) => {
    const own = owned.has(it.id), t = thumb(it)
    return (items[n - 1]?.slot === it.slot ? '' : none(it.slot)) + tile((isOn(it) ? ' on' : '') + (own ? '' : ' locked'), 'data-id="' + esc(it.id) + '" style="--r:' + RAR[it.rarity] + '"', t, tab === 'avatars' && !TEMP ? MASK_NAMES[maskOf(it.look)] : it.name, it.slot === 'title' ? '<i class="ttl">' + esc(it.name) + '</i>' : '<i class="sw" style="background:' + swatch(it) + '"></i>').replace('</span><b>', (own ? '' : LOCK) + '</span><b>')
  }).join('')
  updateBar(); ringShow(eq); title(items.filter(i => i.slot !== 'emote' && isOn(i)))
}
// 左上に、いま着けている物の名前を大きく出す
function title(on) {
  const it = on.length > 1 ? on.find(i => i.id === picked.id) : on[0], n = tab === '_custom' ? DYE_NAMES[avatarSettings?.dye || 0] : !it ? '' : tab === 'avatars' && !TEMP ? MASK_NAMES[maskOf(it.look)] : it.name, b = $('now')
  if (b.textContent === n) return; b.textContent = n; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''
}
function swatch(it) { const l = it.look || {}, c = l.base || l.color || l.metal || l.body || l.back || l.felt || l.a || l.lens || l.case || l.tint; return c && c !== 'current' ? 'linear-gradient(135deg,' + c + ',' + (l.accent || l.edge || l.rim || l.b || l.text || c) + ')' : 'linear-gradient(135deg,#1f5a45,#d8c08a)' }
$('items').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return
  if (b.dataset.none) { const s = b.dataset.none; trial[s] = s === 'frame' ? catalog.starters.frame[0] : null; wear(current()); return picked() }   // 枠は外す代わりに、最初の物へ戻す
  const it = byId.get(b.dataset.id); if (!it) return
  if (it.slot === 'emote') { avatar.play(it.look.anim); stickerPop(it); return toggleEmote(it) }
  if ((it.slot === 'winfx' || it.slot === 'allinfx') && !it.look.pic) fx.play(it.look, RAR[it.rarity])
  trial[it.slot] = picked.id = it.id; wear(current()); picked()
})
// 選んだ時: 一覧の位置はそのままで、選んだ物に光を走らせ、人物の映り込みもひと回りさせる
function picked() { const y = $('items').scrollTop; list(); $('items').scrollTop = y; $('items').querySelector('.on')?.classList.add('hit'); scene.gleam(); kick(1200) }
function toggleEmote(it) {
  const owned = new Set(me?.inventory || []); if (!owned.has(it.id)) return
  const cur = [...(current().emotes || [])], i = cur.indexOf(it.id)
  if (i >= 0) cur.splice(i, 1); else { if (cur.length >= 4) cur.shift(); cur.push(it.id) }
  trial.emotes = cur; list()
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const near = NEAR[tab]; tab = b.dataset.c; list(); if (near || NEAR[tab]) { scene.focus(NEAR[tab]); kick() } })
const NEAR = { watches: { top: .93, bot: .66, yaw: -.95 }, pins: { top: 1.19, bot: .87, yaw: -.3 } }   // 手首と胸へ寄る
const ICON = {
  avatar: '<path d="M2.5 8.2c3-1.6 6.2-1.7 9.5.2 3.3-1.9 6.5-1.8 9.5-.2.2 5-2 8.500-5.400 8.500-2 0-3-1.700-4.100-1.700s-2.100 1.700-4.100 1.700C4.500 16.700 2.300 13.200 2.500 8.200z"/><path d="M6 11.200c1.300-.9 2.700-.8 3.800.4-1.300.8-2.700.7-3.800-.4zM18 11.200c-1.300-.9-2.700-.8-3.800.4 1.300.8 2.700.7 3.800-.4z"/>',
  closet: '<path d="M8.300 3.500 4 6v14.500h16V6l-4.300-2.500L12 13z"/><path d="M8.300 3.500 7 8.200l2.200.9M15.700 3.500 17 8.200l-2.200.9M12 13v7.500M10.200 5l1.8 1.300L13.800 5"/>',
  crown: '<path d="M4 18 2.800 7.500l5 4L12 5l4.200 6.5 5-4L20 18zM4.500 21h15"/>',
  table: '<path d="m3 6.800 5.800-1.700 3.700 12.700-5.800 1.700zM11 4.500h8.500v14h-5.800"/><path d="m15.700 8.500 1.9 2.900-1.9 2.900-1.9-2.900z"/>',
  stage: '<path d="M4 4.500h16v12h-8.500L7 20.500v-4H4z"/><path d="M9 9.200v.9M15 9.200v.9M8.800 12.300c1.9 1.9 4.500 1.9 6.400 0"/>',
}
$('stations').innerHTML = Object.entries(STATIONS).map(([k, s]) => '<button data-k="' + k + '"' + (k === 'avatar' ? ' class="on"' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg><span>' + s.label + '</span></button>').join('')
$('stations').addEventListener('click', e => { const b = e.target.closest('button'); if (b) openStation(b.dataset.k) })

// 衣装の色(サーバーに範囲の確認あり)
function custom(box) {
  const s = avatarSettings, d = s.dye || 0
  box.className = ''; box.innerHTML = DYES.map((c, i) => tile(i === d ? ' on' : '', 'data-dye="' + i + '"', pic('dye-' + i), DYE_NAMES[i])).join('')
  box.onclick = e => { const b = e.target.closest('button[data-dye]'); if (!b) return; s.dye = Number(b.dataset.dye); trial._avatar = true; wear(current()); custom(box); box.querySelector('.on')?.classList.add('hit'); scene.gleam(); updateBar() }
  updateBar(); title([])
}

// 装備の確定・取り消し・初期装備
function updateBar() {
  const owned = new Set(me?.inventory || []), changes = Object.entries(trial).filter(([k]) => k !== '_avatar')
  const notOwned = changes.filter(([k, v]) => v && k !== 'emotes' && !owned.has(v))
  $('save').disabled = changes.length === notOwned.length && !trial._avatar
  $('save').textContent = '装備する'
  $('cancel').disabled = !changes.length && !trial._avatar
  const pick = byId.get(notOwned.at(-1)?.[1])
  $('status').innerHTML = pick ? '<i style="color:' + RAR[pick.rarity] + '">' + RAR_JA[pick.rarity] + '</i><span>まだ手に入りません</span>' : changes.length || trial._avatar ? '<span class="try">試着中</span>' : ''
}
$('cancel').onclick = () => { trial = {}; avatarSettings = { ...me.avatar }; wear(saved); list() }
$('save').onclick = async () => {
  const owned = new Set(me.inventory), change = {}
  for (const [k, v] of Object.entries(trial)) if (k !== '_avatar' && (v === null || k === 'emotes' || owned.has(v))) change[k] = v
  try {
    if (offline) throw Object.assign(new Error('お試しモードなので保存できません'), { offline: true })
    if (Object.keys(change).length) me = await api('equip', { change })
    if (trial._avatar) me = await api('avatar', { settings: avatarSettings })
    keepGear(me.equipment); saved = me.equipment; avatarSettings = { ...me.avatar }; trial = {}; wear(saved); list(); toast('装備しました'); portrait()
  } catch (e) { toast(e.message) }
}
$('reset').onclick = () => {
  // 初期装備: 初期配布のアイテムに戻す(試着の状態になるので、装備するで確定)
  const st = catalog.starters
  trial = { avatar: saved.avatar, outfit: st.outfit[0], hair: st.hair[0], hat: null, eyewear: null, watch: null, ring: null, pin: null, gloves: null, cuffs: null }
  for (const it of catalog.items) if (it.starter && ['frame', 'chips', 'cards', 'table', 'nameplate', 'title', 'background', 'winfx', 'allinfx', 'shoes'].includes(it.slot) && !trial[it.slot]) trial[it.slot] = it.id
  wear(current()); list()
}
$('camreset').onclick = () => { scene.reset() }
$('play').onclick = () => { location.href = srv.app ? 'index.html' : '/' }
$('account').onclick = accountDialog

// --- アカウント ---
// gate: 画面いっぱいの登録の画面(account/gate.mjs)。なければ、ふつうの窓
function dialog(html, gate) { const d = $('modal'); d.className = gate ? 'gate' : ''; d.dataset.page = gate || ''; d.onclick = null; d.innerHTML = html; if (!d.open) d.showModal(); return d }
function accountNotice(message) {
  const d = $('modal')
  if (!d.open) return toast(message)
  let note = d.querySelector('#account-note')
  if (!note) {
    note = document.createElement('p')
    note.id = 'account-note'
    note.setAttribute('role','status')
    const form = d.querySelector('.g-r form')
    form ? form.before(note) : (d.querySelector('.g-r') || d).append(note)   // 字を打つ画面では、キーボードに隠れない上の方に出す
  }
  note.className = /完了|送りました/.test(message) ? 'ok' : ''
  note.textContent = message
  note.scrollIntoView({block:'nearest'})
}
function accountDialog() {
  if (offline) return dialog(page(memberCard(), '<h2>お試しモード</h2><p>アカウントの保存先につながらないため、ここでの装備は保存されません。卓での対戦は今まで通りできます。</p><button id="x" class="cta">閉じる</button>'), 'note').querySelector('#x').onclick = () => $('modal').close()
  const d = dialog(page(memberCard() + '<dl id="facts"></dl>',
    '<div class="top"><h2>アカウント</h2><button id="x">閉じる</button></div>' +
    '<div class="rows" id="ways" hidden></div><p id="account-state" role="status">登録の状態を確認中…</p>' +
    '<div class="move"><button id="mk">コードを作る</button><input id="in" maxlength="8" placeholder="引き継ぎコード" aria-label="引き継ぎコード" autocomplete="off"><button id="go">使う</button></div><p id="code"></p>' +
    '<div class="links">' + link('swap', '前のデータに切り替える', ' hidden') + link('signout', 'ログアウト', ' hidden') + link('bye', '退会する') + '</div>'), 'account')
  const ready = bindAccount(d, api, ui, { reopen: accountDialog, arrive })
  d.querySelector('#bye').onclick = byeDialog
  d.querySelector('#x').onclick = () => d.close()
  d.querySelector('#mk').onclick = async () => { try { const r = await api('transfer', {}); d.querySelector('#code').innerHTML = '<b class="big">' + esc(r.code) + '</b>' } catch (e) { accountNotice(e.message) } }
  d.querySelector('#go').onclick = () => redeem(d.querySelector('#in').value.trim())
  return ready
}
// 会員証。me がまだない時は、最初の画面で選んでいる仮面と衣装
let picking = {}
function memberCard(name = me ? me.name : '登録すると入ります') {
  const g = me ? saved : picking, suit = byId.get(g.outfit)
  return card({ face: pic('mask-' + maskOf(L(g.avatar))), suit: suit && thumb(suit), label: me || halted ? '会員' : 'お名前', name })
}
const ui = { dialog, notice: accountNotice, facts: showFacts, left: () => memberCard() }
// 登録した、または前のデータに戻ったあと。この端末の合言葉は、もう新しい物に替わっている
async function arrive(r) {
  token = LS.noirToken || null
  if (returnToFriend()) return
  try { const m = await api('me'); $('modal').close(); start(m); toast(r.fresh ? DONE : '前のデータに戻りました') }
  catch (e) { if (e.stopped) return stopped(e.stopped); throw e }
}
// 退会: 何が消えるかを見せてから
function byeDialog() {
  const d = dialog(page(memberCard(), '<h2>退会する</h2><p>名前、持ち物、シーズンの進み、保有チップ、会員番号、フレンドや招待などの交流データが消えます。元には戻せません。</p><p>買った物の記録だけは、返金の対応のために残ります。</p><button id="x" class="cta">やめる</button><button id="yes" class="danger">すべて消して退会する</button>'), 'note')
  d.querySelector('#x').onclick = () => halted ? stopped(halted) : d.close()
  d.querySelector('#yes').onclick = async b => { b.target.disabled = true; try { const r = await leave(); if (r.error) throw Error(r.error); sessionStorage.removeItem('seat'); location.href = srv.app ? 'index.html' : '/' } catch (e) { accountNotice(e.message); b.target.disabled = false } }
}
// 運営が止めたアカウント: 理由と問い合わせ先を見せる。できるのは退会だけ
let halted = null
function stopped(st) {
  halted = st; $('who').textContent = '停止中'
  const d = dialog(page(memberCard(me ? me.name : '停止中'), stopHTML(st) + '<button id="x" class="cta">ホームへ</button><div class="links">' + link('bye', '退会する') + '</div>'), 'note')
  d.oncancel = e => e.preventDefault()
  d.querySelector('#bye').onclick = byeDialog; d.querySelector('#x').onclick = () => { location.href = srv.app ? 'index.html' : '/' }
}
function returnToFriend() {
  const home = friendHome(location.hash, srv.app)
  if (!home) return false
  location.replace(home)
  return true
}
async function redeem(code) {
  const previous = token || ''
  if (previous && !confirm('今のデータから切り替えます。登録していなくて引き継ぎコードもない場合、今のデータに戻れません。続けますか？')) return
  try {
    const r = await fetch(srv.http + '/api/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }).then(async x => { const j = await x.json(); if (!x.ok) throw new Error(j.error); return j })
    changeSession(r.token, previous); token = r.token; if (r.stopped) return stopped(r.stopped); if (returnToFriend()) return; start(r.me); $('modal').close(); toast('この端末でアカウントを使えるようになりました')
  } catch (e) { accountNotice(e.message) }
}
// 初回: 仮面と衣装を選ぶ(全員が同じ見た目にならないように)。髪型は仮面で見えないので聞かず、最初の1つを持ち物に入れておく
function onboarding(prev) {   // prev: メールの画面などから戻った時の、選んでいた見た目
  // 仮面は同じ見た目のものを1つにまとめて4種から選ぶ
  const ch = { ...catalog.starters }, sel = { avatar: ch.avatar[0], outfit: ch.outfit[0], hair: ch.hair[0], ...prev }
  ch.avatar = MASKS.map(m => ch.avatar.find(id => maskOf(L(id)) === m)).filter(Boolean)
  picking = sel
  const name = (id, slot) => slot === 'avatar' ? MASK_NAMES[maskOf(L(id))] : byId.get(id).name
  const face = (id, slot) => '<button type="button" class="' + (sel[slot] === id ? 'on' : '') + '" data-s="' + slot + '" data-id="' + id + '" aria-label="' + esc(name(id, slot)) + '"><img src="' + esc(thumb(byId.get(id))) + '" alt=""></button>'
  const d = dialog(page(memberCard() + '<div class="faces">' + ch.avatar.map(id => face(id, 'avatar')).join('') + ch.outfit.map(id => face(id, 'outfit')).join('') + '</div>',
    '<h2>会員証を作る</h2><p id="why">仮面と衣装を選んで、始めましょう。</p><div id="signup" class="ways" hidden></div><button id="ok" class="cta">ゲストで始める</button><div class="links">' + link('guest', 'ゲストで始める', ' hidden') + link('have', '引き継ぎコードで続ける') + '</div>'), 'enter')
  const right = d.querySelector('.g-r'), show = () => right.classList.remove('wait')
  right.classList.add('wait'); setTimeout(show, 1500)
  const preview = () => { saved = { ...saved, ...sel }; wear(saved) }
  d.onclick = e => { const b = e.target.closest('.faces button'); if (!b) return; sel[b.dataset.s] = b.dataset.id; for (const x of b.parentElement.children) x.classList.toggle('on', sel[x.dataset.s] === x.dataset.id); d.querySelector(b.dataset.s === 'avatar' ? '.card .face' : '.card .suit').src = thumb(byId.get(b.dataset.id)); preview() }
  const lock = value => d.querySelectorAll('button').forEach(b => b.disabled = value)
  // 使える登録の方法が届いたら、ボタンを出す。1つもなければ、ゲストだけの今までの画面
  ways().then(l => {
    show()
    const box = d.querySelector('#signup'); if (!l.length || !box) return
    box.hidden = false; box.innerHTML = wayButtons(l, 'で続ける'); d.querySelector('#ok').hidden = true; d.querySelector('#guest').hidden = false
    d.querySelector('#why').innerHTML = '機種を変えても、続きから遊べます。<br>前に登録した人も、同じボタンで戻れます。'
    bindWays(d, box, ui, { mode: 'enter', picks: () => sel, done: arrive, back: () => onboarding(sel) })
  })
  d.querySelector('#ok').onclick = async () => {
    lock(true)
    try { const r = await api('register', { picks: sel }); changeSession(r.token, ""); token = r.token; if (returnToFriend()) return; d.close(); start(r.me); toast('アカウントを作りました') }
    catch (e) { if (e.offline || e.status === 503) { d.close(); goOffline(sel) } else accountNotice(e.message) } finally { lock(false) }
  }
  d.querySelector('#guest').onclick = () => d.querySelector('#ok').onclick()
  d.querySelector('#have').onclick = () => { const x = dialog(page(ui.left(), '<h2>引き継ぎコード</h2><input id="in" maxlength="8" placeholder="8文字のコード" aria-label="引き継ぎコード" autocomplete="off"><button id="go" class="cta">この端末で使う</button><div class="links">' + link('back', '‹　戻る') + '</div>'), 'mail'); x.querySelector('#go').onclick = () => redeem(x.querySelector('#in').value.trim()); x.querySelector('#back').onclick = () => onboarding(sel) }
  preview()
}
// アカウントの左側: チップ、持ち物、パスの進みに数えた対戦(全部の対戦の数は、まだ記録がない)、始めた日。どれもサーバーの記録をそのまま出し、届かない物は出さない
async function showFacts(d, p) {
  if (!me.wallet) me.wallet = await api('wallet').catch(() => null)
  const box = d.querySelector('#facts'), n = me.wallet?.chips, row = (k, v) => '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>'
  if (!box) return
  box.innerHTML = (n >= 0 ? row('チップ', chips(n - n % (n >= 1e10 ? 1e8 : n >= 1e8 ? 1e4 : 1))) : '') + row('持ち物', me.inventory.length) + (p.joined ? row('パスの対戦', p.counted + '回') + row('始めた日', new Date(p.joined).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' })) : '')
  if (p.tag) d.querySelector('.card .n span').textContent = '会員　#' + p.tag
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
  me = { wallet: me?.id === m.id ? me.wallet : undefined, ...m }; saved = m.equipment; if (!offline) keepGear(saved)   // 卓が使う控え
  avatarSettings = { ...m.avatar }; trial = {}
  $('who').textContent = m.name + (offline ? '(お試し)' : '')
  wear(saved); openStation(scene.station || 'avatar'); portrait(2500)
}

// 起動
;(async () => {
  for (let n = 0; !catalog; n++) try { catalog = await api('catalog') } catch {   // 電波の弱い所でも、空の欄のままにしない
    if (n < 2) { await new Promise(r => setTimeout(r, 1200)); continue }
    $('who').textContent = 'サーバーにつながりません'; $('items').className = 'lost'; $('items').innerHTML = '<p>つながりませんでした。<br>電波のよい所で、もう一度試してください。</p><button class="gold">もう一度読み込む</button>'; $('items').onclick = () => location.reload(); return
  }
  document.body.classList.remove('load')
  byId = new Map(catalog.items.map(i => [i.id, i]))
  const back = await googleReturn()   // Google の画面から戻ってきた所なら、続きをする
  token = LS.noirToken || null
  if (back?.token) try { return await arrive(back) } catch { }
  if (!token) {
    onboarding()
    if (back?.error) accountNotice(back.error)
    return
  }
  try {
    const current = await api('me'); if (returnToFriend()) return
    start(current)
    if (back) { await accountDialog(); accountNotice(back.linked ? DONE + '。' : back.other ? 'このGoogleは、前に作った別のデータとつながっています。そちらを使うときは「前のデータに切り替える」を押してください。' : back.error || 'Googleの画面を閉じました。') }
  }
  catch (e) {
    if (e.status === 401) { changeSession('', token); token = null; return onboarding() }
    if (e.stopped) return stopped(e.stopped)
    if (e.status === 503) return goOffline()
    toast(e.message); goOffline()
  }
})()
