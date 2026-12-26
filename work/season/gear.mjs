// 着けた報酬を、自分の画面の卓に出す。着けている物は localStorage.noirGear(サーバーで確かめた物の控え)。
// 絵を読む時と材質を作る時に1回だけ使い、毎コマの計算と描く回数は増やさない。
import { asset } from '../mobile.mjs'
export function gear() { try { return JSON.parse(localStorage.noirGear || '{}') || {} } catch { return {} } }
const BACK = { 'cards.s1-ink': 'back-ink', 'cards.s1-gold': 'back-gold', 'cards.s1-crown': 'back-crown', 'cards.founder': 'back-founder' }
// カード裏の絵(着けていなければ null)
export const backArt = (g = gear()) => { const f = BACK[g.cards]; return f ? asset('art/season/' + f + '.webp') : null }

// 卓の布: 深い緑と同じ作りで、2色(明るい所・暗い所)と、起毛の色だけを変える
const CLOTH = { 'tables.s1-moss': ['#2c3f1f', '#1d2b14', '#6f8856'], 'tables.s1-midnight': ['#10204a', '#0a1532', '#4d659c'], 'tables.s1-royal': ['#17161a', '#0b0a0c', '#4d4850', 1] }
export const cloth = (g = gear()) => CLOTH[g.table] || null

// チップの縁: 額面の絵の上に、縁だけの透明な絵を重ねて1枚にする(額面と色は変えない)
const EDGE = { 'chips.s1-line': 'line', 'chips.s1-seal': 'seal' }
const loaded = {}
export function chipEdge(tex, part, done, g = gear()) {
  const k = EDGE[g.chips]; if (!k) return done(tex)
  const u = asset('art/season/chip-' + k + '-' + part + '.webp')
  loaded[u] ??= new Promise((ok, ng) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = ng; i.src = u })
  loaded[u].then(over => { const im = tex.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.drawImage(over, 0, 0, c.width, c.height); tex.image = c; tex.needsUpdate = true; done(tex) }, () => done(tex))
}

// 手袋と袖口: 自分の腕の材質の色を変える。part = Kidskin(手袋) / Dye_suit(上着の袖) / Cotton(袖口。シャツの見える所)。side = R / L(左右で違う色を返してよい)
export function armColor(part, side, g = gear()) {
  if (part === 'Kidskin') return g.gloves === 'gloves.s1-wine' ? '#4a0a18' : g.gloves === 'gloves.s1-half' && side === 'L' ? '#e9e2d2' : null
  if (part === 'Cotton') return g.cuffs === 'cuffs.s1-ivory' ? '#d0b88a' : null
  return null
}

// 枠(名札の丸い絵のふち)・腕時計・ピンの、絵と形のファイル
const FRAME = { 'frames.s1-brass': 'frame-s1-brass', 'frames.s1-obsidian': 'frame-s1-obsidian' }, WATCH = { 'watches.s1-rect': 'watch-s1' }
export const frameArt = (g = gear()) => FRAME[g.frame] ? asset('art/season/' + FRAME[g.frame] + '.webp') : null
export const watchGlb = (g = gear()) => WATCH[g.watch] ? asset('avatars/' + WATCH[g.watch] + '.glb') : null

// 勝った時の光: 自分の2枚のまわりを0.8秒だけ光らせる。画面の部品1つの濃さだけを動かし、卓は描き直さない
export function winLight(hand, host) {
  const kind = { 'winfx.s1-line': 1, 'winfx.s1-crown': 2 }[gear().winfx]; if (!kind || !hand) return
  const cs = [...hand.querySelectorAll('.card')].map(e => e.getBoundingClientRect()).filter(r => r.width); if (!cs.length) return
  const h = host.getBoundingClientRect(), l = Math.min(...cs.map(r => r.left)) - h.left, t = Math.min(...cs.map(r => r.top)) - h.top, w = Math.max(...cs.map(r => r.right)) - h.left - l, H = Math.max(...cs.map(r => r.bottom)) - h.top - t
  const d = document.createElement('div'); d.className = 's1win'; d.style.cssText = `position:absolute;z-index:6;pointer-events:none;left:${l - 5}px;top:${t - 5}px;width:${w + 10}px;height:${H + 10}px;border-radius:8px;border:2px solid #fff0c4;box-shadow:0 0 6px #ffe2a0,0 0 20px #f0b64f,0 0 44px #d8902a99,inset 0 0 14px #f0b64f88;opacity:0;will-change:opacity,transform`
  if (kind === 2) d.innerHTML = '<svg viewBox="-160 -110 320 200" style="position:absolute;left:50%;bottom:100%;width:62%;translate:-50% -4px;overflow:visible;filter:drop-shadow(0 0 5px #ffd27a) drop-shadow(0 0 14px #e09a2c)" fill="none" stroke="#fff0c4" stroke-width="9" stroke-linejoin="round"><path d="M-112 58L-150-48-74 8-62-84 0-4 62-84 74 8 150-48 112 58zM-108 80H108"/></svg>'
  host.append(d); d.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'scale(1)', offset: .3 }, { opacity: 1, offset: .6 }, { opacity: 0, transform: 'scale(1.03)' }], { duration: 800, easing: 'ease-out' }).onfinish = () => d.remove()
}
