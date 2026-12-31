// スマホ対応(2026-12-23)。見た目の作り直し(table.js・cards.js・hall.js・design/)と切り離すため、
// 画質・接続先・全画面・縦持ちの案内・復帰はこのファイルだけで受け持つ。
// 他のファイルからは renderScale() / useShadows() / server() / onResume() だけを呼ぶ。

const LS = typeof localStorage === 'undefined' ? {} : localStorage
export const QUALITIES = {auto: '自動', high: '高', mid: '中', low: '低'}
export let quality = QUALITIES[LS.noirQuality] ? LS.noirQuality : 'auto'
const listeners = new Set()
export function setQuality(q) {
  if (!QUALITIES[q]) return
  quality = q; LS.noirQuality = q
  if (q === 'auto') { cap = 'high'; delete LS.noirAutoCap; sum = count = bad = 0 }   // 自動を選び直したら測り直す
  listeners.forEach(f => f())
}
export const onQuality = f => listeners.add(f)

// 自動のときの見積もり: 物理コア数・メモリ・画面の細かさから。iPhone は deviceMemory を返さないので
// コア数(iPhone 12以降は6)で判断し、迷ったら「中」に寄せる。
function guess() {
  if (typeof navigator === 'undefined') return 'mid'
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4
  const save = navigator.connection?.saveData
  // iPhone・iPad の Safari は CPU の数を少なく見せるので、数では判断しない(重ければ30fpsの見張りが1段ずつ下げる)
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return save ? 'mid' : 'high'
  if (save || cores <= 4 || mem <= 2) return 'low'
  if (cores >= 8 && mem >= 6 && !/iPhone|Android/.test(navigator.userAgent)) return 'high'
  return 'mid'
}
// 30fps を守る: 動いている間のコマの間隔を測り、画質「自動」のときは30を下回り続けたら1段下げる(高→中→低)。
// 下げた段はこの端末に覚えておく(LS.noirAutoCap)。「高」「中」「低」を自分で選んだときは測るだけで変えない
const ORDER = ['low', 'mid', 'high']
// 遊ぶほど重くなる不具合(Dec 26 に直した)のせいで下がった段は、一度だけ忘れて測り直す
if (LS.noirCapV !== '2') { delete LS.noirAutoCap; LS.noirCapV = '2' }
let cap = ORDER.includes(LS.noirAutoCap) ? LS.noirAutoCap : 'high', sum = 0, count = 0, bad = 0
export let fps = 0
if (typeof window !== 'undefined') window.__noirFrames = () => ({fps, sum, count, bad, cap})
// table.js が、続けて描いた2コマの間隔(ms)を渡す。動きが止まっている間は呼ばれない。
// 動いている時間を合わせて1秒ぶん測るごとに fps を出し、2回続けて30未満なら1段下げる
export function frameSample(ms) {
  if (typeof location !== 'undefined' && location.hash === '#kurabe') return   // 前と後を比べている間(bench.mjs)は、画質を動かさない
  sum += Math.min(ms, 1000); count++
  if (sum < 1000) return
  fps = Math.round(count * 1000 / sum); sum = count = 0
  bad = fps < 24 ? bad + 2 : fps < 30 ? bad + 1 : 0
  const cur = level()
  if (quality === 'auto' && bad >= 2 && cur !== 'low') {
    cap = ORDER[ORDER.indexOf(cur) - 1]; LS.noirAutoCap = cap; bad = 0
    listeners.forEach(f => f())
  }
}
export const level = () => {
  if (quality !== 'auto') return quality
  const g = guess()
  return ORDER.indexOf(g) > ORDER.indexOf(cap) ? cap : g
}

// 描画の解像度(CSSピクセルに対する倍率)。高画質では最大3倍・8K(7680px)まで解放し、自動fps監視で保護する
const touch = () => typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches
export function renderScale(simple) {
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 2
  const hi = quality === 'auto' && touch() ? 2.25 : 3
  const cap = {high: hi, mid: 1.85, low: 1.25}[level()]
  return Math.min(simple ? 1.4 : hi, cap, Math.max(1, dpr))
}
export const useShadows = simple => !simple && level() !== 'low'

