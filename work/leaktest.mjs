// 「結果が先に出ない」ことの試験(画面を動かして確かめる)。場の札が全部開く前に、勝者・役名・受取・100%・持ちチップ・次のハンドまでの秒数が出たら不合格。
//   node work/leaktest.mjs 画面のフォルダー chromiumの場所 [組の番号]     playwright-core が要る。組は並べて動かせる
import {createRequire} from 'node:module'
import fs from 'node:fs'
const [, , dir = 'outputs', exe = '/usr/bin/chromium', part = ''] = process.argv, {chromium} = createRequire(process.cwd() + '/')('playwright-core')
const NAMES = ['リゲル', 'ゼノ', 'ベガ', 'ノヴァ', 'シリウス', 'ポラリス', 'アレス', 'ソル', 'アトラス'], HANDS = [['A♣', 'Q♥'], ['J♠', '3♦'], ['7♣', '5♠'], ['9♠', '4♣'], ['T♦', '5♥'], ['K♣', '3♠'], ['8♠', '7♦'], ['9♥', '4♥'], ['K♦', '2♣']]
const BOARD = ['A♦', '6♥', '2♦', '8♥', 'Q♠'], seat = (i, o) => ({seat: i, name: NAMES[i], cash: 0, online: true, active: true, bet: 0, fold: false, label: 'ALL IN', won: 0, rank: null, cards: null, out: 0, ...o})
const base = {id: 'LEAK', priv: true, ms: 20000, turn: -1, button: 1, logs: [], pots: [], me: 0, limits: null, t: null, no: 3}
// n 人のオールイン。k: 決まった時の場の枚数。win: 勝つ人。late: 最後の人の分の「ALL IN」がまだ届いていない
const scene = (n, k, win = 0, late = false) => { const pot = n * 2000, play = {...base, phase: 'play', board: BOARD.slice(0, k), pot, seq: 12, seats: Array.from({length: n}, (_, i) => seat(i, {cards: i ? null : HANDS[0], ...(late ? {label: 'RAISE', cash: 500} : {})}))}
  const end = {...play, phase: 'end', ms: 11500, seq: 13, board: win ? ['A♦', '6♥', '2♦', '8♥', 'J♦'] : BOARD, pots: [{size: pot, winners: [NAMES[win]], seats: [win], refund: false}], seats: play.seats.map((p, i) => ({...p, label: 'ALL IN', cards: HANDS[i], rank: i === win ? 'ツーペア' : 'ワンペア', cash: i === win ? pot : 0, won: i === win ? pot : 0}))}
  return {play, end, next: {...play, no: 4, seq: 20, board: [], pot: 30, seats: play.seats.map((p, i) => ({...p, label: '', cash: 2000, cards: i ? null : ['2♥', '3♦']}))}} }
const CASES = [
  ['激アツ・9人', {}, scene(9, 3)], ['激アツ・6人・負け', {}, scene(6, 0, 1)], ['激アツ・描画が遅い', {slow: 1, next: 11500}, scene(9, 3)], ['激アツ・すぐ飛ばす', {skip: 400}, scene(9, 3)], ['激アツ・じらし中に飛ばす', {skip: 5200}, scene(9, 3)],
  ['激アツ・次のハンドが早い', {next: 3000}, scene(9, 3)], ['激アツ・最後のコールで決まる', {}, scene(3, 3, 0, true)], ['ひかえめ', {opts: {soft: true}}, scene(9, 3)], ['ひかえめ・飛ばす', {opts: {soft: true}, skip: 2600}, scene(6, 0)],
  ['画質「低」', {quality: 'low'}, scene(9, 3)], ['画質「低」・描画が遅い', {quality: 'low', slow: 1, next: 11500}, scene(6, 0)], ['画質「低」・次のハンドが早い', {quality: 'low', next: 3000}, scene(9, 3)], ['シンプル', {opts: {simple: true}}, scene(9, 3)], ['シンプル・次のハンドが早い', {opts: {simple: true}, next: 900}, scene(9, 3)], ['演出なしの設定', {opts: {allin: false}}, scene(9, 0)]]
