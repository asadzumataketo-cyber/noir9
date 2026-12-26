// くじのチケットの画面: 選ぶ、削る、当たり、確率、買う前の確認。
// 等級はサーバーが先に決めて返す。どこをどう削っても結果は変わらない。惜しかったように見せる絵は出さない。
import { initMobile, server } from '../mobile.mjs'
import { GRADES, TICKETS, percent } from './table.mjs'
initMobile()
const $ = id => document.getElementById(id), LS = localStorage, srv = server(), base = srv.app ? '' : '/', still = matchMedia('(prefers-reduced-motion:reduce)').matches
const K = Object.keys(TICKETS), art = n => `${base}art/ticket/${n}.webp`, yen = n => n.toLocaleString('ja-JP')
let S = null, cur = 1, busy = false
async function api(path, body) {
  const r = await fetch(srv.http + '/api/' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(LS.noirToken && { Authorization: 'Bearer ' + LS.noirToken }) }, body: body && JSON.stringify(body) })
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'つながりませんでした。もう一度お試しください'); return j
}
let tt; const toast = m => { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 2800) }
const count = k => S.tickets[k] || 0, close = id => { $(id).hidden = true; $(id).innerHTML = '' }

// ── 選ぶ ──
function draw() {
  $('own').textContent = yen(S.chips)
  if (!$('fan').children.length) { $('fan').innerHTML = K.map((k, i) => `<button class="tk" data-i="${i}" aria-label="${TICKETS[k].ja}チケット"><img src="${art(k)}" alt=""></button>`).join(''); document.querySelectorAll('.tk').forEach(b => b.onclick = () => { if (+b.dataset.i === cur) count(K[cur]) && scratch(); else { cur = +b.dataset.i; draw() } }) }
  document.querySelectorAll('.tk').forEach((b, i) => { const d = i - cur, a = Math.abs(d); b.style.cssText = `--d:${d * (a > 1 ? .86 : 1)};--s:${a ? a > 1 ? .56 : .74 : 1};--b:${a ? a > 1 ? .5 : .72 : 1};z-index:${9 - a}`; b.classList.toggle('none', !count(K[i])) })
  const k = K[cur], t = TICKETS[k], n = count(k)
  $('pick').innerHTML = `<div><h1>${t.ja}チケット<b>${n ? `<span class="num">${n}</span>枚` : 'まだ持っていません'}</b></h1><p>1枚で平均<b>${yen(t.avg)}</b>チップ。一等<b>200万</b>は<b>${percent(t.w[0])}</b></p><p>${t.from || (S.sale ? 'ショップで買えます' : '準備中です')}</p></div>
  <div class="bt"><button class="line o">確率</button>${S.sale ? `<button class="line b">${yen(t.price)}円で買う</button>` : ''}<button class="red g" ${n ? '' : 'disabled'}>削る</button></div>`
  $('pick').querySelector('.o').onclick = odds; $('pick').querySelector('.g').onclick = scratch; const b = $('pick').querySelector('.b'); if (b) b.onclick = buy
}
let x0 = null; $('fan').onpointerdown = e => x0 = e.clientX; window.addEventListener('pointerup', e => { if (x0 !== null && Math.abs(e.clientX - x0) > 40) { cur = Math.max(0, Math.min(4, cur + (e.clientX < x0 ? 1 : -1))); draw() } x0 = null })

