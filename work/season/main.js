import {milestones} from './bonus.mjs'
const bonus=r=>r.track!=='plus'?'':milestones.draw.includes(r.level)?'チップくじ':milestones.entry.includes(r.level)?'大会＋1回':''
// シーズン(ROYAL NOIR)の画面: 50段階の飾り棚、課題、受け取り、パスの確認。
// 段階・正解・受け取り・購入はサーバー(/api/season)が決める。ここは見せるだけ。ふだんは動かず、触ったときだけ描き直す。
import { initMobile, onResume, server } from '../mobile.mjs'
import { buyPass, canBuy, onBought, restore, resume } from '../shop/client.mjs'
import { seasonView, seasonToken as token, keepGear } from './link.mjs'
initMobile()
const $ = id => document.getElementById(id), LS = localStorage, srv = server(), base = srv.app ? '' : '/'
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const svg = (d, w = 2.4) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
const OK = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3), LOCK = svg('<rect x="5.5" y="11" width="13" height="8.5" rx="1.5"/><path d="M8.5 11V8a3.5 3.5 0 017 0v3"/>'), BACK = svg('<path d="M14.5 5l-7 7 7 7"/>')
const CH = ['はじめの一卓', '卓の読み方', '基本操作', '役の基礎', '数字と並び', '場札の理解', '引き分け', '精算の読み方', 'サイドポット', 'クラブの作法'], NUM = '一二三四五六七八九十'
let S = null, me = null
async function api(path, body) {
  const r = await fetch(srv.http + '/api/' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token() && { Authorization: 'Bearer ' + token() }) }, body: body && JSON.stringify(body) })
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'つながりませんでした。もう一度お試しください'), { status: r.status }); return j
}
let tt; const toast = m => { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 2800) }
const man = n => n / 1e4 + '万'
const img = r => r.chips ? base + 'art/season/chips-' + r.chips / 1e4 + '-l.webp' : base + 'art/season/' + (r.ready ? r.key : r.track === 'free' ? 'empty-free' : 'empty-plus') + '.webp'
const has = r => r.chips ? me.paid.includes(r.key) : me.owned.includes(r.item), short = r => r.name.split('・').pop(), kind = r => r.name.includes('・') ? r.name.split('・')[0] : '腕時計'
const md = t => { const d = new Date(t + 9 * 3600e3); return d.getUTCMonth() + 1 + '月' + d.getUTCDate() + '日' }
const left = () => Math.max(0, Math.ceil((S.season.end - Date.now() - skew) / 864e5)); let skew = 0
const worn = r => r.item === me.title || Object.values(me.gear || {}).includes(r.item)
const canPlay = () => S.season.state === 'open' || S.season.state === 'ended' && me.premium

