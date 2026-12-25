// 相手の手の動きを入れても、置き場所・順番・見えてよい札が変わらないことの試験(画面を動かす)。
//   node work/handflow.mjs 画面のフォルダー chromiumの場所      playwright-core が要る
// 9人の賭け・降り・締め・次のハンドを、わざと速く(0.3秒ごと)送り、手の動きあり・なしで最後の並びが同じかを比べる
import {createRequire} from 'node:module'
import fs from 'node:fs'
const [, , dir = 'outputs', exe = '/usr/bin/chromium'] = process.argv, {chromium} = createRequire(process.cwd() + '/')('playwright-core')
const NAMES = ['リゲル', 'ゼノ', 'ベガ', 'ノヴァ', 'シリウス', 'ポラリス', 'アレス', 'ソル', 'アトラス'], base = {id: 'FLOW', priv: true, ms: 20000, turn: 1, button: 0, logs: [], pots: [], me: 0, limits: null, t: null, no: 5, phase: 'play', board: ['K♠', 'Q♠', '4♦'], pot: 90}
const S = Array.from({length: 9}, (_, i) => ({seat: i, name: NAMES[i], cash: 3000, online: true, active: true, bet: 0, fold: false, label: '', won: 0, rank: null, cards: i ? null : ['J♠', 'T♥'], out: 0})), steps = []; let seq = 10, pot = 90
const push = (o = {}) => steps.push({...base, ...o, pot, seq: seq++, seats: S.map(p => ({...p}))}); push()
const bet = (i, n, label) => { const d = n - S[i].bet; S[i] = {...S[i], bet: n, cash: S[i].cash - d, label}; pot += d; push({turn: (i + 1) % 9}) }, fold = i => { S[i] = {...S[i], fold: true, label: 'FOLD'}; push({turn: (i + 1) % 9}) }
bet(1, 60, 'BET'); fold(2); bet(3, 60, 'CALL'); bet(4, 2990, 'RAISE'); fold(5); fold(6); bet(7, 2990, 'CALL'); fold(8); bet(0, 2990, 'CALL'); fold(1); bet(3, 2990, 'CALL')
S.forEach((p, i) => { S[i] = {...p, bet: 0, label: p.fold ? 'FOLD' : ''} }); push({board: [...base.board, '7♣'], turn: 3}); S.forEach((p, i) => { if (!p.fold && i) S[i] = {...p, label: 'CHECK'} }); push({board: [...base.board, '7♣'], turn: 0})
const b = await chromium.launch({executablePath: exe, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']}), mime = {html: 'text/html', webp: 'image/webp', mp3: 'audio/mpeg', woff2: 'font/woff2', glb: 'model/gltf-binary', jpg: 'image/jpeg', webmanifest: 'application/json', json: 'application/json', png: 'image/png', js: 'text/javascript'}
async function run(on, gap) {
  const pg = await b.newPage({viewport: {width: 844, height: 390}}), errs = []; pg.setDefaultTimeout(120000); pg.on('pageerror', e => errs.push(e.message)); let sock; const sent = []
  await pg.routeWebSocket(/\/play$/, ws => { sock = ws; ws.onMessage(m => { sent.push(String(m).slice(0, 80)); if (sent.length === 1) { ws.send(JSON.stringify({token: 'x'})); ws.send(JSON.stringify(steps[0])) } }) })
  await pg.route('http://noir.test/**', r => { let u = decodeURIComponent(new URL(r.request().url()).pathname); if (u === '/') u = '/Lobby.html'; const f = dir + u; if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({status: 404, body: ''}); r.fulfill({status: 200, contentType: mime[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f)}) })
  await pg.clock.install(); await pg.addInitScript(on => { localStorage.noirQuality = 'mid'; localStorage.noirHands = on ? '1' : '0'; /* 絵は塗らない(動きと順番だけを見る。画面カードの無い機械でも終わるように) */ for (const n of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[n] = () => {} }, on)
  await pg.goto('http://noir.test/'); await pg.click('#quick'); await pg.waitForSelector('#game:not([hidden])'); await pg.waitForFunction(on => window.__noirRigs?.loaded && (!on || window.__noirRigs.hands), on, {timeout: 120000}); await pg.clock.pauseAt(await pg.evaluate(() => Date.now() + 800))
  const go = async (ms, d = 50) => { for (let i = 0; i < ms; i += d) await pg.clock.fastForward(d) }, look = () => pg.evaluate(() => {
    // 卓の上のチップ(額面と場所)と、表の絵が付いた札
    const chips = [], faces = [], S = __noirScene; S.updateMatrixWorld(true)
    S.traverse(o => { if (o.isInstancedMesh && o.count && Array.isArray(o.material) && o.material.length === 3) { const a = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) chips.push([o.id, a[i * 16 + 12].toFixed(2), a[i * 16 + 13].toFixed(2), a[i * 16 + 14].toFixed(2)].join()) }
      if (o.isMesh && !o.isInstancedMesh && Array.isArray(o.material) && o.material.length === 3 && o.visible && o.parent === S && o.material[1].emissiveMap) faces.push([o.material[1] === o.material[2] ? '裏' : '表', o.position.x.toFixed(1), o.position.z.toFixed(1)].join()) })
    return {chips, faces, busy: document.getElementById('table').dataset.chips} })
  await go(4500, 100); const seen = []; let acts = 0
  const busy = () => pg.evaluate(() => [1, 2, 3, 4, 5, 6, 7, 8].filter(k => ['chip', 'push', 'card'].some(a => __noirRigs.actOf(k, a))).length)
  for (const s of steps.slice(1)) { sock.send(JSON.stringify(s)); await new Promise(r => setTimeout(r, 60)); await go(300); acts += await busy(); if (gap > 300) await go(gap - 300); seen.push((await look()).faces.filter(f => f[0] === '表').length) }
  await go(3500); const end = await look(); await pg.close(); return {end, seen, errs, acts, sent}
}
let bad = 0; const ok = (v, m) => { if (!v) { bad++; console.log('不合格', m) } }, key = r => r.end.chips.map(c => c.split(',').slice(1).join()).sort().join('|')
const A = await run(false, 300), B = await run(true, 300), C = await run(true, 1500)   // 1つずつ(並べると、遅い機械では始まる前に時間切れになる)
ok(A.acts === 0 && B.acts > 5 && C.acts > 3, `手の動きの数 ${A.acts} ${B.acts} ${C.acts}`); ok(key(A) === key(B), '速く送ると、チップの並びが変わる'); ok(key(A) === key(C), 'チップの並びが変わる'); ok(A.end.chips.length > 20, 'チップがない')
// 表の絵が付いた札は、自分の2枚と場の札だけ
for (const r of [A, B, C]) { ok(!r.errs.length, r.errs.slice(0, 2).join()); ok(r.seen.every((n, i) => n <= 2 + (i >= steps.length - 3 ? 4 : 3)), '相手の札の表が見える ' + r.seen) }
ok(JSON.stringify(A.sent) === JSON.stringify(B.sent), 'サーバーへ送るものが変わる')
console.log('チップ', A.end.chips.length, '枚 / 表の札', B.seen.join(' '), '/ 手の動き', B.acts, C.acts, bad ? `不合格 ${bad}` : '合格'); await b.close(); process.exit(bad ? 1 : 0)
