// 効果音とBGM(本人提供の NOIR-Sound、2026-12-23)。見た目のファイルとは独立。
// 音は最初のタップのあとにだけ鳴る(iPhone の決まり)。設定は端末に保存。
// 呼び出し側は initAudio(場面) と sfx(名前) と fromMulti(前, 今) / fromSolo(前, 今) だけ使う。
import {asset} from './mobile.mjs'

const NAMES = ['shuffle', 'deal', 'turn', 'fold', 'check', 'chip', 'bet', 'call', 'all-in', 'win']
// BGM の正確な長さ(WAV から。MP3 の前後の無音を除いてループするため)
const BGM = {lobby: {file: 'Nightfall', sec: 48, gain: 0.7}, table: {file: 'Velvet', sec: 60, gain: 0.6}}
const LS = typeof localStorage === 'undefined' ? {} : localStorage
const num = (k, d) => { const v = parseFloat(LS[k]); return isFinite(v) ? v : d }
export const prefs = {
  bgm: LS.noirBgm !== '0',
  bgmVol: num('noirBgmVol', 1),
  sfxVol: num('noirSfxVol', 1),
}
// 効果音のオン・オフは従来の「効果音」設定(fx.mjs の noirMute)と同じものを使う
const sfxOn = () => LS.noirMute !== '1'

let bgmLow, ctx, master, bgmGain, sfxGain, scene = 'lobby', bgmNode = null, bgmName = null, unlocked = false
const buffers = new Map(), loading = new Map()

function load(name) {
  if (buffers.has(name)) return Promise.resolve(buffers.get(name))
  if (loading.has(name)) return loading.get(name)
  const p = fetch(asset('audio/' + name + '.mp3')).then(r => r.arrayBuffer()).then(b => new Promise((ok, ng) => ctx.decodeAudioData(b, ok, ng))).then(buf => { buffers.set(name, buf); return buf }).catch(() => null)
  loading.set(name, p)
  return p
}

function applyGains() {
  if (!ctx) return
  const t = ctx.currentTime
  bgmGain.gain.setTargetAtTime(prefs.bgm ? prefs.bgmVol * (BGM[scene]?.gain ?? 0.6) : 0, t, 0.15)
  sfxGain.gain.setTargetAtTime(sfxOn() ? prefs.sfxVol : 0, t, 0.02)
}

// 出口。声と演出の音が重なって振り切れる時だけ、頭を丸める(0.9 までは何も変えない)
function guard(from) {
  const half = ctx.createGain(), w = ctx.createWaveShaper(); half.gain.value = 0.5
  w.curve = Float32Array.from({length: 4097}, (_, i) => { const x = i / 1024 - 2, a = Math.abs(x); return a < 0.9 ? x : Math.sign(x) * (0.9 + 0.09 * Math.tanh((a - 0.9) / 0.09)) })
  from.connect(half); half.connect(w); w.connect(ctx.destination)
}
function unlock() {
  if (unlocked) { ctx?.resume?.(); return }
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    ctx = new AC({latencyHint: 'interactive'})
    master = ctx.createGain(); guard(master)
    bgmGain = ctx.createGain(); bgmGain.gain.value = 0
    bgmLow = ctx.createBiquadFilter(); bgmLow.type = 'lowpass'; bgmLow.frequency.value = 20000; bgmGain.connect(bgmLow); bgmLow.connect(master)
    sfxGain = ctx.createGain(); sfxGain.connect(master)
    // iPhone はタップの中で無音を1回鳴らすと以後鳴るようになる
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(master); s.start(0)
    ctx.onstatechange = () => { if (ctx && ctx.state !== 'running' && typeof document !== 'undefined' && document.visibilityState === 'visible') ctx.resume?.().catch?.(() => {}) }
    ctx.resume()
    unlocked = true
    applyGains()
    NAMES.forEach(load)
    startBgm()
  } catch {}
}

export function resumeAudio() {
  if (!ctx) return
  if (ctx.state !== 'running') ctx.resume?.().catch?.(() => {})
  applyGains()
}

async function startBgm() {
  if (!ctx || !prefs.bgm) return
  const want = BGM[scene]; if (!want || bgmName === want.file) return
  bgmName = want.file
  const buf = await load(want.file)
  if (!buf || bgmName !== want.file) return
  stopBgm(false)
  const src = ctx.createBufferSource()
  src.buffer = buf; src.loop = true
  // MP3 は前に無音が付くことがあるので、最初の音から正確な長さでループさせる
  const data = buf.getChannelData(0), extra = buf.duration - want.sec
  let lead = 0
  if (extra > 0.001) { const max = Math.min(data.length, Math.ceil(extra * buf.sampleRate)); while (lead < max && Math.abs(data[lead]) < 1e-4) lead++ }
  src.loopStart = lead / buf.sampleRate
  src.loopEnd = Math.min(buf.duration, src.loopStart + want.sec)
  src.connect(bgmGain); src.start(0, src.loopStart)
  bgmNode = src
  applyGains()
}
function stopBgm(clearName = true) {
  try { bgmNode?.stop() } catch {}
  bgmNode = null
  if (clearName) bgmName = null
}