// ── 飾り棚 ──
function draw() {
  const L = me.level, open = r => r.track === 'free' || me.premium
  const next = S.rewards.find(r => r.level > L && r.ready && open(r)) || S.rewards.filter(r => r.ready && open(r)).pop(), nextLv = S.rewards.find(r => r.level > L)?.level
  const coin = S.chips.find(c => c.level > L), first = coin && (!next || coin.level < next.level) ? coin : next   // 先に届く方を大きく見せる
  $('hero').src = img(first); $('term').textContent = 'シーズン1　' + (S.season.state === 'open' ? 'あと' + left() + '日' : S.season.state === 'ended' ? '期間は終わりました' : md(S.season.start) + 'から')
  $('lv').textContent = L
  $('next').innerHTML = L >= 50 ? '<b>全部の段階を<br>終えました</b>' : `あと${first.level - L}段階で<br><b>${first.chips ? man(first.chips) + 'チップ' : esc(short(first)) + (coin?.level === first.level ? 'と' + man(coin.chips) : '')}</b>`
  $('pips').innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${L >= 50 || i < L % 5 ? 'on' : ''}"></i>`).join('')
  $('hands').textContent = L >= 50 || S.season.state !== 'open' ? '' : `課題を1つ解くか、卓であと${3 - me.carry % 3}回遊ぶと1段階進む`
  $('toq').textContent = canPlay() && L < 50 ? '課題をする' : '課題を見る'
  $('tob').textContent = me.premium ? '大会＋1回券　'+(S.entries||0)+'枚' : S.sale.on ? 'パス ' + S.sale.price + '円' : 'パスを見る'
  $('founder').hidden = !S.founder?.items.length
  const coinCell = c => { const own = has(c), far = c.level > L && c !== coin
    return `<button class="it c${far ? ' far' : ''}${c === coin && c.level < (nextLv ?? 99) ? ' near' : ''}" data-k="${c.key}" aria-label="レベル${c.level} 保有チップ${man(c.chips)}${own ? ' 受け取り済み' : ''}"><img src="${base}art/season/chips-${c.chips / 1e4}.webp" alt="" loading="lazy">${own ? `<i class="mk ok">${OK}</i>` : ''}<span class="pl"><small>チップ</small><b>${man(c.chips)}</b></span></button>` }
  const cell = r => { const own = has(r), far = r.level > L && r.level !== nextLv, near = r.level === nextLv
    const plus = r.track === 'free' && S.chips.find(c => c.level === r.level)   // 20と40は、見た目の報酬とチップの両方
    const mk = own ? `<i class="mk ok">${OK}</i>` : !open(r) ? `<i class="mk">${LOCK}</i>` : ''
    return `<button class="it${far && !own ? ' far' : ''}${near ? ' near' : ''}${r.ready ? '' : ' wait'}" data-k="${r.key}" aria-label="レベル${r.level} ${esc(r.name)}${own ? ' 受け取り済み' : r.ready ? '' : ' 準備中'}"><img src="${img(r)}" alt="" loading="lazy">${mk}${bonus(r)?`<i class="add">${bonus(r)}</i>`:''}${plus ? `<i class="add">＋${man(plus.chips)}</i>` : ''}<span class="pl"><small>${esc(kind(r))}</small><b>${esc(short(r))}</b></span></button>` }
  $('free').innerHTML = '<span class="tag f">無料</span>' + S.rewards.filter(r => r.track === 'free').map(r => coinCell(S.chips.filter(c => c.level < r.level).pop()) + cell(r)).join('')
  $('plus').innerHTML = '<span class="tag p">パス</span>' + S.rewards.filter(r => r.track === 'plus').map(cell).join('')
  // 真鍮の線: 1区切り(5段階)に、チップの棚と見た目の報酬の棚が1つずつ。それぞれの棚の中央がその段階
  const pts = [[0, 0], ...S.rewards.filter(r => r.track === 'free').flatMap((r, i) => { const c = S.chips.filter(c => c.level < r.level).pop(); return [[c.level, i * 1.64 + .32], [r.level, i * 1.64 + 1.14]] })]
  const at = l => { const j = Math.max(1, pts.findIndex(p => p[0] >= l)), [a, x] = pts[j - 1], [b, y] = pts[j]; return `calc(var(--col)*${(x + (y - x) * (l - a) / (b - a)).toFixed(3)})` }
  $('rail').innerHTML = `<div class="b"></div><div class="f" style="width:${at(L)}"></div>` + Array.from({ length: 50 }, (_, i) => i + 1).filter(l => !pts.some(p => p[0] === l)).map(l => `<i style="left:${at(l)}"></i>`).join('') + pts.slice(1).map(([l], i) => `<u class="${i % 2 ? '' : 's '}${l <= L ? 'on' : l === Math.min(nextLv ?? 99, coin?.level ?? 99) ? 'nx' : ''}" style="left:${at(l)}">${l}</u>`).join('')
  document.querySelectorAll('.it').forEach(b => b.onclick = () => detail([...S.rewards, ...S.chips].find(r => r.key === b.dataset.k)))
}
function toNow() { const c = $('case'), w = document.querySelector('#plus .it').offsetWidth, i = Math.max(0, Math.ceil((me.level + 1) / 5) - 1); c.scrollLeft = Math.max(0, w * (i - 1) - 23) }   // 1つ前の区切りから見せる
$('case').addEventListener('wheel', e => { if (!e.deltaX) $('case').scrollLeft += e.deltaY }, { passive: true })

