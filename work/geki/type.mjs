// 演出の英語の文字(黒と金の NOIR の形)と、言葉の一覧。文字は先に絵にしておき、動かすのは位置・大きさ・濃さだけ。
// 書体は Bodoni Moda の斜体(本人の選択 Dec 26「案1」)。小さい数字と見込みは、線が消えないように小さい字用の noir-a2 を使う。
// SIL Open Font License。使う文字だけに絞った woff2 と許諾の文は work/art/geki/(noir-a.woff2・noir-a2.woff2・OFL-BodoniModa.txt)
import {rng} from './core/math.mjs'
export const FACE = {family: 'Noir A', num: 'Noir A2', weight: 600, track: 0.015, cap: 0.7, edge: 0.012, rule: 0.012, ink: 0.07}
// 出る言葉の一覧。役の名前は正しい英語の名前
export const WORDS = {勝負: 'ALL IN', 最後の一枚: 'THE RIVER', 奇跡: 'MIRACLE', 勝つ見込み: 'WIN CHANCE', 引き分け: 'SPLIT POT',
  ハイカード: 'HIGH CARD', ワンペア: 'ONE PAIR', ツーペア: 'TWO PAIR', スリーカード: 'THREE OF A KIND', ストレート: 'STRAIGHT', フラッシュ: 'FLUSH', フルハウス: 'FULL HOUSE', フォーカード: 'FOUR OF A KIND', ストレートフラッシュ: 'STRAIGHT FLUSH', ロイヤルフラッシュ: 'ROYAL FLUSH'}