// ── 削る ──
const load = src => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = src })
let sc = null
async function scratch() {
  if (busy) return; busy = true; const k = K[cur]
  // 途中で切れても、同じ合言葉で送り直せば前と同じ結果が返る(2枚減らない)。結果を受け取ったら消す
  const pk = 'noirTicketKey:' + k; LS[pk] ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
  try { const r = await api('ticket/open', { rarity: k, key: LS[pk] }); delete LS[pk]; S.tickets[k] = r.left; S.chips = r.balance; await stage(k, r) } catch (e) { toast(e.message) } busy = false
}
async function stage(k, r) {
  $('scr').innerHTML = `<img id="bg2" src="${art('table')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 100%;filter:brightness(.62)" alt=""><div id="card"><img src="${art(k)}" alt=""><div id="win"><img src="${art('grade-' + r.grade)}" alt="" style="visibility:hidden"><canvas id="lat"></canvas></div></div><canvas id="crumb"></canvas><div id="coin"><img src="${base}art/chip-25000-top-hd.webp" alt=""></div><div class="ft"><span>指でこすって削る</span><button class="line all">一度に削る</button></div>`
  $('scr').hidden = false
  const im = await load(art(k)), g = $('win').querySelector('img'); await g.decode().catch(() => {})
  const D = Math.min(3, devicePixelRatio || 1), w = $('win').getBoundingClientRect(), c = $('lat'), x = c.getContext('2d', { willReadFrequently: true }); c.width = w.width * D; c.height = w.height * D
  const box = [.04365, .24167, .68254, .575]; x.drawImage(im, box[0] * im.width, box[1] * im.height, box[2] * im.width, box[3] * im.height, 0, 0, c.width, c.height); g.style.visibility = ''
  const f = $('crumb'), y = f.getContext('2d'); f.width = innerWidth * D; f.height = innerHeight * D
  const tone = { COMMON: ['#c9cacd', '#8f9196', '#6b6d72'], RARE: ['#b9cbe6', '#7e93b6', '#52668a'], EPIC: ['#d3a3bd', '#8f5a78', '#633a55'], LEGENDARY: ['#7a5a34', '#4a3520', '#d9a84e'], MYTHIC: ['#f5d488', '#c27f36', '#8a5420'] }[k]
  sc = { k, r, c, x, f, y, D, w, bits: [], last: null, tone, done: false, n: 0 }
  // 筆: ふちがぎざぎざの面。毎回向きを変えて、削りあとをそろえない
  const R = w.height * .115 * D, br = document.createElement('canvas'); br.width = br.height = R * 2.6; const q = br.getContext('2d'); q.translate(R * 1.3, R * 1.3); for (let j = 0; j < 3; j++) { q.beginPath(); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283, rr = R * (.86 + .26 * Math.random()); q.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * .8) } q.fill() } sc.br = br
  const pos = e => [e.clientX, e.clientY]
  $('win').onpointerdown = e => { $('win').setPointerCapture(e.pointerId); sc.last = pos(e); rub(...sc.last, ...sc.last) }
  $('win').onpointermove = e => { if (sc.last) { const p = pos(e); rub(...sc.last, ...p); sc.last = p } }
  $('win').onpointerup = $('win').onpointercancel = () => { sc.last = null; check() }
  $('scr').querySelector('.all').onclick = finish
  coin(w.left + w.width * .5, w.top + w.height * .98); if (!still) requestAnimationFrame(fall)
}
const coin = (x, y, a = 0) => { const c = $('coin'); if (c) { c.style.left = x + 'px'; c.style.top = y + 'px'; c.firstChild.style.rotate = a + 'deg' } }
function rub(x0, y0, x1, y1) {
  const { x, w, D, br, bits, tone } = sc, d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 4)); x.globalCompositeOperation = 'destination-out'
  for (let i = 0; i <= n; i++) { const px = (x0 + (x1 - x0) * i / n - w.left) * D, py = (y0 + (y1 - y0) * i / n - w.top) * D; x.save(); x.translate(px, py); x.rotate(Math.random() * 6.3); x.drawImage(br, -br.width / 2, -br.height / 2); x.restore() }
  for (let i = 0; i < Math.min(9, 1 + d / 7) && bits.length < 420; i++) { const a = Math.random() * 6.3, s = 1 + Math.random() * 3.4; bits.push({ x: x1 + Math.cos(a) * w.height * .11, y: y1 + Math.sin(a) * w.height * .1, vx: (x1 - x0) * .09 + Math.cos(a) * s, vy: (y1 - y0) * .09 + Math.sin(a) * s, r: Math.random() * 6.3, l: 1.3 + Math.random() * 4.2, h: .8 + Math.random() * 1.7, c: tone[Math.random() * 3 | 0] }) }
  coin(x1 + 12, y1 + 14, (x1 + y1) * .6); if (++sc.n % 14 === 0) check()
}
function crumbs(step) { const { y, f, D, bits } = sc; y.setTransform(D, 0, 0, D, 0, 0); y.clearRect(0, 0, f.width, f.height); let mv = false
  for (const b of bits) { if (step && (Math.abs(b.vx) + Math.abs(b.vy) > .08)) { b.x += b.vx; b.y += b.vy; b.vx *= .84; b.vy *= .84; b.r += b.vx * .1; mv = true } y.save(); y.translate(b.x, b.y); y.rotate(b.r); y.fillStyle = '#0007'; y.fillRect(-b.l / 2 + .7, -b.h / 2 + 1.1, b.l, b.h); y.fillStyle = b.c; y.beginPath(); y.moveTo(-b.l / 2, 0); y.quadraticCurveTo(0, -b.h, b.l / 2, -b.h * .2); y.quadraticCurveTo(b.l * .2, b.h * .7, -b.l / 2, 0); y.fill(); y.restore() } return mv }