function detail(r) {
  if (r.chips) { const own = has(r)
    $('info').innerHTML = `<div class="bx"><img src="${img(r)}" alt=""><div class="t"><p>レベル${r.level}　無料</p><h2>保有チップ ${man(r.chips)}</h2><p>${own ? '受け取り済みです。' : `レベル${r.level}で受け取れます。`}</p><p>大会は参加無料です。だれでも同じ量で、パスを買っても増えません。</p><div class="bt"><button class="line x">閉じる</button></div></div></div>`; return open_('info') }
  const own = has(r), lock = r.track === 'plus' && !me.premium
  const st = !r.ready ? 'この報酬は準備中です。完成したら、段階に届いている人へ自動で届きます。' : own ? '受け取り済みです。ずっとあなたの物です。' : lock ? `パスの報酬です。レベル${r.level}で受け取れます。` : `レベル${r.level}で受け取れます。あと${r.level - me.level}段階です。`
  $('info').innerHTML = `<div class="bx"><img src="${img(r)}" alt=""><div class="t"><p>レベル${r.level}　${r.track === 'free' ? '無料' : 'パス'}</p><h2>${esc(r.name)}</h2><p>${st}</p>${bonus(r)?`<p>追加特典　${bonus(r)}券 1枚</p>`:""}${r.ready ? `<p>${r.see === 'all' ? '卓にいる全員に見えます。' : '自分の画面だけで見えます。'}</p>` : ''}<div class="bt"><button class="line x">閉じる</button>${own ? `<button class="red w">${worn(r) ? '元に戻す' : '着ける'}</button>` : lock && r.ready ? '<button class="red b">パスを見る</button>' : ''}</div></div></div>`
  open_('info'); on('info', '.w', async b => { if (await wear(r, b)) close_('info') }); on('info', '.b', () => { close_('info'); buy() })
}
const open_ = id => { const d = $(id); d.hidden = false; d.onclick = e => { if (e.target === d || e.target.closest('.x')) close_(id) } }, close_ = id => { $(id).hidden = true; $(id).innerHTML = '' }
const on = (id, s, f) => { const b = $(id).querySelector(s); if (b) b.onclick = () => f(b) }
async function wear(r, b) { b.disabled = true; const off = worn(r); try { const x = await api('season/wear', { item: r.item, off }); me.gear = x.gear; me.title = x.title; keepGear(x.gear); toast(off ? '元に戻しました' : '着けました'); return true } catch (e) { toast(e.message); b.disabled = false } }