// 場面: 'lobby'(ロビー)か 'table'(対戦)
export function initAudio(where) {
  scene = where
  if (typeof document === 'undefined') return
  for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, unlock, {passive: true})
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.visibilityState === 'hidden') ctx.suspend?.(); else resumeAudio()
  })
  addEventListener('pageshow', () => resumeAudio())
  try { window.Capacitor?.Plugins?.App?.addListener('appStateChange', st => { if (st.isActive) resumeAudio(); else ctx?.suspend?.() }) } catch {}
}
export function setScene(where) {
  if (scene === where) return
  scene = where
  if (!ctx) return
  stopBgm(); startBgm(); applyGains()
}

// 効果音。同じ音の連打は 60ms 以内なら1回にまとめる
const last = {}
export function sfx(name, delay = 0) {
  if (!ctx || !sfxOn()) return
  const now = performance.now()
  if (last[name] && now - last[name] < 60 && !delay) return
  last[name] = now
  const buf = buffers.get(name)
  if (!buf) { load(name); return }
  const s = ctx.createBufferSource(); s.buffer = buf; s.connect(sfxGain); s.start(ctx.currentTime + delay)
}
// 配る音を1枚ずつ: 少し音量と高さを変え、配る先の左右に振る(NOIR-Nine の cues.json と同じ考え)
export const dealMode = { perCard: false }
export function sfxAt(name, delay = 0, gain = 1, pan = 0, rate = 1) {
  if (!ctx || !sfxOn()) return
  const buf = buffers.get(name)
  if (!buf) { load(name); return }
  const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate
  const g = ctx.createGain(); g.gain.value = gain
  let out = g
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); out = p }
  s.connect(g); out.connect(sfxGain); s.start(ctx.currentTime + delay)
}
// WSOP 10g Paulson クレイチップ・フェルト着地・プラスチック札の物理連動シンセ音 (衝突速度・左右パン連動)
let noiseBuf = null
function getNoise() {
  if (noiseBuf || !ctx) return noiseBuf
  const len = Math.floor(ctx.sampleRate * 0.08), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35))
  return (noiseBuf = b)
}
const lastClay = {chip: 0, tick: 0, felt: 0, card: 0}
export function clayHit(type = 'chip', intensity = 0.6, pan = 0, delay = 0, rate = 1) {
  if (!ctx || !sfxOn()) return
  const nowMs = performance.now() + delay * 1000
  if (nowMs - (lastClay[type] || 0) < (type === 'tick' ? 14 : 18)) return
  lastClay[type] = nowMs
  const t = ctx.currentTime + Math.max(0, delay), vol = Math.max(0.03, Math.min(0.95, intensity))
  let dst = sfxGain
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.9, Math.min(0.9, pan)); p.connect(sfxGain); dst = p }
  if (type === 'felt') {
    // 10g クレイが厚手フェルト＋下地フォームに沈み込む低音 thud
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'triangle'; o.frequency.setValueAtTime((148 + Math.random() * 28) * rate, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.042)
    g.gain.setValueAtTime(vol * 0.42, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.048)
    o.connect(g); g.connect(dst); o.start(t); o.stop(t + 0.052)
    const nb = getNoise(); if (nb) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain(); s.buffer = nb; f.type = 'bandpass'; f.frequency.value = 920 * rate; f.Q.value = 1.4; ng.gain.setValueAtTime(vol * 0.16, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.028); s.connect(f); f.connect(ng); ng.connect(dst); s.start(t) }
    return
  }
  if (type === 'card') {
    // 1.75g プラスチック札のスピードクロス接地＋軽い滑走音
    const nb = getNoise(); if (!nb) return
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain()
    s.buffer = nb; f.type = 'bandpass'; f.frequency.value = 2100 * rate; f.Q.value = 1.8
    ng.gain.setValueAtTime(vol * 0.22, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.045)
    s.connect(f); f.connect(ng); ng.connect(dst); s.start(t)
    return
  }
  // Paulson 圧縮クレイ特有の乾いた 2 重共振 (chip: 2.35kHz + 4.15kHz / tick: 高域エッジ接触 3.25kHz + 5.2kHz)
  const modes = type === 'tick'
    ? [[3250, 0.34, 0.015], [5200, 0.24, 0.011]]
    : [[2350, 0.42, 0.027], [4150, 0.30, 0.018], ...(vol > 0.55 ? [[6400, 0.14, 0.012], [690, 0.18, 0.024]] : [])]
  for (const [freq, amp, dec] of modes) {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sine'; const f0 = freq * rate * (0.96 + Math.random() * 0.08)
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.87, t + dec)
    g.gain.setValueAtTime(vol * amp, t); g.gain.exponentialRampToValueAtTime(0.001, t + dec)
    o.connect(g); g.connect(dst); o.start(t); o.stop(t + dec + 0.005)
  }
}
// 演出の音(geki)を、効果音と同じ通り道(音量・消音)につなぐための口。最初のタップの前は null
export const bus = () => unlocked && ctx ? {ctx, out: sfxGain} : null
// ショーダウンの演出用: BGM をこもらせる(ローパス)、低い鼓動
export function muffle(on, sec = .6) {
  if (!ctx || !bgmLow) return
  bgmLow.frequency.setTargetAtTime(on ? 650 : 20000, ctx.currentTime, sec / 3)
}
export function heartbeat(delay = 0) {
  if (!ctx || !sfxOn()) return
  for (const [dt, g] of [[0, .9], [.17, .6]]) {
    const t = ctx.currentTime + delay + dt, o = ctx.createOscillator(), v = ctx.createGain()
    o.type = 'sine'; o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(38, t + .16)
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g * .8, t + .015); v.gain.exponentialRampToValueAtTime(.001, t + .22)
    o.connect(v); v.connect(sfxGain); o.start(t); o.stop(t + .25)
  }
}
const check = () => { sfx('check'); sfx('check', 0.15) } // 卓を2回叩く(0.15秒間隔)