function fall() { if (!sc || $('scr').hidden) return; crumbs(true); requestAnimationFrame(fall) }
// 半分より多く削れたら、残りも消して結果へ
function check() { if (!sc || sc.done) return; const { c, x } = sc, s = 24, d = x.getImageData(0, 0, c.width, c.height).data; let o = 0, n = 0; for (let j = 0; j < c.height; j += s) for (let i = 0; i < c.width; i += s) { n++; if (d[(j * c.width + i) * 4 + 3] < 90) o++ } if (o / n > .58) finish() }
function finish() { if (!sc || sc.done) return; sc.done = true; sc.c.style.transition = 'opacity .35s'; sc.c.style.opacity = 0; $('coin').style.transition = 'opacity .3s'; $('coin').style.opacity = 0; const r = sc.r, k = sc.k; setTimeout(() => won(k, r), still ? 300 : 1000) }

// ── 当たり ──
const PILE = { 1: '25Kチップ80枚分です', 2: '25Kチップ20枚分です', 3: '25Kチップ8枚分です', 4: '25Kチップ4枚分です', 5: '25Kチップ2枚分です', 6: '5Kチップ4枚分です', 7: '5Kチップ2枚分です' }
function won(k, r) {
  const g = GRADES[r.grade - 1], top = g.g === 1, el = $('got'); el.className = top ? '' : 's'
  el.innerHTML = `<img class="pic" src="${art(top ? 'top-' + k : 'pile-' + g.g)}" alt=""><div class="sh"></div>${g.g < 3 ? '<div class="rays"></div>' : ''}<canvas></canvas><div class="tx"><div class="gr">${g.ja}</div><div class="am num"><span id="cnt">${yen(g.chips)}</span><small>チップ</small></div><p>${PILE[g.g]}<br>保有チップは${yen(r.balance)}になりました</p><div class="bt"><button class="red x">チケットへ戻る</button><button class="line t">大会を見る</button></div></div>`
  el.hidden = false; close('scr'); sc = null; el.querySelector('.x').onclick = () => { close('got'); draw() }; el.querySelector('.t').onclick = () => location.href = base + 'lobby.html'
  if (still) return
  const n = $('cnt'), t0 = performance.now(), T = top ? 2400 : 700, up = t => { const u = Math.min(1, (t - t0) / T); if (n.isConnected) { n.textContent = yen(Math.round(g.chips * (1 - (1 - u) ** 3))); u < 1 && requestAnimationFrame(up) } }; requestAnimationFrame(up)
  if (top) leaf(el.querySelector('canvas'))
}
// 金箔が舞う(一等だけ)。12秒で止まる
function leaf(c, at) {
  const D = Math.min(2, devicePixelRatio || 1), x = c.getContext('2d'), W = c.width = innerWidth * D, H = c.height = innerHeight * D; let sd = 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647
  const L = Array.from({ length: 74 }, () => ({ x: rnd() * W, y: -rnd() * H * 1.5, z: .45 + rnd() * 1.1, a: rnd() * 6.3, s: 1 + rnd() * 2.4, w: rnd() * 6.3, p: Array.from({ length: 7 }, () => .55 + rnd() * .6) })), t0 = performance.now()
  const f = now => { const t = (now - t0) / 1000; x.clearRect(0, 0, W, H); for (const l of L) { const y = l.y + t * H * .26 * l.z; if (y > H + 40) continue; const fl = Math.cos(l.w + t * l.s * 1.6), r = 7 * D * l.z; x.save(); x.translate(l.x + Math.sin(l.w + t * l.s) * 26 * D, y); x.rotate(l.a + t * l.s * .4); x.scale(1, .18 + .82 * Math.abs(fl)); const q = x.createLinearGradient(-r, -r, r, r), b = Math.abs(fl); q.addColorStop(0, b > .6 ? '#fff6d6' : '#d9a24c'); q.addColorStop(.5, b > .6 ? '#f1c56c' : '#a8702a'); q.addColorStop(1, '#7a4a16'); x.fillStyle = q; x.beginPath(); l.p.forEach((k, i) => x.lineTo(Math.cos(i / 7 * 6.283) * r * k, Math.sin(i / 7 * 6.283) * r * k)); x.fill(); x.restore() } if (at) return; if (c.isConnected && t < 12) requestAnimationFrame(f) }
  at ? f(t0 + at) : requestAnimationFrame(f)
}