// ── 課題 ──
const card = c => `<img src="${base}art/cards/${c === '?' ? 'back' : c}.webp" alt="">`, cards = (l, k = '') => `<div class="cs ${k}">${l.map(c => c === '|' ? '<span class="gap"></span>' : card(c)).join('')}</div>`
const POS = [[50, 95], [5, 50], [50, 5], [95, 50]]
function picture(q) {
  const p = q.pic; if (!p) return ''
  if (p.hands) return p.hands.map((h, i) => `<button class="hand" data-i="${i}">${cards(h)}<b>${i ? '右の手' : '左の手'}</b></button>`).join('')
  if (p.hands2) return p.hands2.map((h, i) => `<div class="hand">${cards(h)}<b>${i ? '相手' : 'あなた'}</b></div>`).join('')
  if (p.cards) return cards(p.cards)
  if (p.back) return cards(Array(p.back).fill('?'))
  if (p.chips) return p.chips.map(([n, d]) => `<div class="stack"><div style="height:${92 + (n - 1) * 9}px">${Array.from({ length: n }, (_, i) => `<img src="${base}art/chip-${d}-top.webp" alt="" style="position:absolute;bottom:${i * 9}px">`).join('')}</div><span>${d} が ${n}枚</span></div>`).join('')
  if (p.seats) { const s = p.seats, d = POS[s.d]; return `<div class="seat4">${POS.map(([x, y], i) => `<s class="${s.mark === i ? 'm' : ''}" style="left:${x}%;top:${y}%">${s.mark === i ? '?' : s.sb === i ? 'SB' : s.bb === i ? 'BB' : i ? '' : '自分'}</s>`).join('')}<em style="left:${50 + (d[0] - 50) * .62 + 11}%;top:${50 + (d[1] - 50) * .56}%">D</em></div>` }
  if (p.bars) { const m = Math.max(...p.bars), l = Math.min(...p.bars); return `<div class="bars" style="margin-bottom:22px">${p.bars.map(v => `<div style="height:${v / m * 100}%"><i style="bottom:${l / v * 100}%"></i><b>${v}</b></div>`).join('')}</div>` }
  if (p.peek) return `<button id="peek" style="height:auto;padding:0">${cards(['?'])}<span style="display:block;margin-top:6px;font-size:12px;color:#cdb98f">長押しでのぞく</span></button>`
  if (p.view) return `<button id="vw" class="line" style="min-width:104px">着席</button><div style="perspective:420px"><div class="seat4" id="vt" style="transition:transform .4s">${POS.map(([x, y], i) => `<s style="left:${x}%;top:${y}%">${i ? '' : '自分'}</s>`).join('')}</div></div>`
  if (p.wear) return cards(['?'])
  if (p.steps) return '<div id="st" style="text-align:center"></div>'
  return ''
}
let cur = null
async function quest(id) {
  $('quest').hidden = false
  const c = me.clears, done = m => c[m.id]
  const m = S.missions.find(x => x.id === id) || S.missions.find(x => !done(x) || done(x) === 'hands') || S.missions[0]; cur = m
  $('chaps').innerHTML = '<span class="en">MISSIONS</span>' + CH.map((n, i) => { const ms = S.missions.filter(x => x.ch === i); return `<button data-c="${i}" class="${m.ch === i ? 'on' : ''}"><span>${n}</span><em>${ms.map(x => `<i class="${{ answer: 'd', hands: 'h' }[done(x)] || ''}${x === m ? ' c' : ''}"></i>`).join('')}</em></button>` }).join('')
  $('chaps').querySelectorAll('button').forEach(b => { b.onclick = () => { const ms = S.missions.filter(x => x.ch === +b.dataset.c); quest((ms.find(x => !done(x)) || ms[0]).id) }; if (b.classList.contains('on')) b.scrollIntoView({ block: 'nearest' }) })
  const nth = S.missions.filter(x => x.ch === m.ch).indexOf(m) + 1, st = done(m)
  $('q').innerHTML = `<div class="hd"><b>${S.missions.indexOf(m) + 1}/50</b><span>${esc(m.title)}${st === 'answer' ? '　済み' : st === 'hands' ? '　卓で遊んで済み' : ''}</span><button class="x">${BACK}飾り棚</button></div><h2></h2><div id="pic"></div><div id="opts"></div>`
  $('q').querySelector('.x').onclick = () => { $('quest').hidden = true; draw(); toNow() }
  let q; try { q = await api('season/q?id=' + m.id) } catch (e) { return toast(e.message) } if (cur !== m) return
  $('q').querySelector('h2').textContent = q.q; $('pic').innerHTML = picture(q)
  const opts = $('opts'), go = i => answer(m, i, q)
  if (q.pic?.hands) $('pic').querySelectorAll('.hand').forEach(b => b.onclick = () => go(+b.dataset.i))
  else if (q.opts) { opts.innerHTML = q.opts.map((o, i) => `<button data-i="${i}">${esc(o)}</button>`).join(''); opts.querySelectorAll('button').forEach(b => b.onclick = () => go(+b.dataset.i)) }
  else { opts.innerHTML = '<button class="good">着ける</button>'; opts.firstChild.onclick = async b => { try { const x = await api('season/wear', { item: q.pic.wear }); me.gear = x.gear; keepGear(x.gear); go(null) } catch (e) { toast(e.message) } } }
  if (q.pic?.peek) { const p = $('peek'), im = p.querySelector('img'), a = im.src, z = base + 'art/cards/' + q.pic.peek + '.webp'; new Image().src = z; p.onpointerdown = () => im.src = z; p.onpointerup = p.onpointerleave = p.onpointercancel = () => im.src = a; p.oncontextmenu = e => e.preventDefault() }
  if (q.pic?.view) { let up = false; const f = () => { $('vt').style.transform = up ? '' : 'rotateX(58deg)'; $('vw').textContent = up ? '俯瞰' : '着席' }; f(); $('vw').onclick = () => { up = !up; f() } }
  if (q.pic?.steps) { let i = 0; const s = q.pic.steps, f = () => { const [t, h, b] = s[i]; $('st').innerHTML = `<div style="display:flex;gap:26px;align-items:center;justify-content:center">${cards(h.you, 'sm')}${cards([...b, ...Array(5 - b.length).fill('?')], 'sm')}${cards(h.other, 'sm')}</div><p style="margin:8px 0 0;font-size:13px;color:#ecdcbc">${esc(t)}</p>`; opts.style.visibility = i < s.length - 1 ? 'hidden' : ''; if (i < s.length - 1) { const n = document.createElement('button'); n.className = 'line'; n.style.marginTop = '6px'; n.textContent = '次へ'; n.onclick = () => { i++; f() }; $('st').append(n) } }; f() }
}
async function answer(m, i, q) {
  const bs = [...($('opts').querySelectorAll('button')), ...$('pic').querySelectorAll('button.hand')]; bs.forEach(b => b.disabled = true)
  let r; try { r = await api('season/answer', { id: m.id, choice: i }) } catch (e) { toast(e.message); bs.forEach(b => b.disabled = false); return }
  const b = i == null ? bs[0] : bs.find(x => +x.dataset.i === i)
  if (!r.ok) { b?.classList.add(q.pic?.hands ? 'dim' : 'bad'); bs.forEach(x => x.disabled = x === b); return toast('ちがいます。何度でも選び直せます') }
  b?.classList.add('good'); bs.forEach(x => { x.style.opacity = 1; if (x !== b && q.pic?.hands) x.classList.add('dim') })
  const up = r.me.level > me.level; me = r.me
  const a = document.createElement('div'); a.id = 'ans'; a.innerHTML = `<b class="en">${up ? 'Lv.' + me.level : 'CORRECT'}</b><p>${esc(r.why)}</p><button class="red">${r.got?.length ? '受け取る' : me.level >= 50 ? '飾り棚へ' : '次の課題'}</button>`
  if (q.pic?.hands) $('opts').replaceChildren(a); else $('opts').replaceWith(a)
  const next = () => { if (me.level >= 50) { $('quest').hidden = true; draw(); toNow() } else quest() }
  a.querySelector('button').onclick = () => r.got?.length ? got(r.got, next) : next()
}

