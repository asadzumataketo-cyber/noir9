// iPhone で「軽くする前」と「後」を比べるページ。お試し用の住所のうしろに #kurabe を付けて開き、「はじめる」を1回押すだけ。
// 同じ動き(配る・賭ける・めくる・見回す)を 15 秒ずつ 前→後→後→前 と流し(合わせて各30秒。後の方ほど熱くなる分をならす)、終わったら数字を画面に出す。
// サーバーにはつながない。持ちチップ・戦績・設定には触らない。普段のゲームには関係しない(#kurabe が無ければ何もしない)
import {light} from './light.mjs'
export const bench = typeof location !== 'undefined' && location.hash === '#kurabe' ? {} : null
const NAMES = ['あなた', 'ゼノ', 'ベガ', 'ノヴァ', 'シリウス', 'ポラリス', 'アレス', 'ソル', 'アトラス'], PLAN = [false, true, true, false], PART = 15000
let feed = null, seq = 1, st = null
// サーバーの代わり。卓の状態を決まった順に渡すだけ
export function fakeSocket() {
  const c = {readyState: 1, send() {}, close() { c.readyState = 3 }}
  feed = v => c.onmessage?.({data: JSON.stringify(v)}); setTimeout(() => { c.onopen?.(); fresh(1); push() }, 50); return c
}
const push = o => { Object.assign(st, o); st.seq = seq++; feed(st) }
const fresh = no => { st = {id: 'KURABE', priv: true, ms: 600000, turn: -1, button: 1, logs: [], pots: [], me: 0, limits: null, t: null, no, phase: 'play', board: [], pot: 30, seats: NAMES.map((name, i) => ({seat: i, name, cash: 3000, online: true, active: true, bet: 0, fold: false, label: '', won: 0, rank: null, cards: i ? null : ['A♠', 'J♥'], out: 0}))} }
const bet = (i, n) => { const p = st.seats[i]; st.pot += n - p.bet; p.cash -= n - p.bet; p.bet = n; p.label = 'CALL'; push() }
const clear = () => st.seats.forEach(p => { p.bet = 0; p.label = '' })
// 15秒の動き: [時刻 ms, すること]
const script = no => [[0, () => { fresh(no); push() }], [4000, () => bet(3, 100)], [4600, () => bet(5, 100)], [5200, () => bet(7, 100)], [5800, () => bet(0, 100)],
  [7200, () => { clear(); push({board: ['K♥', '7♣', '2♥']}) }], [12500, () => bet(4, 500)], [13200, () => bet(6, 500)], [14000, () => { clear(); push({board: ['K♥', '7♣', '2♥', '9♠']}) }]]
const LOOK = [8200, 12200]
const at = (a, p) => { a = [...a].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0 }
async function run(box) {
  const got = {前: [], 後: []}; let no = 2
  for (let n = 0; n < PLAN.length; n++) {
    light.on = PLAN[n]; const list = got[light.on ? '後' : '前'], todo = script(no++), t0 = performance.now(); let last = 0
    await new Promise(ok => { const f = t => {
      const e = performance.now() - t0; if (last && e > 500) list.push(t - last); last = t
      while (todo.length && todo[0][0] <= e) todo.shift()[1]()
      if (e > LOOK[0] && e < LOOK[1] + 100) { const u = Math.min(1, (e - LOOK[0]) / (LOOK[1] - LOOK[0])); window.__noirLookTo?.(u < 1 ? Math.sin(u * Math.PI * 2) * .9 : 0) }
      box.textContent = '計っています ' + (n + 1) + ' / ' + PLAN.length + '　さわらずに待ってください'
      e < PART ? requestAnimationFrame(f) : ok() }; requestAnimationFrame(f) })
  }
  light.on = true
  const row = k => { const a = got[k]; return `<tr><th>${k}</th><td>${at(a, .5).toFixed(1)}</td><td>${at(a, .95).toFixed(1)}</td><td>${a.filter(x => x > 50).length}</td></tr>` }
  box.innerHTML = `<b>結果</b><table><tr><th></th><th>ふつう</th><th>遅い時</th><th>止まり</th></tr>${row('前')}${row('後')}</table><small>数字は小さいほどなめらか(ミリ秒)。「止まり」は回数。この画面を撮って送ってください</small>`
  window.__noirBench = got; box.dataset.done = '1'
}
export function startBench(quick) {
  const box = document.createElement('div'); box.id = 'kurabe'
  box.style.cssText = 'position:fixed;left:50%;top:max(8px,env(safe-area-inset-top));translate:-50% 0;z-index:9999;padding:10px 16px;border-radius:12px;background:#0b0d0cf2;border:1px solid #b9975b;color:#f3e6c4;font:14px/1.5 sans-serif;text-align:center'
  const css = document.createElement('style'); css.textContent = '#kurabe table{margin:6px auto;border-collapse:collapse}#kurabe th,#kurabe td{padding:2px 12px;text-align:right}#kurabe button{font:inherit;font-weight:700;padding:10px 22px;border:0;border-radius:10px;background:#d9b45e;color:#14110a}'
  box.innerHTML = '<p style="margin:0 0 8px">軽くする前と後を、1分で比べます</p><button type="button">はじめる</button>'; document.head.append(css); document.body.append(box)
  box.querySelector('button').onclick = async () => { box.textContent = '準備しています'; quick(); const t = performance.now(); while (!window.__noirRigs?.loaded && performance.now() - t < 20000) await new Promise(r => setTimeout(r, 200)); await new Promise(r => setTimeout(r, 6000)); run(box) }
}