const pick = CASES.filter((_, i) => part === '' || i % +part.split('/')[1] === +part.split('/')[0]), mime = {html: 'text/html', webp: 'image/webp', mp3: 'audio/mpeg', woff2: 'font/woff2', glb: 'model/gltf-binary', jpg: 'image/jpeg', webmanifest: 'application/json', json: 'application/json', png: 'image/png', js: 'text/javascript'}
const b = await chromium.launch({executablePath: exe, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']}); let bad = 0
for (const [name, o, S] of pick) {
  const pg = await b.newPage({viewport: {width: 844, height: 390}, isMobile: true, hasTouch: true}), errs = []; pg.on('pageerror', e => errs.push(e.message)); let sock
  await pg.routeWebSocket(/\/play$/, ws => { sock = ws; ws.onMessage(() => { ws.send(JSON.stringify({token: 'x'})); ws.send(JSON.stringify(S.play)) }) })
  await pg.route('http://noir.test/**', r => { let u = decodeURIComponent(new URL(r.request().url()).pathname); if (u === '/') u = '/Lobby.html'; const f = dir + u; if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({status: 404, body: ''}); r.fulfill({status: 200, contentType: mime[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f)}) })
  await pg.clock.install(); await pg.addInitScript(o => { localStorage.noirQuality = o.quality || 'mid'; const {simple, ...fx} = o.opts || {}; localStorage.noirFx = JSON.stringify(fx); localStorage.noirLite = simple ? '1' : '0'; window.__nr = 1 }, o)
  await pg.goto('http://noir.test/'); await pg.click('#quick'); await pg.waitForSelector('#game:not([hidden])'); if (!o.opts?.simple) await pg.waitForFunction(() => document.querySelector('main').classList.contains('club'), null, {timeout: 40000}).catch(() => {}); await pg.waitForTimeout(3500); for (let k = 0; ; k++) { try { await pg.clock.pauseAt(await pg.evaluate(() => Date.now() + 3000)); break } catch (e) { if (k > 4 || !/past/.test(e.message)) throw e } }
  await pg.evaluate(win => { window.__log = []; window.__look = async () => { await 0; await new Promise(r => { const m = new MessageChannel(); m.port1.onmessage = r; m.port2.postMessage(0) }); const q = id => document.getElementById(id)?.textContent || '', open = document.querySelector('main').boardOpenIn?.() ?? 0, n = document.querySelectorAll('#board .card').length, wait = open > 0 || n < 5
    const out = {status: /受取|ツーペア/.test(q('now') + q('status')), street: /獲得|引き分け|メイン/.test(q('street')), banner: /ペア|ハイカード|カード|ストレート|フラッシュ|ハウス/.test(q('banner')) , time: /次のハンド/.test(q('banner') + q('time')), telop: !!document.getElementById('telop'), hundred: [...document.querySelectorAll('.eq')].some(e => e.textContent === '100%'), cash: [...document.querySelectorAll('#seats .seat b,#mycash')].some(e => +e.textContent.replace(/\D/g, '') >= win), win: !!document.querySelector('.win5')}
    if (q('round') === 'HAND 03') __log.push({t: Math.round(performance.now()), n, wait, out: Object.keys(out).filter(k => out[k])}) } }, S.end.pots[0].size)
  const step = async ms => { await pg.clock.fastForward(ms); await pg.evaluate(() => __look()) }
  sock.send(JSON.stringify(S.end)); await new Promise(r => setTimeout(r, 200)); let t = 0, skipped = false, sent = false
  while (t < 14500 + (o.slow ? 6000 : 0)) { const d = o.slow ? 900 : 100; await step(d); t += d
    if (o.skip && !skipped && t >= o.skip) { skipped = true; await pg.evaluate(() => { document.getElementById('table').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, pointerId: 1})); return __look() }) }
    if (o.next && !sent && t >= o.next) { sent = true; sock.send(JSON.stringify(S.next)); await new Promise(r => setTimeout(r, 150)); await pg.evaluate(() => __look()) } }
  const log = await pg.evaluate(() => __log), leak = log.filter(x => x.wait && x.out.length), result = log.find(x => x.out.includes('street')), open = log.find(x => !x.wait), fin = await pg.evaluate(() => document.getElementById('round').textContent), t0 = log[0].t
  const ok = !leak.length && result && open && !errs.length && (!o.next || fin === 'HAND 04'); if (!ok) bad++
  console.log(ok ? '合格' : '不合格', name, '/ 全部開いた', open && open.t - t0, 'ms / 結果', result && result.t - t0, 'ms', leak.length ? '/ 先に出た ' + JSON.stringify(leak.slice(0, 3).map(x => ({...x, t: x.t - t0}))) : '', errs.slice(0, 2).join(' ')); await pg.close()
}
await b.close(); if (bad) process.exit(1)