// ── 受け取り ──
function got(keys, then) {
  const l = keys.map(k => [...S.rewards, ...S.chips].find(r => r.key === k)).filter(Boolean); let i = 0
  const show = () => { const r = l[i]; if (!r) { $('got').hidden = true; draw(); return then?.() }
    if (r.chips) { $('got').innerHTML = `<div class="rays"></div><figure><img src="${img(r)}" alt=""></figure><div class="tx"><b class="en">LEVEL ${r.level}</b><p>無料の報酬を獲得しました</p><h2>保有チップ ${man(r.chips)}</h2><p>${S.trial ? 'お試し用のチップです。' : '大会は参加無料です。'}</p><div class="bt"><button class="red n">${l[i + 1] ? '次へ' : '受け取る'}</button></div></div>`; $('got').hidden = false; return on('got', '.n', () => { i++; show() }) }
    $('got').innerHTML = `<div class="rays"></div><figure><img src="${img(r)}" alt=""></figure><div class="tx"><b class="en">LEVEL ${r.level}</b><p>${r.track === 'free' ? '無料の報酬' : 'パスの報酬'}を獲得しました</p><h2>${esc(r.name)}</h2><p>${r.see === 'all' ? '着けると、卓にいる全員に見えます。' : '着けると、自分の画面で見えます。'}</p><div class="bt"><button class="red w">着ける</button><button class="line n">あとで</button></div></div>`
    $('got').hidden = false; on('got', '.n', () => { i++; show() }); on('got', '.w', async b => { if (await wear(r, b)) { i++; show() } }) }
  show()
}

