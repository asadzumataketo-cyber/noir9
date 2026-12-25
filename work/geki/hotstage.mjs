// 「激アツ」版の、画面に重ねる部分: 暗転・光・色のオーラ・カットイン・役の名前・増える数字・見込みの灯り。
// 文字は先に絵にしておき、動かすのは位置・大きさ・濃さだけ(スマホでも軽い)。director.now の値をそのまま渡す。
//   const ui = new HotStage(入れ物, {bottom: () => 下の操作の高さ}); await ui.ready; 毎コマ ui.set(director.now, {role, amount, t})
// 文字は英語。形と言葉は type.mjs(本人の選択 Dec 26「案1」= Bodoni Moda の斜体、SIL Open Font License)。渡す言葉は、ゲームの中の日本語のまま
import {clamp, lerp, smooth} from './core/math.mjs'
import {COLORS, HOPE, hope, NAMES} from './hot.mjs'
import {en, FACE, letter, plate} from './type.mjs'
const RB = ['#ff3b5c', '#ff9a2e', '#ffe14a', '#36e07c', '#36b7ff', '#9a6bff', '#ff4fd0']
const out3 = u => 1 - (1 - clamp(u)) ** 3
const CSS = `.hot{position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict}.hot>*{position:absolute;opacity:0;will-change:transform,opacity}.hot .full{inset:0}
.hot .black{background:#000}.hot .flash{background:radial-gradient(circle at 50% 42%,#fffdf0 0,#ffe9a8 34%,#ffc24a88 70%,#ff9a1e44 100%)}
.hot .aura{inset:-2px;box-shadow:inset 0 0 14vmin 3vmin var(--c),inset 0 0 3vmin .6vmin var(--c)}
.hot .rb{inset:-2px;-webkit-mask:radial-gradient(ellipse 62% 66% at 50% 46%,#0000 62%,#000 100%);mask:radial-gradient(ellipse 62% 66% at 50% 46%,#0000 62%,#000 100%);background:conic-gradient(from 0deg at 50% 46%,${RB.join()},${RB[0]});}
.hot .cut{left:-10%;width:120%}.hot canvas{display:block}
.hot .name,.hot .word{left:0;top:0;transform-origin:50% 50%}
.hot .shine{-webkit-mask-size:100% 100%;mask-size:100% 100%;background:linear-gradient(105deg,#fff0 42%,#fffffff0 50%,#fff0 58%) no-repeat;background-size:300% 100%}
.hot .count{left:0;right:0;text-align:center;font:600 40px/1 "Noir A2",serif;letter-spacing:.015em;font-variant-numeric:tabular-nums}
.hot .count b{display:inline-block;padding:0 .12em;font-weight:inherit;color:transparent;background:linear-gradient(#fffaf0,#f6dfa6 34%,#d3a354 54%,#f0d08c 76%,#c08c3e);-webkit-background-clip:text;background-clip:text;filter:drop-shadow(0 1px 1px #0a0604) drop-shadow(0 0 5px #0a0604cc)}
/* 細い字が、チップの山や奥の人の上でも読めるように、うしろを少し暗くする */
.hot .count::before,.hot .gauge::before{content:'';position:absolute;z-index:-1;inset:-40% 24%;background:radial-gradient(closest-side,#000d 35%,#0000)}.hot .gauge::before{inset:-14px calc(50% - 190px);background:radial-gradient(closest-side,#000b 30%,#0000)}
.hot .shade{left:0;right:0;top:0;background:linear-gradient(90deg,#0000 2%,#000 24%,#000 76%,#0000 98%);-webkit-mask:linear-gradient(#0000,#000 32%,#000 72%,#0000);mask:linear-gradient(#0000,#000 32%,#000 72%,#0000)}
.hot .gauge{left:0;right:0;display:grid;justify-items:center;gap:8px;color:#f7ecd4;font:600 15px/1 "Noir A2",serif;letter-spacing:.16em;text-shadow:0 1px 3px #000,0 0 8px #000}.hot .gauge em{font:600 30px/1 "Noir A2",serif;letter-spacing:.02em;margin-left:10px;vertical-align:-.12em}.hot .gauge i{display:flex;gap:5px}.hot .gauge s{width:46px;height:4px;background:#d8b46833}`
export class HotStage {
  constructor(box, {bottom = () => 0, top = () => 0, clear = null} = {}) {
    if (!document.getElementById('hot-css')) { const s = document.createElement('style'); s.id = 'hot-css'; s.textContent = CSS; document.head.append(s) }
    const el = (c, p = this.root) => { const e = document.createElement('div'); e.className = c; p.append(e); return e }
    this.root = document.createElement('div'); this.root.className = 'hot'; this.root.setAttribute('aria-hidden', 'true'); box.append(this.root)
    this.aura = COLORS.map(c => { const e = el(c === 'rainbow' ? 'full rb' : 'full aura'); e.style.setProperty('--c', c); return e }); this.black = el('full black'); this.cut = el('cut'); this.word = el('word'); this.gauge = el('gauge'); this.shade = el('shade'); this.name = el('name'); this.shine = el('name shine'); this.count = el('count'); this.count.innerHTML = '<b></b>'; this.flash = el('full flash')
    this.gauge.innerHTML = '<div>' + en('勝つ見込み') + '<em></em></div><i>' + COLORS.map(() => '<s></s>').join('') + '</i>'; this.lamps = [...this.gauge.querySelectorAll('s')]; this.pct = this.gauge.querySelector('em')
    this.bottom = bottom; this.top = top; this.clear = clear; this.art = {}; this.shown = {}; this.ready = Promise.all([FACE.family, FACE.num].map(n => document.fonts.load(`${FACE.weight} 80px "${n}"`, 'A0'))).catch(() => {})
  }
  // line: 役の名前の下に、細い線とひし形を引く
  words(t, tone, line) { return this.pic('w' + t + tone + (line ? '_' : ''), () => letter(en(t), 190, tone, line)) }
  belt(tone) { return this.pic('b' + tone, () => plate(1400, 300, tone)) }
  pic(key, make) { return this.art[key] ||= make() }
  // 先に作っておくと、演出の途中で引っかからない
  warm(list) { for (const [t, tone] of list) this.words(t, tone, !['勝負', '最後の一枚', '奇跡'].includes(t)); for (const t of ['gold', 'red', 'rainbow']) this.belt(t) }
  put(el, key, c) { if (this.shown[el.className] !== key) { this.shown[el.className] = key; el.replaceChildren(c) } }
  show(e, o, tf) { const v = o < 0.004 ? 0 : o; if (e._o !== v) { e.style.opacity = v; e._o = v; e.style.visibility = v ? 'visible' : 'hidden' } if (v && tf !== undefined) e.style.transform = tf }
  set(n, {role = '', amount = 0, t = 0, big = false} = {}) {
    const W = this.root.clientWidth, H = this.root.clientHeight - this.bottom(), mid = H / 2, sh = n.shake || 0, jx = sh * 7 * Math.sin(t * 61), jy = sh * 7 * Math.cos(t * 78)
    this.show(this.black, n.black); this.show(this.flash, n.flash * 0.85)
    this.aura.forEach((e, i) => { const on = i === n.level ? n.aura : 0; this.show(e, on, i === 4 ? `scale(1.02)` : undefined); if (i === 4 && on) e.style.filter = `hue-rotate(${(t * 80) % 360 | 0}deg)` })
    { // カットイン: 帯が走りこみ、字が後から追いつき、反対へ抜ける
      const c = n.cut, u = c ? c.u : -1; if (u > 0 && u < 1) {
        const inn = out3(u / 0.2), go = smooth((u - 0.84) / 0.16), h = Math.min(H * 0.42, W * 0.24), art = this.belt(c.tone), wd = this.words(c.text, c.tone)
        this.put(this.cut, c.tone, art); art.style.cssText = `width:100%;height:${h}px`; this.show(this.cut, 1, `translate3d(${lerp(110, 0, inn) - 115 * go}%,${mid - h / 2 + jy}px,0) skewY(-4deg) scaleY(${lerp(0.2, 1, out3(u / 0.26)) * (1 - 0.75 * go)})`)
        const s = Math.min(h * 1.02 / wd.height, W * 0.86 / wd.width), ws = clamp((u - 0.1) / 0.13), k = lerp(2.3, 1, out3(ws)) + 0.05 * u; this.put(this.word, c.text, wd)
        this.show(this.word, Math.min(1, ws * 2) * (1 - go), `translate3d(${W / 2 - wd.width / 2 + lerp(14, -14, u) - W * 0.7 * go ** 2 + jx}px,${mid - wd.height / 2 - 2 + jy}px,0) rotate(-4deg) scale(${s * k})`)
      } else { this.show(this.cut, 0); this.show(this.word, 0) } }
    { const g = n.gauge || 0; if (g) { this.pct.textContent = Math.round(n.eq) + '%'; this.pct.style.color = n.lit < 0 ? '#f7ecd4' : n.lit === 4 ? '#fff' : COLORS[n.lit]; this.lamps.forEach((e, i) => { const on = i <= n.lit; if (e._n !== on) { e._n = on; e.style.background = !on ? '' : i === 4 ? `linear-gradient(90deg,${RB.join()})` : COLORS[i]; e.style.boxShadow = on ? `0 0 14px 2px ${i === 4 ? '#ffffff' : COLORS[i]}` : '' } }); if (!this.gaugeOn) { this.gaugeOn = true; this.gauge.style.top = Math.max(this.top() + (W > H * 1.4 ? 12 : 76), this.clear?.(W) || 0) + 'px' } } else this.gaugeOn = false; this.show(this.gauge, g) }   // clear(幅): 名前の枠の下の端。重ならない所に出す
    { const m = n.name; if (m && m.u > 0 && role) { // 役名: 奥からではなく手前から、どんと落ちてくる
      const tone = n.level === 4 ? 'rainbow' : 'gold', art = this.words(role, tone, true), out = smooth(1 - m.left / 0.35), s = Math.min(W * 0.88 / art.width, H * (big ? 0.44 : 0.4) / art.height), k = lerp(3.1, 1, out3(m.u / 0.17)) * (1 + 0.035 * Math.exp(-Math.max(0, m.u - 0.17) * 9) * Math.sin(m.u * 60)) + 0.025 * m.u, y = H * (big ? 0.635 : 0.4)
      const tf = `translate3d(${W / 2 - art.width / 2 + jx}px,${y - art.height / 2 + jy}px,0) scale(${s * k})`, o = clamp(m.u / 0.07) * (1 - out)
      if (this.shown.nm !== role + tone) { this.shown.nm = role + tone; this.name.replaceChildren(art); this.mask ||= {}; const url = this.mask[role + tone] ||= `url(${art.toDataURL()})`; Object.assign(this.shine.style, {width: art.width + 'px', height: art.height + 'px', webkitMaskImage: url, maskImage: url}) }
      { const sh = art.height * s * 1.3; if (this.shown.sh !== sh) this.shade.style.height = (this.shown.sh = sh) + 'px'; this.show(this.shade, o * 0.72 * clamp((m.u - 0.08) / 0.16), `translate3d(0,${y - sh / 2}px,0)`) }   // 細い字が、札やチップの上でも読めるように
      this.show(this.name, o, tf); const p = ((m.u - 0.3) % 1.5) / 0.55; this.show(this.shine, p > 0 && p < 1 ? o * 0.85 : 0, tf); if (p > 0 && p < 1) this.shine.style.backgroundPosition = `${lerp(100, 0, p)}% 0`
    } else { this.show(this.name, 0); this.show(this.shine, 0); this.show(this.shade, 0) } }
    { const c = n.count; if (c?.on && amount) { const k = 1 - (1 - c.k) ** 2.2, b = this.count.firstChild, v = '+' + Math.round(amount * k).toLocaleString('en-US'); if (b.textContent !== v) b.textContent = v; const pop = c.pop > 0 ? 0.34 * Math.exp(-c.pop * 7) * Math.cos(c.pop * 22) : 0; this.count.style.fontSize = Math.min(H * 0.17, W * 0.1) * 1.12 + 'px'; this.show(this.count, Math.min(1, c.left / 0.3), `translate3d(${jx}px,${H * (big ? 0.82 : role && n.name !== null ? 0.68 : 0.36)}px,0) scale(${0.8 + 0.2 * k + pop})`) } else this.show(this.count, 0) }
  }
}
export {hope, HOPE, NAMES}
