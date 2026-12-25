// 激アツの音(3つ目の組)を卓で鳴らす試験。  node work/soundflow.mjs 画面のフォルダー chromiumの場所      playwright-core が要る
//   1. 鳴る時刻と大きさが、演出の合図(hot.mjs の kit3 = お試しページと同じ)と合う
//   2. 音の設定を切ると本当に無音、小さくすると小さい、戻すと鳴る。飛ばすと止まる
//   3. 音のファイルが読めない・いつまでも届かない時も、演出と結果は同じ時刻に進む
import {createRequire} from 'node:module'
import fs from 'node:fs'
import {EFFECTS} from './geki/director.mjs'
import './geki/hot.mjs'
const [, , dir = 'outputs', exe = '/usr/bin/chromium', only = ''] = process.argv, {chromium} = createRequire(process.cwd() + '/')('playwright-core')
const NAMES = ['リゲル', 'ゼノ', 'ベガ'], HANDS = [['A♣', 'Q♥'], ['J♠', '3♦'], ['7♣', '5♠']], BOARD = ['A♦', '6♥', '2♦', '8♥', 'Q♠'], KIT = ['bed0', 'bed1', 'charge', 'don3', 'zing', 'up0', 'up1', 'up2', 'up3', 'up4', 'puchun3', 'fall', 'roll', 'kyuins', 'fan0c', 'fan1c', 'fan2c', 'fan3c', 'fan4c']
const base = {id: 'SND', priv: true, ms: 20000, turn: -1, button: 1, logs: [], pots: [], me: 0, limits: null, t: null, no: 3}, seat = i => ({seat: i, name: NAMES[i], cash: 0, online: true, active: true, bet: 0, fold: false, label: 'ALL IN', won: 0, rank: null, cards: i ? null : HANDS[0], out: 0})
const play = {...base, phase: 'play', board: BOARD.slice(0, 3), pot: 6000, seq: 12, seats: [0, 1, 2].map(i => ({...seat(i), ...(i === 2 ? {label: 'RAISE', cash: 500} : {})}))}
const end = {...play, phase: 'end', ms: 11500, seq: 13, board: BOARD, pots: [{size: 6000, winners: [NAMES[0]], seats: [0], refund: false}], seats: [0, 1, 2].map(i => ({...seat(i), cards: HANDS[i], won: i ? 0 : 6000, rank: i ? 'ワンペア' : 'ツーペア'}))}
const mime = {html: 'text/html', webp: 'image/webp', mp3: 'audio/mpeg', woff2: 'font/woff2', glb: 'model/gltf-binary', jpg: 'image/jpeg', webmanifest: 'application/json', json: 'application/json', png: 'image/png', js: 'text/javascript'}
let bad = 0; const ok = (v, m) => { if (!v) { bad++; console.log('不合格', m) } }, b = await chromium.launch({executablePath: exe, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required']})
async function open({files = 'ok', fake = true, set = {}} = {}) {
  const pg = await b.newPage({viewport: {width: 844, height: 390}}), errs = [], get = []; pg.setDefaultTimeout(120000); pg.on('pageerror', e => errs.push(e.message)); let sock
  await pg.routeWebSocket(/\/play$/, ws => { sock = ws; let first = true; ws.onMessage(() => { if (first) { first = false; ws.send(JSON.stringify({token: 'x'})); ws.send(JSON.stringify(play)) } }) })
  await pg.route('http://noir.test/**', r => { let u = decodeURIComponent(new URL(r.request().url()).pathname); if (u === '/') u = '/Lobby.html'; if (/geki-/.test(u) && u.endsWith('.mp3')) { get.push(u); if (files === 'none') return r.abort(); if (files === 'hang') return; if (files === 'once' && get.filter(x => x === u).length === 1) return r.fulfill({status: 503, body: ''}) }
    const f = dir + u; if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({status: 404, body: ''}); r.fulfill({status: 200, contentType: mime[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f)}) })
  if (fake) await pg.clock.install()
  await pg.addInitScript(({set, fake}) => {
    Object.assign(localStorage, {noirQuality: 'mid', noirBgm: '0', noirFx: '{}', noirHands: '0', ...set}); /* 絵は塗らない(動きと順番だけを見る。画面カードの無い機械でも終わるように) */ for (const n of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[n] = () => {}; window.__play = []; window.__name = new WeakMap()
    // どの音が、いつ、どの大きさで鳴ったか
    const S = AudioBufferSourceNode.prototype, start = S.start, link = AudioNode.prototype.connect, next = new WeakMap(); AudioNode.prototype.connect = function (to, ...a) { next.set(this, to); if (to === this.context.destination && !this.context.length) { const c = this.context; (window.__an ||= []).push(link.call(this, Object.assign(c.createAnalyser(), {fftSize: 32768}))) } return link.call(this, to, ...a) }
    if (fake) { const base = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime'); Object.defineProperty(BaseAudioContext.prototype, 'currentTime', {get() { return this.length ? base.get.call(this) : performance.now() / 1000 }}) }
    S.start = function (t = 0, o) { if (!this.buffer) return; const g = next.get(this); __play.push({t: fake ? t * 1000 : performance.now(), sec: +this.buffer.duration.toFixed(4), n: this.buffer.length, v: g?.gain ? +g.gain.value.toFixed(4) : 1}); if (fake) { setTimeout(() => this.onended?.(), this.buffer.duration * 1000); return start.call(this, 0, o) } return start.call(this, t, o) }
  }, {set, fake})
  await pg.goto('http://noir.test/'); await pg.mouse.click(5, 5); await pg.click('#quick'); await pg.waitForSelector('#game:not([hidden])'); await pg.waitForFunction(() => document.querySelector('main').classList.contains('club'), null, {timeout: 120000}); await pg.mouse.click(3, 200)
  for (let i = 0; i < 80 && !(await pg.evaluate(() => window.__geki?.ok && (window.__geki.heard || 0) >= (window.__want ?? 19))); i++) { if (files !== 'ok' && i > 25) break; if (fake) await pg.clock.fastForward(100); await new Promise(r => setTimeout(r, 100)) }
  return {pg, errs, get, send: s => sock.send(JSON.stringify(s)), heard: await pg.evaluate(() => window.__geki?.heard || 0)}
}
const peak = pg => pg.evaluate(() => Math.max(0, ...(window.__an || []).map(a => { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return d.reduce((m, x) => Math.max(m, Math.abs(x)), 0) })))
const when = async (o, name) => { // 決着まで細かく進めて、結果が出た時刻を返す
  const {pg, send, errs} = o; await pg.evaluate(() => { __play.length = 0; window.__runs = []; const g = window.__geki, p = g.dir.play.bind(g.dir); g.dir.play = (n, a) => { __runs.push({n, a: JSON.parse(JSON.stringify(a)), t: performance.now()}); return p(n, a) } }); const t0 = await pg.evaluate(() => performance.now()); await pg.clock.pauseAt(await pg.evaluate(() => Date.now() + 300)); send(end); await new Promise(r => setTimeout(r, 250)); let res = null, t = 0
  while (t < 14000) { await pg.clock.fastForward(20); t += 20; if (t % 100 === 0) await new Promise(r => setTimeout(r, 1)); if (res === null && await pg.evaluate(() => !!document.getElementById('street')?.textContent.match(/獲得/))) res = t }
  ok(!errs.length, name + ' ' + errs.slice(0, 2).join()); return {res, log: await pg.evaluate(() => __play), runs: await pg.evaluate(() => __runs)}
}
if (!only || only === '1') {
  const o = await open(); ok(o.heard === 19, `読めた音 ${o.heard}/19`); const lens = await o.pg.evaluate(K => Object.fromEntries(K.map(k => [k, window.__geki.synth.bank[k]?.[0].length])), KIT), of = n => KIT.filter(k => lens[k] === n), r = await when(o, '時刻'); let worst = 0, seen = 0
  for (const run of r.runs) { const nx = r.runs[r.runs.indexOf(run) + 1]; for (const c of EFFECTS[run.n].cues(run.a)) { if (!KIT.includes(c.name) || nx && run.t + c.t * 1000 > nx.t - 30) continue; const hit = r.log.filter(x => of(x.n).includes(c.name)).map(x => x.t - run.t - c.t * 1000).sort((a, b) => Math.abs(a) - Math.abs(b))[0]; ok(hit !== undefined && Math.abs(hit) < 60, `${run.n} ${c.name} ${c.t} のずれ ${hit}`); if (hit !== undefined) { worst = Math.max(worst, Math.abs(hit)); seen++ } } }
  console.log('演出', r.runs.map(x => x.n).join(' → '), '/ 合図の音', seen, '個 / いちばん大きいずれ', worst.toFixed(0), 'ms / 結果', r.res, 'ms'); globalThis.res = r.res; await o.pg.close()
  for (const files of ['none', 'hang', 'once']) { const o = await open({files}), q = await when(o, files); ok(Math.abs(q.res - r.res) <= 40, `${files}: 結果の時刻 ${q.res}`); if (files === 'once') ok(o.heard === 19, `読み直し ${o.heard}`); console.log({none: '音が読めない', hang: '音がいつまでも届かない', once: '1回目だけ失敗'}[files], '/ 読めた', o.heard, '/ 結果', q.res, 'ms'); await o.pg.close() }
}
if (!only || only === '2') {
  const o = await open({fake: false}), {pg, send} = o, max = async ms => { let m = 0; for (let t = 0; t < ms; t += 200) { m = Math.max(m, await peak(pg)); await new Promise(r => setTimeout(r, 200)) } return m }, g = f => pg.evaluate(f), one = async () => { await g(() => { const s = __geki.synth; s.last = {}; __geki.sound('don3', 1); setTimeout(() => __geki.sound('up3', 1), 150) }); return max(1400) }
  // 設定の画面のボタンを、そのまま押す
  const press = async (id, n = 1) => { for (let i = 0; i < n; i++) await pg.evaluate(id => { document.getElementById(id) || document.getElementById('settings')?.click(); (id === 'mute' ? document.getElementById('mute') : document.querySelector(`#snd [data-s=${id}]`)).click() }, id); await new Promise(r => setTimeout(r, 1500)) }
  const full = await one(); await press('sfxVol'); const low = await one(); await press('sfxVol', 2); await press('mute'); const off = await one(); await press('mute'); const back = await one(); await pg.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()))
  ok(full > 0.2 && full <= 1.001, `大きさ ${full}`); ok(low < full * 0.6 && low > full * 0.2, `小さく ${low}`); ok(off < 0.002, `切ったのに鳴る ${off}`); ok(back > full * 0.6, `戻しても鳴らない ${back}`)
  send(end); const loud = await max(5000); ok(loud > 0.2 && loud <= 1.001, `決着の大きさ ${loud}`); await pg.mouse.click(420, 60); await new Promise(r => setTimeout(r, 400)); ok(!(await g(() => __geki.busy)), '飛ばせない')
  console.log('音の頭 ふつう', full.toFixed(2), '/ 小さく', low.toFixed(2), '/ 切る', off.toFixed(3), '/ 戻す', back.toFixed(2), '/ 決着', loud.toFixed(2)); ok(!o.errs.length, o.errs.join())
}
console.log(bad ? `不合格 ${bad}` : '合格'); await b.close(); process.exit(bad ? 1 : 0)