// ── 古参の特典 ──
function founder() {
  const f = S.founder, no = 'No.' + String(f.no).padStart(4, '0'), on_ = id => id === me.title || me.gear.cards === id
  $('info').innerHTML = `<div class="bx"><img src="${base}art/season/founder.webp" alt=""><div class="t"><p>シーズン1が終わるまでに始めた人だけの特典</p><b class="en no">${no}</b><h2>創設メンバー</h2><p>会員番号は、始めた順です。ずっと変わりません。</p><div class="bt"><button class="line t1">称号を${on_('titles.founder') ? '外す' : '着ける'}</button><button class="red c1">カード裏を${on_('cards.founder') ? '戻す' : '着ける'}</button></div><button class="x cl">閉じる</button></div></div>`
  open_('info'); on('info', '.t1', async b => { if (await wear({ item: 'titles.founder' }, b)) founder() }); on('info', '.c1', async b => { if (await wear({ item: 'cards.founder' }, b)) founder() })
}
$('founder').onclick = founder

// ── パスの確認。押す前に、値段・もらえる物・返金を1画面で見せる ──
function buy() {
  const p = S.rewards.filter(r => r.track === 'plus'), now = p.filter(r => r.level <= me.level).length, on_ = S.sale.on && !me.premium && !!S.me
  $('buy').innerHTML = `<div class="bx"><div class="g">${p.map(r => `<span><img src="${img(r)}" alt=""><b>${esc(short(r))}</b></span>`).join('')}</div><div class="t"><div class="hd"><b class="en">ROYAL NOIR</b><small>シーズン1のパス</small></div><p class="pr">${S.sale.price}<small>円(税込)　1回だけの支払い</small></p>
<dl><dt>プレミアム</dt><dd>Lv.10・30・50で通常チップくじ各1枚。Lv.20・40で大会＋1回券各1枚。通常枠の後、個別上限のない大会の開始時に自動使用。</dd><dt>更新</dt><dd>自動の更新はありません</dd><dt>もらえる物</dt><dd>今すぐ${now}個、これから${p.length - now}個</dd><dt>期限</dt><dd>月が変わっても、残りを進められます</dd><dt>変わらない物</dt><dd>札、ランク、進む速さ、大会の開始点</dd><dt>販売</dt><dd>${md(S.season.end - 1)} 23:59まで</dd><dt>返金</dt><dd>Appleへの申し込みになります</dd></dl>
<div class="bt"><button class="red p" ${on_ ? '' : 'disabled'}>${me.premium ? '購入済み' : on_ ? S.sale.price + '円で買う' : '販売前です'}</button><button class="line x">今はやめる</button><button class="rs"><u>前に買った物を戻す</u></button></div></div></div>`
  open_('buy'); on('buy', '.p', b => pay(b)); on('buy', '.rs', async b => { b.disabled = true; const r = await restore(); b.disabled = false; r.ok ? opened('前に買った物を戻しました') : r.cancel || toast(r.error) })
}
async function pay(b, birth) {
  if (!canBuy()) return toast('購入はアプリ版でできます')
  b.disabled = true; const r = await buyPass(birth).catch(e => ({ error: e.message })); if (b.isConnected) b.disabled = false
  if (r.need) return birthday(); if (r.cancel) return
  if (r.wait) return toast(r.wait === 'ask' ? '承認を待っています。承認されると、パスが開きます' : '支払いは済んでいます。つながりしだい、パスが開きます'); if (r.error) return toast(r.error); opened('パスが開きました')
}
async function opened(msg) { close_('buy'); toast(msg); S = await seasonView(); me = S.me; draw(); if (me.fresh.length) got(me.fresh, () => api('season/seen', {}).catch(() => {})) }
// 生まれた年と月(年齢ごとの上限のため、1回だけ)
function birthday() {
  const y = new Date().getFullYear(), op = (a, f) => a.map(v => `<option value="${v}">${f(v)}</option>`).join('')
  $('info').innerHTML = `<div class="bx one"><div class="t"><p>はじめて買う前に、1回だけ聞きます</p><h2>生まれた年と月</h2><div class="sel"><select id="by"><option value="">年</option>${op(Array.from({ length: 100 }, (_, i) => y - i), v => v + '年')}</select><select id="bm"><option value="">月</option>${op(Array.from({ length: 12 }, (_, i) => i + 1), v => v + '月')}</select></div><p>1か月に使える上限を決めるためだけに使います。16歳未満は5,000円、16歳と17歳は20,000円までです。18歳未満の方は、保護者の方と一緒に決めてください。</p><div class="bt"><button class="line x">やめる</button><button class="red ok">決める</button></div></div></div>`
  open_('info'); on('info', '.ok', b => { const v = $('by').value, m = $('bm').value; if (!v || !m) return toast('年と月を選んでください'); const s = v + '-' + String(m).padStart(2, '0'); close_('info'); pay($('buy').querySelector('.p') || b, s) })
}