// ── 確率 ──
function odds() {
  $('odds').innerHTML = `<div class="bx"><div class="hd"><h2>当たる確率</h2><span>はずれはありません</span><button class="x">閉じる</button></div><table><thead><tr><th></th><th class="c">チップ</th>${K.map((k, i) => `<th class="${i === cur ? 'on' : ''}"><img src="${art(k)}" alt="">${TICKETS[k].ja}</th>`).join('')}</tr></thead><tbody>${GRADES.map(g => `<tr><th><b>${g.ja}</b></th><td class="c num"><img src="${art('pile-' + g.g)}" alt="">${yen(g.chips)}</td>${K.map((k, i) => `<td class="${i === cur ? 'on' : ''}">${percent(TICKETS[k].w[g.g - 1])}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><th colspan="2">1枚の平均</th>${K.map(k => `<td>${yen(TICKETS[k].avg)}</td>`).join('')}</tr></tfoot></table>
  <p class="nt">結果は削る前に決まり、削り方では変わりません。チップはお金に換えられず、人に渡せません。<br>この抽選の主催はNOIR 9の運営です。Appleは関係ありません。</p></div>`
  $('odds').hidden = false; $('odds').onclick = e => { if (e.target === $('odds') || e.target.closest('.x')) close('odds') }
}

// ── 買う前の確認(売るのは返事のあと。S.sale が無い間は出ない)──
function buy() {
  const k = K[cur], t = TICKETS[k]
  $('buy').innerHTML = `<div class="bx"><div class="l"><img class="f" src="${art('table')}" alt=""><img class="t" src="${art(k)}" alt=""></div><div class="r"><h2>${t.ja}チケット　1枚</h2><div class="pr num">${yen(t.price)}<small>円(税込)　1回だけの支払い</small></div>
  <dl><dt>中身</dt><dd>一等から七等のどれか。はずれなし</dd><dt>平均</dt><dd>1枚で${yen(t.avg)}チップ</dd><dt>一等</dt><dd>200万チップ、確率${percent(t.w[0])}</dd><dt>使い道</dt><dd>卓と大会。お金には換えられません</dd><dt>期限</dt><dd>ありません</dd><dt>返金</dt><dd>Appleへの申し込みになります</dd></dl>
  <button class="od">全部の確率を見る</button><div class="bt"><button class="red p">${yen(t.price)}円で買う</button><button class="line x">今はやめる</button></div></div></div>`
  $('buy').hidden = false; $('buy').onclick = e => { if (e.target === $('buy') || e.target.closest('.x')) close('buy') }; $('buy').querySelector('.od').onclick = odds
}
$('home').onclick = () => location.href = base + 'index.html'
api('ticket').then(s => { S = s; cur = Math.max(0, K.findLastIndex(k => count(k))); draw(); $('msg').hidden = true }).catch(e => $('msg').textContent = e.message)
if (/[?&]shoot/.test(location.search)) window.__t = { set: i => { cur = i; draw() }, stage, rub: (...a) => rub(...a), crumbs: () => { for (let i = 0; i < 40; i++) crumbs(true) }, won, odds, buy, leaf, win: () => sc.w, close }
