// 「激アツ」版の、画面に重ねる部分: 暗転・光・色のオーラ・カットイン・筆文字の役名・増える数字・見込みの灯り。
// 文字は先に絵にしておき、動かすのは位置・大きさ・濃さだけ(スマホでも軽い)。director.now の値をそのまま渡す。
//   const ui = new HotStage(入れ物, {bottom: () => 下の操作の高さ}); await ui.ready; 毎コマ ui.set(director.now, {role, amount, t})
// 筆の字は「Yuji Boku」、数字は「Cinzel」(どちらも SIL Open Font License。文字を絞って入れる)
import {clamp, lerp, rng, smooth} from './core/math.mjs'
import {COLORS, HOPE, hope, NAMES} from './hot.mjs'
const RB = ['#ff3b5c', '#ff9a2e', '#ffe14a', '#36e07c', '#36b7ff', '#9a6bff', '#ff4fd0']
const out3 = u => 1 - (1 - clamp(u)) ** 3
// 筆文字を絵にする。tone: gold | red | rainbow
export function brush(text, size, tone = 'gold', seed = 1) {
  const r = rng(seed * 97 + text.length), c = document.createElement('canvas'), x = c.getContext('2d'), n = [...text].length, pad = size * 0.42, step = size * (n > 6 ? 0.84 : 0.9)
  c.width = Math.ceil(step * n + pad * 2); c.height = Math.ceil(size * 1.24 + pad * 1.3); x.font = `${size}px "Noir Brush","Hiragino Mincho ProN",serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'
  const at = [...text].map((ch, i) => ({ch, x: pad + step * (i + 0.5), y: c.height / 2 + (r() - 0.5) * size * 0.07, a: (r() - 0.5) * 0.09, s: (i === 0 ? 1.1 : 1) * (0.95 + r() * 0.1)}))
  const each = f => at.forEach((k, i) => { x.save(); x.translate(k.x, k.y); x.rotate(k.a - 0.02); x.transform(1, 0, -0.1, 1, 0, 0); x.scale(k.s, k.s); f(k.ch, i); x.restore() })
  const grad = (stops, h = size) => { const g = x.createLinearGradient(0, -h * 0.55, 0, h * 0.55); stops.forEach(([o, v]) => g.addColorStop(o, v)); return g }
  x.shadowColor = tone === 'red' ? '#ff2a10' : tone === 'rainbow' ? '#ffffff' : '#ff9d1e'; x.shadowBlur = size * 0.2; x.lineWidth = size * 0.2; x.strokeStyle = '#0b0604'; each(ch => x.strokeText(ch, 0, 0)); x.shadowBlur = 0
  x.lineWidth = size * 0.125; x.strokeStyle = grad(tone === 'red' ? [[0, '#fff0c0'], [0.5, '#e2a63a'], [1, '#7a3c08']] : [[0, '#fffbe6'], [0.5, '#d99a2b'], [1, '#6d3a08']]); each(ch => x.strokeText(ch, 0, 0)); x.lineWidth = size * 0.055; x.strokeStyle = '#1a0a04'; each(ch => x.strokeText(ch, 0, 0))
  if (tone === 'rainbow') { each((ch, i) => { const g = x.createLinearGradient(-size * 0.5, 0, size * 0.5, 0), q = i / n * 6; for (let k = 0; k <= 4; k++) { const v = q + k / 4 * 6 / n; g.addColorStop(k / 4, `hsl(${(v / 6 * 330 + 350) % 360} 95% 58%)`) } x.fillStyle = g; x.fillText(ch, 0, 0) }); x.fillStyle = grad([[0, '#ffffffd8'], [0.42, '#ffffff30'], [0.5, '#ffffff00'], [1, '#00000030']]) } else x.fillStyle = grad(tone === 'red' ? [[0, '#ffd0a0'], [0.3, '#ff4a2a'], [0.55, '#c40d12'], [0.8, '#ff5a2e'], [1, '#7a0208']] : [[0, '#fffdf0'], [0.28, '#ffe58a'], [0.5, '#e8a22a'], [0.56, '#a9620f'], [0.78, '#ffd867'], [1, '#8a4a08']])
  each(ch => x.fillText(ch, 0, 0))
  // かすれ: 字の上にだけ、筆の向きに細い線を抜く
  x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < n * 26; i++) { const y = r() * c.height, w = size * (0.15 + r() * 0.6), px = r() * c.width; x.strokeStyle = `rgba(20,8,2,${0.1 + r() * 0.22})`; x.lineWidth = size * (0.002 + r() * 0.007); x.beginPath(); x.moveTo(px, y); x.lineTo(px + w, y - w * 0.16); x.stroke() }
  x.globalCompositeOperation = 'source-over'; return c
}
// 黒い漆の帯。上下のふちは筆でさっと引いた金
function band(w, h, tone) {
  const r = rng(77), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h
  const edge = (y, d) => { x.beginPath(); x.moveTo(0, y); for (let i = 0; i <= 90; i++) x.lineTo(w * i / 90, y + (r() - 0.5) * h * 0.022 + d * h * 0.03 * Math.sin(i * 0.4)) }
  const g = x.createLinearGradient(0, 0, 0, h); (tone === 'red' ? ['#2a0206', '#8d0712', '#d8121c', '#8d0712', '#2a0206'] : tone === 'rainbow' ? ['#0a0714', '#241240', '#40205f', '#241240', '#0a0714'] : ['#050403', '#120d07', '#2b1d0a', '#120d07', '#050403']).forEach((v, i) => g.addColorStop(i / 4, v)); x.fillStyle = g; x.fillRect(0, h * 0.1, w, h * 0.8)
  for (let i = 0; i < 90; i++) { const y = h * (0.12 + r() * 0.76), l = w * (0.08 + r() * 0.4), px = r() * w; x.fillStyle = tone === 'rainbow' ? RB[i % 7] + '55' : `rgba(255,${190 + r() * 50 | 0},${90 + r() * 80 | 0},${0.05 + r() * 0.22})`; x.fillRect(px, y, l, 1 + r() * h * 0.014) }
  for (const [y, d] of [[h * 0.1, 1], [h * 0.9, -1]]) for (let k = 0; k < 5; k++) { edge(y + (r() - 0.5) * h * 0.05, d); x.strokeStyle = ['#7a4a12', '#c98a2c', '#ffd873', '#fff3c4', '#e0a03a'][k]; x.globalAlpha = 0.9 - k * 0.12; x.lineWidth = h * (0.045 - k * 0.008); x.stroke() }
  x.globalAlpha = 1; return c
}
const CSS = `.hot{position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict}.hot>*{position:absolute;opacity:0;will-change:transform,opacity}.hot .full{inset:0}
.hot .black{background:#000}.hot .flash{background:radial-gradient(circle at 50% 42%,#fffdf0 0,#ffe9a8 34%,#ffc24a88 70%,#ff9a1e44 100%)}
.hot .aura{inset:-2px;box-shadow:inset 0 0 14vmin 3vmin var(--c),inset 0 0 3vmin .6vmin var(--c)}
.hot .rb{inset:-2px;-webkit-mask:radial-gradient(ellipse 62% 66% at 50% 46%,#0000 62%,#000 100%);mask:radial-gradient(ellipse 62% 66% at 50% 46%,#0000 62%,#000 100%);background:conic-gradient(from 0deg at 50% 46%,${RB.join()},${RB[0]});}
.hot .cut{left:-10%;width:120%}.hot canvas{display:block}
.hot .name,.hot .word{left:0;top:0;transform-origin:50% 50%}
.hot .shine{-webkit-mask-size:100% 100%;mask-size:100% 100%;background:linear-gradient(105deg,#fff0 42%,#fffffff0 50%,#fff0 58%) no-repeat;background-size:300% 100%}
.hot .count{left:0;right:0;text-align:center;font:900 40px/1 "Noir Num","Hiragino Mincho ProN",serif;letter-spacing:.01em;font-variant-numeric:tabular-nums}
.hot .count b{display:inline-block;font-weight:900;color:transparent;background:linear-gradient(#fffef2,#ffe08a 38%,#d98f1f 58%,#fff0b0 78%,#b06a12);-webkit-background-clip:text;background-clip:text;filter:drop-shadow(0 2px 0 #3a1a04) drop-shadow(0 0 8px #ff9a1ecc)}
.hot .gauge{left:0;right:0;display:grid;justify-items:center;gap:7px;color:#f7ecd4;font:600 14px/1 "Hiragino Sans","Noto Sans JP",system-ui,sans-serif;text-shadow:0 1px 3px #000,0 0 8px #000}.hot .gauge i{display:flex;gap:7px}.hot .gauge s{width:44px;height:9px;border-radius:5px;background:#1b1a18;border:1px solid #6b5630;transform:skewX(-18deg)}.hot .gauge em{font-style:normal;font:900 26px/1 "Noir Num",serif;margin-left:6px}`
export class HotStage {
  constructor(box, {bottom = () => 0, top = () => 0, clear = null} = {}) {
    if (!document.getElementById('hot-css')) { const s = document.createElement('style'); s.id = 'hot-css'; s.textContent = CSS; document.head.append(s) }
    const el = (c, p = this.root) => { const e = document.createElement('div'); e.className = c; p.append(e); return e }
    this.root = document.createElement('div'); this.root.className = 'hot'; this.root.setAttribute('aria-hidden', 'true'); box.append(this.root)
    this.aura = COLORS.map(c => { const e = el(c === 'rainbow' ? 'full rb' : 'full aura'); e.style.setProperty('--c', c); return e }); this.black = el('full black'); this.cut = el('cut'); this.word = el('word'); this.gauge = el('gauge'); this.name = el('name'); this.shine = el('name shine'); this.count = el('count'); this.count.innerHTML = '<b></b>'; this.flash = el('full flash')
    this.gauge.innerHTML = '<div>勝つ見込み<em></em></div><i>' + COLORS.map(() => '<s></s>').join('') + '</i>'; this.lamps = [...this.gauge.querySelectorAll('s')]; this.pct = this.gauge.querySelector('em')
    this.bottom = bottom; this.top = top; this.clear = clear; this.art = {}; this.shown = {}; this.ready = Promise.all([document.fonts.load('80px "Noir Brush"', '勝負'), document.fonts.load('900 40px "Noir Num"', '0')]).catch(() => {})
  }
  pic(key, make) { return this.art[key] ||= make() }
  // 先に作っておくと、演出の途中で引っかからない
  warm(list) { for (const [t, tone] of list) this.pic('w' + t + tone, () => brush(t, 190, tone)); for (const t of ['gold', 'red', 'rainbow']) this.pic('b' + t, () => band(1400, 300, t)) }
  put(el, key, c) { if (this.shown[el.className] !== key) { this.shown[el.className] = key; el.replaceChildren(c) } }
  show(e, o, tf) { const v = o < 0.004 ? 0 : o; if (e._o !== v) { e.style.opacity = v; e._o = v; e.style.visibility = v ? 'visible' : 'hidden' } if (v && tf !== undefined) e.style.transform = tf }
  set(n, {role = '', amount = 0, t = 0, big = false} = {}) {
    const W = this.root.clientWidth, H = this.root.clientHeight - this.bottom(), mid = H / 2, sh = n.shake || 0, jx = sh * 7 * Math.sin(t * 61), jy = sh * 7 * Math.cos(t * 78)
    this.show(this.black, n.black); this.show(this.flash, n.flash * 0.85)
    this.aura.forEach((e, i) => { const on = i === n.level ? n.aura : 0; this.show(e, on, i === 4 ? `scale(1.02)` : undefined); if (i === 4 && on) e.style.filter = `hue-rotate(${(t * 80) % 360 | 0}deg)` })
    { // カットイン: 帯が走りこみ、字が後から追いつき、反対へ抜ける
      const c = n.cut, u = c ? c.u : -1; if (u > 0 && u < 1) {
        const inn = out3(u / 0.2), go = smooth((u - 0.84) / 0.16), h = Math.min(H * 0.42, W * 0.24), art = this.pic('b' + c.tone, () => band(1400, 300, c.tone)), wd = this.pic('w' + c.text + c.tone, () => brush(c.text, 190, c.tone))
        this.put(this.cut, c.tone, art); art.style.cssText = `width:100%;height:${h}px`; this.show(this.cut, 1, `translate3d(${lerp(110, 0, inn) - 115 * go}%,${mid - h / 2 + jy}px,0) skewY(-4deg) scaleY(${lerp(0.2, 1, out3(u / 0.26)) * (1 - 0.75 * go)})`)
        const s = Math.min(h * 1.3 / wd.height, W * 0.86 / wd.width), ws = clamp((u - 0.1) / 0.13), k = lerp(2.3, 1, out3(ws)) + 0.05 * u; this.put(this.word, c.text, wd)
        this.show(this.word, Math.min(1, ws * 2) * (1 - go), `translate3d(${W / 2 - wd.width / 2 + lerp(14, -14, u) - W * 0.7 * go ** 2 + jx}px,${mid - wd.height / 2 - 2 + jy}px,0) rotate(-4deg) scale(${s * k})`)
      } else { this.show(this.cut, 0); this.show(this.word, 0) } }
    { const g = n.gauge || 0; if (g) { this.pct.textContent = Math.round(n.eq) + '%'; this.pct.style.color = n.lit < 0 ? '#f7ecd4' : n.lit === 4 ? '#fff' : COLORS[n.lit]; this.lamps.forEach((e, i) => { const on = i <= n.lit; if (e._n !== on) { e._n = on; e.style.background = !on ? '' : i === 4 ? `linear-gradient(90deg,${RB.join()})` : COLORS[i]; e.style.boxShadow = on ? `0 0 14px 2px ${i === 4 ? '#ffffff' : COLORS[i]}` : '' } }); if (!this.gaugeOn) { this.gaugeOn = true; this.gauge.style.top = Math.max(this.top() + (W > H * 1.4 ? 12 : 76), this.clear?.(W) || 0) + 'px' } } else this.gaugeOn = false; this.show(this.gauge, g) }   // clear(幅): 名前の枠の下の端。重ならない所に出す
    { const m = n.name; if (m && m.u > 0 && role) { // 役名: 奥からではなく手前から、どんと落ちてくる
      const tone = n.level === 4 ? 'rainbow' : 'gold', art = this.pic('w' + role + tone, () => brush(role, 190, tone)), out = smooth(1 - m.left / 0.35), s = Math.min(W * 0.9 / art.width, H * (big ? 0.44 : 0.4) / art.height), k = lerp(3.1, 1, out3(m.u / 0.17)) * (1 + 0.035 * Math.exp(-Math.max(0, m.u - 0.17) * 9) * Math.sin(m.u * 60)) + 0.025 * m.u, y = H * (big ? 0.6 : 0.4)
      const tf = `translate3d(${W / 2 - art.width / 2 + jx}px,${y - art.height / 2 + jy}px,0) scale(${s * k})`, o = clamp(m.u / 0.07) * (1 - out)
      if (this.shown.nm !== role + tone) { this.shown.nm = role + tone; this.name.replaceChildren(art); this.mask ||= {}; const url = this.mask[role + tone] ||= `url(${art.toDataURL()})`; Object.assign(this.shine.style, {width: art.width + 'px', height: art.height + 'px', webkitMaskImage: url, maskImage: url}) }
      this.show(this.name, o, tf); const p = ((m.u - 0.3) % 1.5) / 0.55; this.show(this.shine, p > 0 && p < 1 ? o * 0.85 : 0, tf); if (p > 0 && p < 1) this.shine.style.backgroundPosition = `${lerp(100, 0, p)}% 0`
    } else { this.show(this.name, 0); this.show(this.shine, 0) } }
    { const c = n.count; if (c?.on && amount) { const k = 1 - (1 - c.k) ** 2.2, b = this.count.firstChild, v = '+' + Math.round(amount * k).toLocaleString('en-US'); if (b.textContent !== v) b.textContent = v; const pop = c.pop > 0 ? 0.34 * Math.exp(-c.pop * 7) * Math.cos(c.pop * 22) : 0; this.count.style.fontSize = Math.min(H * 0.17, W * 0.1) + 'px'; this.show(this.count, Math.min(1, c.left / 0.3), `translate3d(${jx}px,${H * (big ? 0.8 : role && n.name !== null ? 0.68 : 0.36)}px,0) scale(${0.8 + 0.2 * k + pop})`) } else this.show(this.count, 0) }
  }
}
export {hope, HOPE, NAMES}