// 届いていない購入: 開いた時、アプリに戻った時、つながった時に送り直す。承認が後から下りた時も受け取る
const arrived = () => opened('買ったパスが届きました'), late = () => canBuy() && S?.me && resume().then(x => x && arrived())
onBought(arrived); onResume(late); addEventListener('online', late)

// まだアカウントがない人: 進みを残す場所を作ってから始める(勝手には作らない)
function join() {
  $('info').innerHTML = `<div class="bx"><img src="${base}art/season/founder.webp" alt=""><div class="t"><p>はじめる前に</p><h2>進みを残すアカウントを作ります</h2><p>名前や連絡先は要りません。この端末ですぐ使えて、ラウンジと同じアカウントになります。</p><div class="bt"><button class="line x">あとで</button><button class="red j">作って始める</button></div></div></div>`; open_('info')
  on('info', '.j', async b => { b.disabled = true; try { LS.noirToken = (await api('register', {})).token; close_('info'); await start(); quest() } catch (e) { toast(e.message); b.disabled = false } })
}
$('toq').onclick = () => S.me ? quest() : join(); $('tob').onclick = buy; $('home').onclick = () => { location.href = srv.app ? 'index.html' : '/' }
async function start() {
  try {
    S = await seasonView(); skew = S.now - Date.now(); if (!S.season) { $('msg').textContent = '開催中のシーズンはありません'; return }
    me = S.me || { level: 0, open: 4, paid: [], carry: 0, premium: false, clears: {}, owned: [], fresh: [] }; draw(); toNow(); $('msg').hidden = true
    late()   // 前に途中で切れた購入
    if (me.fresh?.length) got(me.fresh, () => api('season/seen', {}).catch(() => {}))
  } catch (e) { $('msg').innerHTML = `<div>${esc(e.message)}<br><button class="line" style="margin-top:12px">もう一度読み込む</button></div>`; $('msg').querySelector('button').onclick = () => location.reload() }
}
if (location.search.includes('shoot')) window.__s = { quest, got, buy, detail, founder } // 画像を撮るとき用
start()