// 複数人卓: 前の状態と今の状態を比べて鳴らす
// lag(席): その人が手で掴んで投げる間の遅れ(秒)。チップが着く頃・札を離す頃に鳴らす
// taps(): チェックの叩く音を、卓の動きが手の着く瞬間に鳴らす時は true(ここでは鳴らさない)
export function fromMulti(old, v, lag = () => 0, taps = () => false) {
  if (!v) return
  const fresh = !old || old.no !== v.no || old.id !== v.id
  if (fresh) { if (v.phase !== 'end') { sfx('shuffle'); if (!dealMode.perCard) sfx('deal', 0.45) } return }
  if ((v.board?.length || 0) > (old.board?.length || 0)) sfx('turn')
  // 1回の更新で鳴らすのは一番強い動作だけ(オールインはベット音と重ねない)
  const rank = {'ALL IN': 5, RAISE: 4, BET: 4, CALL: 3, CHECK: 2, FOLD: 1}
  let best = null, late = 0
  for (const p of v.seats || []) {
    const q = old.seats?.find(x => x.seat === p.seat)
    if (!q || q.label === p.label || !rank[p.label]) continue
    if (!best || rank[p.label] > rank[best]) { best = p.label; late = lag(p.seat) || 0 }
  }
  if (best === 'ALL IN') sfx('all-in')
  else if (best === 'RAISE' || best === 'BET') sfx('bet', late)
  else if (best === 'CALL') sfx('call', late)
  else if (best === 'CHECK') taps() || check()
  else if (best === 'FOLD') sfx('fold', late * 0.8)
  if (v.phase === 'end' && old.phase !== 'end') {
    const me = v.seats?.find(p => p.seat === v.me)
    if (me?.won > 0) sfx('win', 0.3); else sfx('chip', 0.3)
  }
}

// AI練習(2人): 状態とメッセージから鳴らす
export function fromSolo(old, v) {
  if (!v) return
  const fresh = !old || v.no !== old.no || old.end && !v.end
  if (fresh) { sfx('shuffle'); sfx('deal', 0.45); return }
  if (v.board.length > old.board.length) sfx('turn')
  if (v.msg && (v.msg !== old.msg || v.seq !== old.seq)) {
    if (/オールイン|ALL ?IN/i.test(v.msg) || (v.pot > old.pot && (!v.me || !v.them))) sfx('all-in')
    else if (/レイズ|ベット/.test(v.msg)) sfx('bet')
    else if (/コール/.test(v.msg)) sfx('call')
    else if (/チェック/.test(v.msg)) check()
    else if (/フォールド/.test(v.msg)) sfx('fold')
  } else if (v.pot > old.pot) sfx('chip')
  if (v.end && !old.end) { if (v.win === 1) sfx('win', 0.3); else sfx('chip', 0.3) }
}

// 設定画面の行(HTML)と処理
const levels = [[0.4, '小'], [0.7, '中'], [1, '大']]
const lv = v => levels.reduce((a, b) => Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a)[1]
export const soundRow = () => '<div class="row" id="snd"><button data-s="bgm">BGM　' + (prefs.bgm ? 'ON' : 'OFF') + '</button><button data-s="bgmVol">BGM音量　' + lv(prefs.bgmVol) + '</button><button data-s="sfxVol">効果音の音量　' + lv(prefs.sfxVol) + '</button></div>'
export function bindSound(after) {
  document.querySelectorAll('#snd [data-s]').forEach(b => b.onclick = () => {
    const k = b.dataset.s
    if (k === 'bgm') { prefs.bgm = !prefs.bgm; LS.noirBgm = prefs.bgm ? '1' : '0'; if (prefs.bgm) startBgm(); else stopBgm() }
    else { const i = levels.findIndex(x => x[1] === lv(prefs[k])); prefs[k] = levels[(i + 1) % levels.length][0]; LS[k === 'bgmVol' ? 'noirBgmVol' : 'noirSfxVol'] = prefs[k] }
    applyGains()
    if (k === 'sfxVol') sfx('chip')
    after?.()
  })
}
// 効果音の ON/OFF を切り替えたあとに呼ぶ
export const refresh = () => applyGains()
