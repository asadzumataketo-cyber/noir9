// 代わりの画面(dom.mjs)で、本物の client.js を動かす。サーバーの代わりに、決めた卓の状態を渡す
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {breathe, clock, errors, frame, install, installClock, loading, touch} from './dom.mjs'
const here = path.dirname(fileURLToPath(import.meta.url)), work = path.join(here, '..'), es = createRequire(path.join(work, 'x.js'))('esbuild')
const NAMES = ['リゲル', 'ゼノ', 'ベガ', 'ノヴァ', 'シリウス', 'ポラリス', 'アレス', 'ソル', 'アトラス']
export const state = (o = {}, me = {}, seat = 0) => ({id: 'TB', priv: true, ms: 20000, turn: seat, button: (seat + 7) % 9, logs: [], pots: [], me: seat, t: null, no: 5, phase: 'play', board: ['K♠', 'Q♠', '4♦'], pot: 210, seq: 10, limits: {call: 60, min: 120, max: 3000, can: true}, ...o, seats: NAMES.map((n, i) => ({seat: i, name: n, cash: 3000, online: true, active: true, bet: i === (seat + 8) % 9 ? 60 : 0, fold: false, label: i === (seat + 8) % 9 ? 'BET' : '', won: 0, rank: null, cards: i === seat ? ['J♠', 'T♥'] : null, out: 0, ...(i === seat ? me : {})}))})
export async function open(st, {store = {}, out = path.join(work, '../outputs/NOIR9'), src = work} = {}) {
  const file = path.join(process.env.TMPDIR || '/tmp', 'noir-nobrowser-' + process.pid + '.mjs')
  // 鳴らした音は、__snd の一覧があれば書きとめる(動画に音を付ける用)。卓の中(場面とカメラ)を、絵を描く道具から見えるようにする。ゲームのコードは変えない
  // avatar/poses.mjs の p と p0 の書き間違い(別の担当が直している)があると、どの場面も止まる。ここで組み立てる写しの中だけで直して読む
  await es.build({entryPoints: [path.join(src, 'client.js')], bundle: true, outfile: file, format: 'esm', target: 'es2022', logLevel: 'error', nodePaths: [path.join(work, 'node_modules')], plugins: [{name: 'poses', setup(b) { b.onLoad({filter: /work[\\/]audio\.mjs$/}, a => ({contents: fs.readFileSync(a.path, 'utf8').replace(/export function (sfx|sfxAt|clayHit)\([^)]*\) \{/g, '$&globalThis.__snd?.push(["$1", performance.now(), [...arguments]]);'), loader: 'js'})); b.onLoad({filter: /avatar[\\/]poses\.mjs$/}, a => ({contents: fs.readFileSync(a.path, 'utf8').replace(/(p0\.lerpVectors\([^;]*;[^}]*?)high\(p\.x, p\.z/, '$1high(p0.x, p0.z'), loader: 'js'})); b.onLoad({filter: /work[\\/]table\.js$/}, a => ({contents: fs.readFileSync(a.path, 'utf8').replace('window.__noirScene=scene', 'window.__noirScene=scene;window.__noirCam=cam'), loader: 'js'})) }}]})
  let seed = 7; Math.random = () => (seed = seed * 48271 % 2147483647) / 2147483647
  const html = fs.readFileSync(path.join(src, 'lobby.html'), 'utf8').replace(/<script>[\s\S]*$/, ''); installClock(); install({root: out, html, store: {noirQuality: 'mid', noirFlickTip: '9', ...store}})
  const sent = [], o = {sent, st, sockets: [], errors, clock}; let down = false
  globalThis.WebSocket = class { constructor() { this.readyState = 0; o.sockets.push(this); o.ws = this; if (down) { setTimeout(() => { this.readyState = 3; this.onclose?.({}) }, 50); return } setTimeout(() => { this.readyState = 1; this.onopen?.({}) }, 10) } send(m) { const d = JSON.parse(m); sent.push(d); if (d.cmd === 'quick' || d.cmd === 'resume') setTimeout(() => { this.onmessage?.({data: JSON.stringify({token: 'x'})}); this.onmessage?.({data: JSON.stringify(o.st)}) }, 10) } close() { this.readyState = 3 } }; WebSocket.OPEN = 1
  await import(pathToFileURL(file)); fs.unlinkSync(file)
  const wait = o.wait = async ms => { for (const end = clock.t + ms - 0.01; clock.t < end;) { await frame(); await o.onframe?.() } }, $ = o.$ = id => document.getElementById(id)
  await wait(100); $('quick').click(); await wait(300)
  for (let i = 0; i < 400 && (loading() || i < 8 || !window.__noirRigs?.loaded); i++) { await frame(); await breathe(5) } await wait(6000); while (loading()) { await breathe(5); await frame() } await wait(600)
  Object.assign(o, {moves: () => sent.filter(d => !['quick', 'resume'].includes(d.cmd)), send: async (s, ms = 60) => { o.st = s; o.ws.onmessage({data: JSON.stringify(s)}); await wait(ms) }, cut: async (stay) => { down = !!stay; o.ws.readyState = 3; o.ws.onclose?.({}); await wait(50) }, back: () => { down = false },
    chips: () => window.__noirMine(), lift: () => { const e = $('lift'); return e && !e.hidden ? e.textContent : '' }, undo: () => { const e = $('untoss'); return e && !e.hidden ? e.textContent : '' }, say: () => $('say')?.isConnected ? $('say').textContent : '',
    // 指: pts [[dx, dy, ms]…] を、60分の1秒ごとの点に分けて動かす
    down: async (x, y, ms = 30) => { touch.fire('pointerdown', x, y); await wait(ms) }, go: async (dx, dy, ms) => { const x = touch.x, y = touch.y, n = Math.max(1, Math.round(ms / (1000 / 60))); for (let i = 1; i <= n; i++) { touch.fire('pointermove', x + dx * i / n, y + dy * i / n); await frame(); await o.onframe?.() } }, up: async (ms = 30) => { touch.fire('pointerup', touch.x, touch.y); await wait(ms) }, cancel: async () => { touch.fire('pointercancel', touch.x, touch.y); await wait(30) },
    tap: async (x, y) => { touch.fire('pointerdown', x, y); await wait(70); touch.fire('pointerup', x, y); await wait(80) }, flick: async (x, y, dx = 10, dy = -95, ms = 110) => { await o.down(x, y); await o.go(dx, dy, ms); await o.up(0) }})
  return o
}