export const en = t => WORDS[t] || t
const GOLD = [[0, '#fffaf0'], [0.3, '#f6dfa6'], [0.5, '#d9ab5a'], [0.56, '#a8742c'], [0.74, '#ecca82'], [1, '#c08c3e']]
const FLAME = [[0, '#ffffff'], [0.34, '#fff6e6'], [0.52, '#ffdcae'], [0.58, '#d98a56'], [0.78, '#ffe9c8'], [1, '#eab77a']]
// tone: gold | red | rainbow
export function letter(text, size, tone = 'gold', line = false, face = FACE) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), font = `${face.weight} ${size}px "${face.family}",serif`; x.font = font
  const ch = [...text], tr = face.track * size, wid = i => x.measureText(text.slice(0, i)).width + i * tr, W = wid(ch.length) - tr, pos = ch.map((v, i) => wid(i)), pad = size * 0.34
  const H = size * (face.cap + 0.62) + (line ? size * 0.2 : 0); c.width = Math.ceil(W + pad * 2); c.height = Math.ceil(H)
  const base = size * (0.31 + face.cap)
  const draw = (f, dy = 0) => { x.save(); x.translate(pad, base + dy); ch.forEach((v, i) => f(v, pos[i])); x.restore() }
  const grad = s => { const g = x.createLinearGradient(0, -size * face.cap, 0, 0); s.forEach(([o, v]) => g.addColorStop(o, v)); return g }
  x.font = font; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; x.miterLimit = 2
  // うしろの光(にじみは控えめに、字の形がはっきり見えるように)と、暗い影
  x.shadowColor = tone === 'red' ? '#ff3b1ed0' : tone === 'rainbow' ? '#bfe4ffc0' : '#ffb547b0'; x.shadowBlur = size * 0.16; x.fillStyle = '#000'; draw((v, p) => x.fillText(v, p, 0)); x.shadowBlur = 0
  x.lineWidth = size * face.ink; x.strokeStyle = '#080604d8'; draw((v, p) => x.strokeText(v, p, 0)); x.lineWidth = size * 0.03; x.strokeStyle = '#080604'; draw((v, p) => x.strokeText(v, p, 0), size * 0.018)
  // 面: 上から下へ、金属の映りこみ。虹は、白金の上に色が流れる箔
  if (tone === 'rainbow') { x.save(); x.translate(pad, base); const g = x.createLinearGradient(0, 0, W, -size * 0.3); for (let k = 0; k <= 12; k++) g.addColorStop(k / 12, `hsl(${(340 + k * 42) % 360} 92% 74%)`); x.fillStyle = g; ch.forEach((v, i) => x.fillText(v, pos[i], 0)); x.fillStyle = grad([[0, '#ffffffe0'], [0.4, '#ffffff40'], [0.52, '#ffffff00'], [0.57, '#00000038'], [0.75, '#ffffff50'], [1, '#ffffff00']]); ch.forEach((v, i) => x.fillText(v, pos[i], 0)); x.restore() }
  else draw((v, p) => { x.fillStyle = grad(tone === 'red' ? FLAME : GOLD); x.fillText(v, p, 0) })
  x.lineWidth = Math.max(1, size * face.edge); x.strokeStyle = tone === 'rainbow' ? '#ffffffb0' : '#fff4d8a0'; draw((v, p) => x.strokeText(v, p, 0))
  if (line) { // 役の名前の下: 両端が消える細い線と、真ん中のひし形
    const y = base + size * 0.2, l = c.width * 0.06, r = c.width * 0.94, m = c.width / 2, d = size * 0.05, g = x.createLinearGradient(l, 0, r, 0), col = tone === 'rainbow' ? '255,255,255' : '240,205,130'
    ;[[0, 0], [0.2, 1], [0.8, 1], [1, 0]].forEach(([o, a]) => g.addColorStop(o, `rgba(${col},${a})`)); x.fillStyle = g; const h = Math.max(2, size * face.rule); x.fillRect(l, y - h / 2, m - l - d * 2.4, h); x.fillRect(m + d * 2.4, y - h / 2, r - m - d * 2.4, h)
    x.save(); x.translate(m, y); x.rotate(Math.PI / 4); x.fillStyle = `rgb(${col})`; x.fillRect(-d * 0.8, -d * 0.8, d * 1.6, d * 1.6); x.restore() }
  return c
}
// 帯: 黒いガラスに、細い金の線。色は光の筋だけに使う
export function plate(w, h, tone) {
  const r = rng(41), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h
  const g = x.createLinearGradient(0, 0, 0, h), [a, b, m] = tone === 'red' ? ['#0a0203', '#22040a', '#560914'] : tone === 'rainbow' ? ['#06060c', '#12132a', '#262a52'] : ['#050504', '#0e0c08', '#1f1a10']
  ;[[0, a], [0.3, b], [0.5, m], [0.7, b], [1, a]].forEach(([o, v]) => g.addColorStop(o, v)); x.fillStyle = g; x.fillRect(0, h * 0.13, w, h * 0.74)
  x.save(); x.beginPath(); x.rect(0, h * 0.13, w, h * 0.74); x.clip()
  for (let i = 0; i < 16; i++) { const px = r() * w, l = w * (0.02 + r() * 0.07), v = r(), col = tone === 'rainbow' ? `hsla(${v * 360 | 0} 90% 70%/${0.05 + r() * 0.12})` : tone === 'red' ? `rgba(255,${50 + v * 60 | 0},40,${0.03 + r() * 0.07})` : `rgba(255,214,140,${0.02 + r() * 0.07})`; x.fillStyle = col; x.beginPath(); x.moveTo(px, h); x.lineTo(px + l, h); x.lineTo(px + l + h * 0.5, 0); x.lineTo(px + h * 0.5, 0); x.fill() }
  const s = x.createLinearGradient(0, h * 0.13, 0, h * 0.5); s.addColorStop(0, '#ffffff26'); s.addColorStop(1, '#ffffff00'); x.fillStyle = s; x.fillRect(0, h * 0.13, w, h * 0.3); x.restore()
  for (const [y, t, al] of [[0.13, 0.014, 1], [0.87, 0.014, 1], [0.175, 0.005, 0.6], [0.825, 0.005, 0.6]]) { const l = x.createLinearGradient(0, 0, w, 0); if (tone === 'rainbow') for (let k = 0; k <= 8; k++) l.addColorStop(k / 8, `hsl(${k * 45} 90% 76%)`); else [[0, '#8a5c22'], [0.25, '#f3d795'], [0.5, '#fffaf0'], [0.75, '#f3d795'], [1, '#8a5c22']].forEach(([o, v]) => l.addColorStop(o, v)); x.globalAlpha = al; x.fillStyle = l; x.fillRect(0, h * y - h * t / 2, w, h * t) }
  x.globalAlpha = 1; return c
}
