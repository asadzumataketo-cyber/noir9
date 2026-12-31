// オールインの山が崩れても、額・置き場所・順番・見えてよい札・サーバーへ送るものが変わらないことの試験(画面を動かす)。
//   node work/fallflow.mjs 画面のフォルダー chromiumの場所      playwright-core が要る
// 4人のオールイン(自分とディーラーボタンの人も)→ 賭けを集める → 次のハンド、を、崩れる/崩れない/画質「低」で送り、途中の合計と最後の並びを比べる
import {createRequire} from 'node:module'
import fs from 'node:fs'
const [, , dir = 'outputs', exe = '/usr/bin/chromium'] = process.argv, {chromium} = createRequire(process.cwd() + '/')('playwright-core')
const NAMES = ['リゲル', 'ゼノ', 'ベガ', 'ノヴァ', 'シリウス', 'ポラリス', 'アレス', 'ソル', 'アトラス'], base = {id: 'FLOW', priv: true, ms: 20000, turn: 1, button: 2, logs: [], pots: [], me: 0, limits: null, t: null, no: 5, phase: 'play', board: ['K♠', 'Q♠', '4♦'], pot: 90}
const S = Array.from({length: 9}, (_, i) => ({seat: i, name: NAMES[i], cash: 3000 + i * 1110, online: true, active: true, bet: 0, fold: false, label: '', won: 0, rank: null, cards: i ? null : ['J♠', 'T♥'], out: 0})), steps = []; let seq = 10, pot = 90
const push = (o = {}) => steps.push({...base, ...o, pot, seq: seq++, seats: S.map(p => ({...p}))}); push()
const bet = (i, n, label) => { const d = n - S[i].bet; S[i] = {...S[i], bet: n, cash: S[i].cash - d, label}; pot += d; push({turn: (i + 1) % 9}) }, fold = i => { S[i] = {...S[i], fold: true, label: 'FOLD'}; push({turn: (i + 1) % 9}) }, allin = i => bet(i, S[i].bet + S[i].cash, 'ALL IN')
bet(1, 60, 'BET'); allin(2); fold(3); allin(4); fold(5); fold(6); allin(7); fold(8); allin(0); fold(1)
S.forEach((p, i) => { S[i] = {...p, bet: 0} }); push({board: [...base.board, '7♣'], turn: -1})
S.forEach((p, i) => { S[i] = {...p, cash: 2000 + i * 500, fold: false, label: '', cards: i ? null : ['2♠', '3♥']} }); pot = 0; push({no: 6, board: [], button: 1}); pot = 0; bet(3, 200, 'BET'); allin(5); push()
const b = await chromium.launch({executablePath: exe, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']}), mime = {html: 'text/html', webp: 'image/webp', mp3: 'audio/mpeg', woff2: 'font/woff2', glb: 'model/gltf-binary', jpg: 'image/jpeg', webmanifest: 'application/json', json: 'application/json', png: 'image/png', js: 'text/javascript'}
async function run(on, gap, q = 'mid') {
  const pg = await b.newPage({viewport: {width: 844, height: 390}}), errs = []; pg.setDefaultTimeout(120000); pg.on('pageerror', e => errs.push(e.message)); let sock; const sent = []
  await pg.routeWebSocket(/\/play$/, ws => { sock = ws; ws.onMessage(m => { sent.push(String(m).slice(0, 80)); if (sent.length === 1) { ws.send(JSON.stringify({token: 'x'})); ws.send(JSON.stringify(steps[0])) } }) })
  await pg.route('http://noir.test/**', r => { let u = decodeURIComponent(new URL(r.request().url()).pathname); if (u === '/') u = '/Lobby.html'; const f = dir + u; if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({status: 404, body: ''}); r.fulfill({status: 200, contentType: mime[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f)}) })
  await pg.clock.install(); await pg.addInitScript(({on, q}) => { localStorage.noirQuality = q; localStorage.noirHands = '1'; localStorage.noirFall = on ? '1' : '0'; /* 絵は塗らない(動きと順番だけを見る。画面カードの無い機械でも終わるように) */ for (const n of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[n] = () => {} }, {on, q})
  await pg.goto('http://noir.test/'); await pg.click('#quick'); await pg.waitForSelector('#game:not([hidden])'); if (q !== 'low') await pg.waitForFunction(() => window.__noirRigs?.loaded && window.__noirRigs.hands, null, {timeout: 120000}); else await new Promise(r => setTimeout(r, 4000)); await pg.clock.pauseAt(await pg.evaluate(() => Date.now() + 800))
  const go = async (ms, d = 50) => { for (let i = 0; i < ms; i += d) await pg.clock.fastForward(d) }, look = () => pg.evaluate(() => {
    // 卓の上のチップ(額面と場所)と、表の絵が付いた札
    let lean = 0; const chips = [], faces = [], S = __noirScene; S.updateMatrixWorld(true)
    S.traverse(o => { if (o.isInstancedMesh && o.count && Array.isArray(o.material) && o.material.length === 3) { const a = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) if (a[i * 16 + 5] < 0.995) lean++; for (let i = 0; i < o.count; i++) chips.push([o.id, a[i * 16 + 12].toFixed(2), a[i * 16 + 13].toFixed(2), a[i * 16 + 14].toFixed(2)].join()) }
      if (o.isMesh && !o.isInstancedMesh && Array.isArray(o.material) && o.material.length === 3 && o.visible && o.parent === S && o.material[1].emissiveMap) faces.push([o.material[1] === o.material[2] ? '裏' : '表', o.position.x.toFixed(1), o.position.z.toFixed(1)].join()) })
    return {chips, faces, lean, busy: document.getElementById('table').dataset.chips} })
  await go(4500, 100); const seen = []
  const lean = [], sums = []
  for (const x of steps.slice(1)) { sock.send(JSON.stringify(x)); await new Promise(r => setTimeout(r, 60)); await go(gap); const l = await look(); seen.push(l.faces.filter(f => f[0] === '表').length); lean.push(l.lean); sums.push(l.busy) }
  await go(3500); const end = await look(); await pg.close(); return {end, seen, errs, lean, sums, sent}
}
let bad = 0; const ok = (v, m) => { if (!v) { bad++; console.log('不合格', m) } }, key = r => r.end.chips.map(c => c.split(',').slice(1).join()).sort().join('|')
const A = await run(false, 900), B = await run(true, 900), C = await run(true, 3000), D = await run(true, 900, 'low')
const AT = [1, 3, 6, 8, 13], some = r => AT.filter(i => r.lean[i] > 3).length;   // オールインの直後
 ok(!some(A) && !some(D), `使わない時に崩れている ${A.lean} / ${D.lean}`); ok(some(B) >= 4 && some(C) >= 4, `崩れていない ${B.lean} / ${C.lean}`)
for (const [n, r] of [['速い', B], ['ゆっくり', C], ['画質「低」', D]]) ok(JSON.stringify(r.sums) === JSON.stringify(A.sums), n + ': 途中の合計が違う ' + r.sums + ' / ' + A.sums)
// 最後の席5はオールインのまま(崩れている)。ほかの人の山は同じ場所
ok(!B.lean[10] && !C.lean[10], '集めたあとも傾いている ' + B.lean + ' / ' + C.lean); ok(B.end.chips.length > 20, 'チップがない'); ok(key(B) === key(C), '速さで並びが変わる')
ok(JSON.stringify(B.seen) === JSON.stringify(A.seen), '見える札が違う ' + B.seen + ' / ' + A.seen); for (const r of [A, B, C]) { ok(!r.errs.length, r.errs.slice(0, 2).join()); ok(r.seen.every((n, i) => n <= 2 + (i < 10 || i > 10 ? 3 : 4)), '相手の札の表が見える ' + r.seen); ok(JSON.stringify(r.sent) === JSON.stringify(A.sent), 'サーバーへ送るものが変わる') } ok(!D.errs.length, D.errs.join())
console.log('傾いたチップ', B.lean.join(' '), '/', C.lean.join(' '), '低', D.lean.join(' '), '表の札', B.seen.join(' '), bad ? `不合格 ${bad}` : '合格'); await b.close(); process.exit(bad ? 1 : 0)