// 接続先。ブラウザ版は同じサーバー。アプリ版(Capacitor)はビルド時に window.NOIR_SERVER を入れる。
export function server() {
  const base = typeof window !== 'undefined' && window.NOIR_SERVER
  if (base) {
    const u = new URL(base)
    return {http: u.origin, ws: (u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host, app: true}
  }
  return {http: location.origin, ws: (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host, app: false}
}

// 画面に戻ったとき(iPhone は裏に回ると通信が切れる)に呼ぶ
const resumers = new Set(), pausers = new Set(), backers = new Set()
export const onResume = f => resumers.add(f)
export const onPause = f => pausers.add(f)
export const onBack = f => backers.add(f)

let lock = null
async function keepAwake() {
  try { if (document.visibilityState === 'visible' && 'wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => lock = null) } } catch {}
}
function releaseWake() {
  try { lock?.release?.().catch?.(() => {}); lock = null } catch {}
}

export function initMobile() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.quality = level()
  onQuality(() => root.dataset.quality = level())
  // 画面の高さ(iOS Safari のアドレスバー分を除く)
  const vh = () => root.style.setProperty('--vh', innerHeight / 100 + 'px')
  addEventListener('resize', vh); vh()
  // 長押しメニュー・ダブルタップ拡大・ピンチを止める(カードやチップの長押しで画像保存が出ないように)
  document.addEventListener('contextmenu', e => { if (!e.target.closest('input,textarea')) e.preventDefault() })
  document.addEventListener('gesturestart', e => e.preventDefault())
  document.addEventListener('dblclick', e => e.preventDefault(), {passive: false})
  // 縦持ちのときだけ出す案内(閉じられる)
  const tip = document.createElement('div')
  tip.id = 'rotate'; tip.innerHTML = '<div><b>⟲</b><p>横向きにすると<br>卓が大きく見えます</p><button type="button">このまま続ける</button></div>'
  tip.querySelector('button').onclick = () => { sessionStorage.noirPortrait = '1'; tip.hidden = true }
  if (sessionStorage.noirPortrait === '1') tip.hidden = true
  document.body.append(tip)
  // 全画面と横向き固定(Android の Chrome だけ効く。iPhone はホーム画面に追加すると全画面になる)
  const wide = async () => {
    if (window.Capacitor || root.dataset.standalone) return
    try { if (!document.fullscreenElement && root.requestFullscreen) await root.requestFullscreen({navigationUI: 'hide'}); await screen.orientation?.lock?.('landscape') } catch {}
  }
  document.addEventListener('click', e => { if (e.target.closest('#start,#join,#create,#solo,[data-wide]')) wide() }, true)
  root.dataset.standalone = matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches || navigator.standalone ? '1' : ''
  if (window.Capacitor) root.dataset.app = '1'
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { keepAwake(); resumers.forEach(f => f()) }
    else { releaseWake(); pausers.forEach(f => f()) }
  })
  addEventListener('pageshow', e => { if (e.persisted) resumers.forEach(f => f()) })
  document.addEventListener('click', keepAwake, {once: true})
  // オフラインの知らせ(アプリ審査で「行き止まり」にならないように)
  const net = document.createElement('div')
  net.id = 'offline'; net.hidden = navigator.onLine !== false
  net.innerHTML = '<p>インターネットにつながっていません</p><button type="button">もう一度試す</button>'
  net.querySelector('button').onclick = () => location.reload()
  document.body.append(net)
  addEventListener('offline', () => net.hidden = false)
  addEventListener('online', () => { net.hidden = true; resumers.forEach(f => f()) })
  // ホーム画面に追加したとき用の読み込み保存(ブラウザ版のみ)
  if ('serviceWorker' in navigator && !window.Capacitor && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
}

// ページ移動。ブラウザ版はサーバーの /・/solo、アプリ版は同梱の index.html・solo.html
export function go(p) {
  const app = typeof window !== 'undefined' && window.NOIR_SERVER
  location.href = app ? (p === 'solo' ? 'solo.html' : 'index.html') : (p === 'solo' ? '/solo' : '/')
}
// 3Dの会場データの置き場所(アプリ版は同梱)
export const asset = name => (typeof window !== 'undefined' && window.NOIR_SERVER ? '' : '/') + name
// 設定画面に足す画質のボタン(HTML文字列)と、押したときの処理
export const reducedCamera=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches
const cameraOptions=()=>[
 ['noirMotion','自動カメラ'],['noirDof','背景ぼかし'],['noirShake','画面揺れ']
].map(([key,title])=>{
 const value=reducedCamera()?'オフ':LS[key]==='off'?'オフ':key==='noirShake'&&LS[key]==='half'?'弱':'オン'
 return '<button data-camera="'+key+'" '+(reducedCamera()?'disabled':'')+'>'+title+'　'+value+'</button>'
}).join('')
export const qualityRow = () => '<div class="row" id="quality">' + Object.entries(QUALITIES).map(([k, n]) => '<button data-q="' + k + '"' + (k === quality ? ' class="gold"' : '') + '>画質 ' + n + '</button>').join('') + '</div><p><small>今の画質: ' + QUALITIES[level()] + (fps ? '　・　描画 約' + fps + ' fps' : '') + (quality === 'auto' ? '(30fpsを下回ると自動で下げます)' : '') + '</small></p><div class="row">'+cameraOptions()+'</div>'
export function bindQuality(after) {
  document.querySelectorAll('[data-camera]').forEach(b=>b.onclick=()=>{
    const key=b.dataset.camera
    LS[key]=LS[key]==='off'?'on':key==='noirShake'&&LS[key]!=='half'?'half':'off'
    listeners.forEach(f=>f())
    after?.()
  })
  document.querySelectorAll('#quality [data-q]').forEach(b => b.onclick = () => { setQuality(b.dataset.q); after?.() })
}

// アプリ版の端末機能(Capacitor のプラグイン)。ブラウザ版では何もしないか、ブラウザの機能で代わりにする。
export const plug = name => typeof window !== 'undefined' && window.Capacitor?.Plugins?.[name]
export function haptic(kind = 'light') {
  try {
    const h = plug('Haptics')
    if (h) return kind === 'win' ? h.notification({type: 'SUCCESS'}) : h.impact({style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT'})
    navigator.vibrate?.(kind === 'heavy' ? 25 : kind === 'medium' ? 18 : 10)
  } catch {}
}
// 招待URLを共有シートで送る。共有できなければ false を返す(呼び出し側でコピーにする)
export async function shareInvite(url, code) {
  const text = 'NOIR 9 の卓に招待します。招待コード ' + code
  try {
    const s = plug('Share')
    if (s) { await s.share({title: 'NOIR 9', text, url, dialogTitle: '招待を送る'}); return true }
    if (navigator.share) { await navigator.share({title: 'NOIR 9', text, url}); return true }
  } catch (e) { if (e?.name === 'AbortError' || /cancel/i.test(e?.message || '')) return true }
  return false
}
// アプリ起動時: 横向き固定、ステータスバーを隠す、起動画面を閉じる、省電力・戻るボタン対応
if (typeof window !== 'undefined' && window.Capacitor) {
  try { plug('ScreenOrientation')?.lock({orientation: 'landscape'}) } catch {}
  try { plug('StatusBar')?.hide() } catch {}
  addEventListener('load', () => { try { plug('SplashScreen')?.hide() } catch {} })
  try {
    plug('App')?.addListener('appStateChange', st => {
      if (st.isActive) { keepAwake(); resumers.forEach(f => f()) }
      else { releaseWake(); pausers.forEach(f => f()) }
    })
  } catch {}
  try {
    plug('App')?.addListener('backButton', () => {
      const dlg = [...document.querySelectorAll('dialog[open]')].pop()
      if (dlg) { dlg.close(); return }
      const panel = document.getElementById('hpanel')
      if (panel && !panel.hidden) { document.getElementById('pclose')?.click(); return }
      for (const f of backers) if (f() === true) return
      if (history.length > 1 && !document.getElementById('home')?.offsetParent) history.back()
      else plug('App')?.minimizeApp?.()
    })
  } catch {}
}

// Keep HUD text in the DOM. Limit only the 3D buffer, with one uniform scale.
export function scenePixels(w,h,simple=false,tier=level()){
  const limit=simple||tier==='low'?1280:tier==='mid'?2560:7680
  const ratio=Math.min(renderScale(simple),limit/Math.max(w,h),Math.sqrt(limit*limit*9/16/(w*h)))
  return [Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio))]
}
