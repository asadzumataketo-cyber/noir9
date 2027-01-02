// ブラウザの無い所で、卓の画面(client.js・table.js・cards.js)をそのまま動かすための、小さい代わりの画面。試験と、動きの確認の絵のためだけに使う。
// 本物のブラウザではない。文字の並び方は計算せず、決まった置き場所を返す。3Dは計算だけして、絵は描かない(描く時は soft.mjs)
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'

export const W = 844, HT = 390
// ---- 時計: 1コマずつ進める。現実の時間とは関係なく、同じ動きが同じように起きる ----
export const clock = {t: 1000, base: 1.8e12, timers: [], rafs: [], id: 1}
const realNow = performance.now.bind(performance), realST = globalThis.setTimeout, realSI = globalThis.setImmediate
export const breathe = (ms = 0) => new Promise(r => ms ? realST(r, ms) : realSI(r))
export function installClock() {
  performance.now = () => clock.t; Date.now = () => clock.base + clock.t
  globalThis.setTimeout = (f, ms = 0, ...a) => { const id = clock.id++; clock.timers.push({id, at: clock.t + Math.max(0, +ms || 0), f: () => f(...a)}); return id }
  globalThis.setInterval = (f, ms, ...a) => { const id = clock.id++, go = {id, at: clock.t + ms, every: Math.max(1, ms), f: () => f(...a)}; clock.timers.push(go); return id }
  globalThis.clearTimeout = globalThis.clearInterval = id => { clock.timers = clock.timers.filter(x => x.id !== id) }
  globalThis.requestAnimationFrame = f => { const id = clock.id++; clock.rafs.push({id, f}); return id }; globalThis.cancelAnimationFrame = id => { clock.rafs = clock.rafs.filter(x => x.id !== id) }
  globalThis.requestIdleCallback = f => setTimeout(f, 1)
}
export const errors = []
process.on('unhandledRejection', e => errors.push(e))
const run = f => { try { const r = f(); r?.catch?.(e => errors.push(e)) } catch (e) { errors.push(e) } }
export async function frame(ms = 1000 / 60) {
  clock.t += ms
  for (let n = 0; n < 500; n++) { const due = clock.timers.filter(x => x.at <= clock.t).sort((a, b) => a.at - b.at)[0]; if (!due) break; if (due.every) due.at += due.every; else clock.timers = clock.timers.filter(x => x !== due); run(due.f) }
  const list = clock.rafs; clock.rafs = []; for (const r of list) run(() => r.f(clock.t)); await breathe()
}
// ---- 要素 ----
const VOID = new Set(['img', 'input', 'br', 'hr', 'meta', 'link']), camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), kebab = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase())
class Ev { constructor(type, o = {}) { Object.assign(this, {type, bubbles: true, defaultPrevented: false, button: 0}, o) } preventDefault() { this.defaultPrevented = true } stopPropagation() { this.stop = true } stopImmediatePropagation() { this.stop = this.now = true } }
class Target {
  addEventListener(t, f, o) { const c = o === true || !!o?.capture; (this._l ||= []).push({t, f, c, once: !!o?.once}) }
  removeEventListener(t, f) { this._l = (this._l || []).filter(x => x.t !== t || x.f !== f) }
  _fire(e, cap) { for (const x of [...(this._l || [])]) if (x.t === e.type && (cap === null || x.c === cap) && !e.now) { if (x.once) this.removeEventListener(x.t, x.f); run(() => (x.f.handleEvent || x.f).call(x.f.handleEvent ? x.f : this, e)) } if (!cap && this['on' + e.type]) run(() => this['on' + e.type](e)) }
  dispatchEvent(e) { e.target ||= this; const up = []; for (let n = this; n; n = n.parentNode) up.push(n); if (this !== globalThis.window && up.at(-1) === document) up.push(window); for (const n of [...up].reverse()) if (n !== this && !e.stop) n._fire(e, true); if (!e.stop) { this._fire(e, true); this._fire(e, false) } if (e.bubbles) for (const n of up) if (n !== this && !e.stop) n._fire(e, false); return !e.defaultPrevented }
}
class Style { constructor() { this._ = {} } setProperty(k, v) { this._[k] = String(v) } removeProperty(k) { delete this._[k] } getPropertyValue(k) { return this._[k] || '' } }
const styleOf = () => new Proxy(new Style(), {get: (s, k) => k in s || typeof k === 'symbol' ? s[k] : k === 'cssText' ? Object.entries(s._).map(x => x.join(':')).join(';') : s._[kebab(k)] ?? '', set: (s, k, v) => { if (k === '_') s._ = v; else if (k === 'cssText') { s._ = {}; for (const d of String(v).split(';')) { const i = d.indexOf(':'); if (i > 0) s._[d.slice(0, i).trim()] = d.slice(i + 1).trim() } } else s._[kebab(k)] = String(v); return true }})
const watchers = []
const tell = w => { if (!w.q) { w.q = true; queueMicrotask(() => { w.q = false; run(() => w.f([{type: 'childList', target: w.el, addedNodes: [], removedNodes: []}])) }) } }
const note = (el, name) => { for (const w of watchers) if ((w.el === el || w.o.subtree && w.el.contains(el)) && (name ? w.o.attributes && (!w.o.attributeFilter || w.o.attributeFilter.includes(name)) : w.o.childList)) tell(w) }
class TextN { constructor(t) { this.data = t; this.nodeType = 3 } get textContent() { return this.data } set textContent(t) { this.data = t } remove() { this.parentNode?.removeChild(this) } cloneNode() { return new TextN(this.data) } }
export class El extends Target {
  constructor(tag) {
    super(); this.tagName = tag.toUpperCase(); this.nodeType = 1; this.childNodes = []; this.attrs = {}; this.style = styleOf(); this.parentNode = null; this._v = ''
    const me = this; this.dataset = new Proxy({}, {get: (_, k) => typeof k === 'symbol' ? undefined : me.attrs['data-' + kebab(k)], set: (_, k, v) => { me.setAttribute('data-' + kebab(k), v); return true }, deleteProperty: (_, k) => { delete me.attrs['data-' + kebab(k)]; return true }})
    const get = () => (me.attrs.class || '').split(/\s+/).filter(Boolean), put = l => me.setAttribute('class', l.join(' '))
    this.classList = {add: (...c) => { const l = get(), n = c.filter(x => !l.includes(x)); if (n.length) put([...l, ...n]) }, remove: (...c) => { const l = get(); if (l.some(x => c.includes(x))) put(l.filter(x => !c.includes(x))) }, contains: c => get().includes(c), toggle: (c, on = !get().includes(c)) => { if (on !== get().includes(c)) on ? put([...get(), c]) : put(get().filter(x => x !== c)); return on }}
  }
  get children() { return this.childNodes.filter(n => n.nodeType === 1) } get firstChild() { return this.childNodes[0] || null } get lastChild() { return this.childNodes.at(-1) || null } get firstElementChild() { return this.children[0] || null } get lastElementChild() { return this.children.at(-1) || null } get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null }
  get nextElementSibling() { const c = this.parentNode?.children || []; return c[c.indexOf(this) + 1] || null }
  get isConnected() { for (let n = this; n; n = n.parentNode) if (n === document) return true; return false }
  get id() { return this.attrs.id || '' } set id(v) { this.setAttribute('id', v) } get className() { return this.attrs.class || '' } set className(v) { this.setAttribute('class', v) }
  get hidden() { return 'hidden' in this.attrs } set hidden(v) { if (!!v !== this.hidden) v ? this.setAttribute('hidden', '') : this.removeAttribute('hidden') } get disabled() { return 'disabled' in this.attrs } set disabled(v) { v ? this.setAttribute('disabled', '') : this.removeAttribute('disabled') }
  get value() { return this._v || this.attrs.value || '' } set value(v) { this._v = String(v) } get href() { return this.attrs.href || '' } set href(v) { this.attrs.href = v }
  setAttribute(k, v) { const was = this.attrs[k]; this.attrs[k] = String(v); if (k === 'style') this.style.cssText = v; if (was !== this.attrs[k]) note(this, k) } getAttribute(k) { return this.attrs[k] ?? null } hasAttribute(k) { return k in this.attrs } removeAttribute(k) { if (k in this.attrs) { delete this.attrs[k]; note(this, k) } } toggleAttribute(k, on = !(k in this.attrs)) { on ? this.setAttribute(k, '') : this.removeAttribute(k) }
  _take(n) { if (typeof n === 'string') n = new TextN(n); if (n.nodeType === 11) { const l = [...n.childNodes]; n.childNodes = []; l.forEach(x => { x.parentNode = null }); return l } n.parentNode?.removeChild(n); return [n] }
  append(...l) { for (const n of l.flatMap(x => this._take(x))) { n.parentNode = this; this.childNodes.push(n) } note(this) } appendChild(n) { this.append(n); return n } prepend(...l) { const a = l.flatMap(x => this._take(x)); a.forEach(n => { n.parentNode = this }); this.childNodes.unshift(...a); note(this) }
  insertBefore(n, ref) { const a = this._take(n); a.forEach(x => { x.parentNode = this }); const i = ref ? this.childNodes.indexOf(ref) : this.childNodes.length; this.childNodes.splice(i, 0, ...a); note(this); return n } after(...l) { const p = this.parentNode, next = p.childNodes[p.childNodes.indexOf(this) + 1]; l.forEach(n => p.insertBefore(typeof n === 'string' ? new TextN(n) : n, next)) } before(...l) { l.forEach(n => this.parentNode.insertBefore(typeof n === 'string' ? new TextN(n) : n, this)) }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) { this.childNodes.splice(i, 1); n.parentNode = null; note(this) } return n } remove() { this.parentNode?.removeChild(this) } replaceChildren(...l) { for (const n of [...this.childNodes]) this.removeChild(n); this.append(...l) } replaceWith(...l) { this.before(...l); this.remove() }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false }
  get textContent() { return this.childNodes.map(n => n.textContent).join('') } set textContent(t) { this.replaceChildren(...(t === '' || t == null ? [] : [new TextN(String(t))])) } get innerText() { return this.textContent } set innerText(t) { this.textContent = t }
  get innerHTML() { return this.childNodes.map(n => n.nodeType === 3 ? n.data : n.outerHTML).join('') } set innerHTML(h) { this.replaceChildren(); parse(String(h), this) } get outerHTML() { const t = this.tagName.toLowerCase(); return '<' + t + Object.entries(this.attrs).map(([k, v]) => ' ' + k + '="' + v + '"').join('') + '>' + (VOID.has(t) ? '' : this.innerHTML + '</' + t + '>') } insertAdjacentHTML(p, h) { const b = new El('div'); b.innerHTML = h; const l = [...b.childNodes]; p === 'beforeend' ? this.append(...l) : p === 'afterbegin' ? this.prepend(...l) : p === 'afterend' ? this.after(...l) : this.before(...l) } insertAdjacentElement(p, e) { p === 'beforeend' ? this.append(e) : p === 'afterend' ? this.after(e) : p === 'afterbegin' ? this.prepend(e) : this.before(e) }
  *_all() { for (const n of this.childNodes) if (n.nodeType === 1) { yield n; yield* n._all() } }
  matches(s) { return select(s).some(c => hits(this, c, c.length - 1)) } closest(s) { for (let n = this; n?.nodeType === 1; n = n.parentNode) if (n.matches(s)) return n; return null }
  querySelectorAll(s) { const l = select(s); return [...this._all()].filter(e => l.some(c => hits(e, c, c.length - 1))) } querySelector(s) { const l = select(s); for (const e of this._all()) if (l.some(c => hits(e, c, c.length - 1))) return e; return null }
  get shown() { for (let n = this; n?.nodeType === 1; n = n.parentNode) if (n.hidden || n.style.display === 'none') return false; return this.isConnected }
  getBoundingClientRect() { const r = this.shown ? place(this) : [0, 0, 0, 0]; return {left: r[0], top: r[1], width: r[2], height: r[3], right: r[0] + r[2], bottom: r[1] + r[3], x: r[0], y: r[1]} } getClientRects() { const r = this.getBoundingClientRect(); return r.width ? [r] : [] }
  get clientWidth() { return this.getBoundingClientRect().width } get clientHeight() { return this.getBoundingClientRect().height } get offsetWidth() { return this.clientWidth } get offsetHeight() { return this.clientHeight } get scrollWidth() { return this.clientWidth } get scrollHeight() { return this.clientHeight }
  setPointerCapture(id) { capture.set(id, this) } releasePointerCapture(id) { capture.delete(id) } hasPointerCapture(id) { return capture.get(id) === this }
  animate() { return {finished: new Promise(() => {}), cancel() {}, pause() {}, play() {}, finish() {}, addEventListener() {}, effect: null} } getAnimations() { return [] } focus() { document.activeElement = this } blur() {} click() { if (!this.disabled) this.dispatchEvent(new Ev('click')) } scrollIntoView() {} scrollTo() {} cloneNode(deep) { const e = create(this.tagName.toLowerCase()); Object.assign(e.attrs, this.attrs); if (deep) for (const n of this.childNodes) e.append(n.cloneNode(true)); return e }
  show() { this.open = true } showModal() { this.open = true } close() { if (this.open) { this.open = false; this.dispatchEvent(new Ev('close', {bubbles: false})) } } getRootNode() { return document } getContext() { return null }
}
export const capture = new Map()
// ---- 場所 ---- 横向きの 844×390。CSS は読まず、主な物だけ本物の画面とだいたい同じ所に置く
const bar = Math.max(54, Math.min(92, 0.18 * HT)), cw = Math.min(0.095 * W, 0.154 * HT)
const SEATS = [null, [7, 46], [7, 34.5], [30, 14], [43, 9], [57, 9], [70, 14], [93, 34.5], [93, 46]]
function place(e) {
  const id = e.id, full = [0, 0, W, HT]; if (e === document.documentElement || e === document.body || e.tagName === 'MAIN' || e.tagName === 'CANVAS' || ['game', 'table', 'club', 'home'].includes(id)) return full
  const key = e.closest('#actions') ? ['fold', 'call', 'raise', 'allin'].indexOf(id) : -1; if (key >= 0) return [W - 330 + key * 78, HT - 48, 72, 34]
  if (id === 'actions' || id === 'edit') return [W - 330, HT - 48, 310, 34]; if (id === 'send2') return [W - 220, HT - 48, 200, 34]; if (id === 'back2') return [W - 330, HT - 48, 90, 34]; if (id === 'next') return [W - 180, HT - 48, 150, 34]; if (id === 'untoss') return [W - 250, HT - 58, 230, 44]; if (id === 'bar') return [0, HT - bar, W, bar]; if (id === 'sheet') return [W - 245, HT - bar - 80, 230, 75]
  const hand = [W / 2 - 0.022 * W - cw - 2 + (parseFloat(document.querySelector('main').style.getPropertyValue('--handshift')) || 0), HT - bar - cw * 1.42 - 0.006 * HT - (e.closest('#hand')?.classList.contains('flung') ? 0.07 * HT : 0)]
  if (id === 'hand') return [...hand, cw * 2 + 4, cw * 1.4]; if (e.closest('#hand')) return [hand[0] + [...e.parentNode.children].indexOf(e) * (cw + 4), hand[1], cw, cw * 1.4]
  if (id === 'board') return [W / 2 - 110, 150, 220, 60]; if (e.parentNode?.id === 'board') return [W / 2 - 110 + [...e.parentNode.children].indexOf(e) * 45, 150, 42, 59]
  const seat = e.closest('.seat'); if (seat) { const k = [...seat.parentNode.children].indexOf(seat) + 1, [x, y] = SEATS[k] || [50, 50], w = 78, r = [x / 100 * W - w / 2, y / 100 * HT - 11, w, 22]; if (e === seat) return r; if (e.closest('.mini')) return e.classList.contains('mini') ? [r[0] + 25, r[1] - 20, 28, 20] : [r[0] + 25 + [...e.parentNode.children].indexOf(e) * 14, r[1] - 20, 13, 20]; return [r[0], r[1], 20, 10] }
  if (id === 'banner') return [14, 45, 130, 22]; if (id === 'pot') return [W * 0.6, 262, 70, 20]; if (id === 'street') return [W * 0.6, 285, 90, 18]; if (id === 'top') return [14, 6, W - 28, 34]; if (id === 'hero') return [20, HT - 60, 120, 40]; if (id === 'info') return [W - 200, HT - bar - 20, 180, 14]
  if (id === 'lift') return [0, 0, 12 + (e.textContent.length || 1) * 10, 28]
  return e.parentNode?.id === 'seats' || !e.childNodes.length ? [0, 0, 10, 10] : [0, 0, 60, 20]
}
// ---- HTML と選び方 ----
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'"}, dec = s => s.replace(/&(#?\w+);/g, (m, k) => ENT[k] ?? m)
function parse(h, root) {
  let at = root; const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(script|style|svg)\b([^>]*)>[\s\S]*?<\/\1>|<\/([a-z][\w-]*)\s*>|<([a-z][\w-]*)((?:\s+[^\s=>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)|</gi; let m
  const attr = (e, s) => { for (const a of (s || '').matchAll(/([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g)) e.setAttribute(a[1].toLowerCase(), dec(a[2] ?? a[3] ?? a[4] ?? '')) }
  while ((m = re.exec(h))) {
    if (m[1]) { const e = create(m[1].toLowerCase()); attr(e, m[2]); at.append(e) }
    else if (m[3]) { const t = m[3].toUpperCase(); let n = at; while (n !== root && n.tagName !== t) n = n.parentNode; if (n !== root) at = n.parentNode }
    else if (m[4]) { const e = create(m[4].toLowerCase()); attr(e, m[5]); at.append(e); if (!VOID.has(m[4].toLowerCase()) && !m[6]) at = e }
    else if (m[7]) at.append(new TextN(dec(m[7])))
  }
}
const cache = new Map()
function select(s) {
  if (cache.has(s)) return cache.get(s); const out = []
  const split = (t, ch) => { const r = []; let d = 0, b = ''; for (const c of t) { if (c === '(' || c === '[') d++; if (c === ')' || c === ']') d--; if (c === ch && !d) { r.push(b); b = '' } else b += c } r.push(b); return r }
  for (const one of split(s, ',')) { const parts = []; let comb = ' '; for (const tok of split(one.trim().replace(/\s*>\s*/g, ' > ').replace(/\s*\+\s*/g, ' + '), ' ').filter(Boolean)) { if (tok === '>' || tok === '+') { comb = tok; continue } const tests = []; for (const m of tok.matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([*^$]?)=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]|:(not|is|where)\(((?:[^()]|\([^)]*\))*)\)|:([\w-]+)(?:\((\d+)\))?|(\*|[a-z][\w-]*)/gi)) {
    if (m[1]) tests.push(e => e.id === m[1]); else if (m[2]) tests.push(e => e.classList.contains(m[2])); else if (m[3]) { const v = m[5] ?? m[6] ?? m[7]; tests.push(e => v === undefined ? e.hasAttribute(m[3]) : m[4] === '*' ? (e.getAttribute(m[3]) || '').includes(v) : m[4] === '^' ? (e.getAttribute(m[3]) || '').startsWith(v) : e.getAttribute(m[3]) === v) }
    else if (m[8]) { const l = select(m[9]), no = m[8] === 'not'; tests.push(e => l.some(c => hits(e, c, c.length - 1)) !== no) } else if (m[10]) { const k = m[10], n = +m[11]; tests.push(e => { const c = e.parentNode?.children || []; return k === 'first-child' ? c[0] === e : k === 'last-child' ? c.at(-1) === e : k === 'nth-child' ? c[n - 1] === e : k === 'disabled' ? e.disabled : false }) } else if (m[12] && m[12] !== '*') { const t = m[12].toUpperCase(); tests.push(e => e.tagName === t) } }
    parts.push({tests, comb}); comb = ' ' } out.push(parts) }
  cache.set(s, out); return out
}
function hits(e, c, i) { if (!c[i].tests.every(f => f(e))) return false; if (!i) return true; if (c[i].comb === '>') return e.parentNode?.nodeType === 1 && hits(e.parentNode, c, i - 1); if (c[i].comb === '+') { const s = e.parentNode.children, p = s[s.indexOf(e) - 1]; return !!p && hits(p, c, i - 1) } for (let n = e.parentNode; n?.nodeType === 1; n = n.parentNode) if (hits(n, c, i - 1)) return true; return false }
// ---- 3D の代わり: 計算の呼び出しだけを受けて、何もしない。描いた回数と三角形は数える ----
export const gl = {calls: 0, tris: 0}
function fakeGL(canvas) {
  const C = {VERSION: 7938, SHADING_LANGUAGE_VERSION: 35724, MAX_TEXTURE_IMAGE_UNITS: 34930, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 35660, MAX_TEXTURE_SIZE: 3379, MAX_CUBE_MAP_TEXTURE_SIZE: 34076, MAX_VERTEX_ATTRIBS: 34921, MAX_VERTEX_UNIFORM_VECTORS: 36347, MAX_VARYING_VECTORS: 36348, MAX_FRAGMENT_UNIFORM_VECTORS: 36349, MAX_SAMPLES: 36183, SCISSOR_BOX: 3088, VIEWPORT: 2978, FRAMEBUFFER_COMPLETE: 36053, IMPLEMENTATION_COLOR_READ_FORMAT: 35739, IMPLEMENTATION_COLOR_READ_TYPE: 35738, TRIANGLES: 4, MAX_UNIFORM_BUFFER_BINDINGS: 35375}
  const val = {[C.VERSION]: 'WebGL 2.0', [C.SHADING_LANGUAGE_VERSION]: 'WebGL GLSL ES 3.00', [C.SCISSOR_BOX]: [0, 0, W, HT], [C.VIEWPORT]: [0, 0, W, HT], [C.MAX_TEXTURE_IMAGE_UNITS]: 16, [C.MAX_VERTEX_TEXTURE_IMAGE_UNITS]: 16, [C.MAX_TEXTURE_SIZE]: 4096, [C.MAX_CUBE_MAP_TEXTURE_SIZE]: 4096, [C.MAX_VERTEX_ATTRIBS]: 16, [C.MAX_SAMPLES]: 4, [C.MAX_VERTEX_UNIFORM_VECTORS]: 1024, [C.MAX_FRAGMENT_UNIFORM_VECTORS]: 1024, [C.MAX_VARYING_VECTORS]: 30, [C.MAX_UNIFORM_BUFFER_BINDINGS]: 24}, seen = new Map(); let next = 50000
  const count = (n, k = 1) => { gl.calls++; gl.tris += n / 3 * k }
  const F = {canvas, drawingBufferWidth: W, drawingBufferHeight: HT, getContextAttributes: () => ({alpha: true, antialias: false, depth: true, stencil: false}), getParameter: k => val[k] ?? 0, getExtension: n => n === 'EXT_texture_filter_anisotropic' ? {MAX_TEXTURE_MAX_ANISOTROPY_EXT: 34047, TEXTURE_MAX_ANISOTROPY_EXT: 34046} : /float|half/i.test(n) ? {} : null, getSupportedExtensions: () => [], getShaderPrecisionFormat: () => ({precision: 23, rangeMin: 127, rangeMax: 127}), getProgramParameter: (_, k) => seen.get('ACTIVE_UNIFORMS') === k || seen.get('ACTIVE_ATTRIBUTES') === k || seen.get('ACTIVE_UNIFORM_BLOCKS') === k ? 0 : true, getShaderParameter: () => true, getProgramInfoLog: () => '', getShaderInfoLog: () => '', getError: () => 0, isContextLost: () => false, checkFramebufferStatus: () => C.FRAMEBUFFER_COMPLETE, getUniformLocation: () => null, getAttribLocation: () => -1,
    drawElements: (_, n) => count(n), drawArrays: (_, a, n) => count(n), drawElementsInstanced: (_, n, t, o, k) => count(n, k), drawArraysInstanced: (_, a, n, k) => count(n, k)}
  return new Proxy(F, {get: (o, k) => { if (k in o) return o[k]; if (typeof k !== 'string') return undefined; if (C[k]) return C[k]; if (/^[A-Z][A-Z0-9_]+$/.test(k)) { if (!seen.has(k)) seen.set(k, next++); return seen.get(k) } if (/^create/.test(k)) return o[k] = () => ({}); return o[k] = () => undefined }})
}
// ---- 絵 ---- /opt/node-tools の canvas があれば本物の絵として読む。なければ大きさだけの空の絵
let NC = null; try { NC = createRequire('/opt/node-tools/')('@napi-rs/canvas') } catch {}
export const canvasLib = NC
class CanvasEl extends El {
  constructor() { super('canvas'); this._w = 300; this._h = 150 } get width() { return this._w } set width(v) { this._w = v; if (this._c) this._c.width = v } get height() { return this._h } set height(v) { this._h = v; if (this._c) this._c.height = v }
  get real() { return this._c ||= NC?.createCanvas(Math.max(1, this._w), Math.max(1, this._h)) }
  getContext(k) { if (/webgl/.test(k)) return this._gl ||= fakeGL(this); if (!NC) return new Proxy({}, {get: (o, p) => p in o ? o[p] : o[p] = () => ({addColorStop() {}, data: new Uint8ClampedArray(4), width: 1}), set: () => true}); if (!this._2) { const c = this.real.getContext('2d'), me = this; this._2 = new Proxy(c, {get: (o, p) => { if (p === 'canvas') return me; const v = o[p]; return typeof v === 'function' ? (...a) => v.apply(o, p === 'drawImage' ? a.map(raw) : p === 'createPattern' ? a.map(raw) : a) : v }, set: (o, p, v) => { o[p] = v; return true }}) } return this._2 }
  toDataURL() { return 'data:,' } toBlob(f) { f(new Blob([])) }
}
export const raw = i => i instanceof CanvasEl ? i.real : i?._img || i
let dir = '.'; const loads = {n: 0}; export const loading = () => loads.n
async function bytes(u) { if (u.startsWith('blob:')) return Buffer.from(await blobs.get(u).arrayBuffer()); if (u.startsWith('data:')) return Buffer.from(u.split(',')[1] || '', 'base64'); const p = path.join(dir, decodeURIComponent(new URL(u, 'http://noir.test/').pathname)); return fs.promises.readFile(p) }
const blobs = new Map(); async function decode(b) { if (!NC) return {width: 64, height: 64}; const i = await NC.loadImage(b); return i }
class ImageEl extends El { constructor() { super('img'); this.complete = false } get src() { return this.attrs.src || '' } set src(u) { this.attrs.src = u; loads.n++; this.p = bytes(u).then(decode).then(i => { this._img = i; this.width = this.naturalWidth = i.width; this.height = this.naturalHeight = i.height; this.complete = true; loads.n--; this.dispatchEvent(new Ev('load', {bubbles: false})) }, () => { loads.n--; this.dispatchEvent(new Ev('error', {bubbles: false})) }) } decode() { return this.p || Promise.resolve() } }
const create = t => t === 'canvas' ? new CanvasEl() : t === 'img' ? new ImageEl() : new El(t)
export function install({root, html, store = {}, hash = ''}) {
  dir = root; const g = globalThis, doc = new Target(); g.window = g; for (const k of ['addEventListener', 'removeEventListener', '_fire', 'dispatchEvent']) g[k] = Target.prototype[k].bind(g); g.self = g
  const de = new El('html'), body = new El('body'), head = new El('head'); g.document = doc; Object.assign(doc, {nodeType: 9, documentElement: de, body, head, activeElement: body, hidden: false, visibilityState: 'visible', readyState: 'complete', fullscreenElement: null, childNodes: [de], title: '', fonts: {ready: Promise.resolve(), load: async () => [], add() {}, addEventListener() {}}, createElement: create, createElementNS: (_, t) => create(t), createTextNode: t => new TextN(t), createDocumentFragment: () => { const f = new El('f'); f.nodeType = 11; return f }, createRange: () => ({selectNodeContents() {}}), getElementById: i => { for (const e of de._all()) if (e.attrs.id === i) return e; return null }, querySelector: s => de.querySelector(s), querySelectorAll: s => de.querySelectorAll(s), getAnimations: () => [], parentNode: null, hasFocus: () => true, execCommand() {}}); de.parentNode = doc; de.append(head, body); parse(html, body)
  const box = () => { const m = {...store}; return new Proxy(m, {get: (o, k) => k === 'getItem' ? q => o[q] ?? null : k === 'setItem' ? (q, v) => { o[q] = String(v) } : k === 'removeItem' ? q => { delete o[q] } : o[k], set: (o, k, v) => { o[k] = String(v); return true }, deleteProperty: (o, k) => { delete o[k]; return true }}) }
  const def = (k, v) => Object.defineProperty(g, k, {value: v, writable: true, configurable: true}); def('localStorage', box()); store = {}; def('sessionStorage', box())
  def('navigator', {userAgent: 'nobrowser', language: 'ja', languages: ['ja'], onLine: true, maxTouchPoints: 5, hardwareConcurrency: 6, platform: 'x', vibrate() {}, clipboard: {writeText: async () => {}}}); def('location', {href: 'http://noir.test/' + hash, origin: 'http://noir.test', protocol: 'http:', host: 'noir.test', hostname: 'noir.test', pathname: '/', search: '', hash, reload() {}, replace() {}, assign() {}}); def('history', {replaceState() {}, pushState() {}}); def('screen', {width: W, height: HT, orientation: {type: 'landscape-primary', lock: async () => {}, addEventListener() {}}}); g.innerWidth = W; g.innerHeight = HT; g.devicePixelRatio = 2; g.matchMedia = q => ({matches: /orientation:\s*landscape|hover:\s*none|pointer:\s*coarse/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}}); g.getComputedStyle = e => new Proxy({getPropertyValue: () => ''}, {get: (o, k) => o[k] ?? e.style[k] ?? ''}); g.getSelection = () => ({removeAllRanges() {}, addRange() {}}); g.scrollTo = () => {}; g.Image = ImageEl; g.HTMLElement = g.Element = El; g.HTMLCanvasElement = CanvasEl; g.HTMLImageElement = ImageEl; g.Event = Ev; g.PointerEvent = Ev; g.CustomEvent = g.ProgressEvent = Ev; g.CSS = {supports: () => true, escape: s => s}; g.alert = g.confirm = () => {}
  g.MutationObserver = class { constructor(f) { this.f = f; this.l = [] } observe(el, o) { if (o.attributeFilter) o = {...o, attributes: true}; const w = {el, o, f: this.f}; watchers.push(w); this.l.push(w) } disconnect() { for (const w of this.l) watchers.splice(watchers.indexOf(w), 1); this.l = [] } takeRecords() { return [] } }; g.ResizeObserver = class { constructor(f) { this.f = f } observe(el) { queueMicrotask(() => run(() => this.f([{target: el, contentRect: el.getBoundingClientRect()}]))) } unobserve() {} disconnect() {} }; g.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} }
  g.FontFace = class { load() { return Promise.resolve(this) } }; g.createImageBitmap = async b => { loads.n++; try { const i = b instanceof Blob ? await decode(Buffer.from(await b.arrayBuffer())) : raw(b); return {_img: i, width: i.width, height: i.height, close() {}} } finally { loads.n-- } }; g.ImageBitmap = class {}
  URL.createObjectURL = b => { const u = 'blob:' + clock.id++; blobs.set(u, b); return u }; URL.revokeObjectURL = () => {}
  const RF = g.Request; g.Request = class { constructor(u, o) { this.url = String(u); Object.assign(this, o) } }; g.fetch = async u => { u = u?.url || String(u); loads.n++; try { const b = await bytes(u); return new Response(b, {status: 200}) } catch { return new Response('', {status: 404}) } finally { loads.n-- } }; void RF
  return doc
}
// ---- 指 ---- 画面の点を押す・動かす・離す。上にある物(ボタン、手札)を先に探す
export const touch = {at(x, y) { const ids = ['untoss', 'send2', 'back2', 'fold', 'call', 'raise', 'allin', 'next', 'sheet', 'hand'], modal = document.getElementById('modal'); if (modal?.open) return modal; for (const i of ids) { const e = document.getElementById(i); if (!e?.shown) continue; const r = e.getBoundingClientRect(); if (r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return e } return document.querySelector('main').querySelector('#table') },
  fire(type, x, y, id = 1) { const el = type === 'pointerdown' ? this.at(x, y) : capture.get(id) || this.at(x, y); this.x = x; this.y = y; const e = new Ev(type, {clientX: x, clientY: y, pointerId: id, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1}); if (type === 'pointerdown') this.on = el; el.dispatchEvent(e); if (type === 'pointerup' || type === 'pointercancel') { capture.delete(id); if (type === 'pointerup' && this.on === el && el.tagName === 'BUTTON') el.click() } return el }}
